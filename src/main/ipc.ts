import { readFile, rm } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import type { Store, ToolPolicy } from './store'
import type { Auth } from './auth'
import type { Agent } from './agent'
import { computeToolAccess } from './toolPolicy'
import { deleteChatVaultFiles } from './vault'
import { syncChat, type VaultSyncDeps } from './vaultSync'
import { parseVaultNotes, buildGraph } from './vaultGraph'
import {
  installSkill,
  sectionWorkspaceDir,
  ensureSectionWorkspace,
  linkSkillIntoSection,
  unlinkSkillFromSection,
  type SkillManagerDeps
} from './skillManager'

export interface IpcMainLike {
  handle<Args extends unknown[]>(
    channel: string,
    fn: (event: unknown, ...args: Args) => unknown
  ): void
}
export interface WebContentsLike {
  send(channel: string, payload: unknown): void
}

export function registerIpc(deps: {
  ipcMain: IpcMainLike
  getWebContents: () => WebContentsLike
  store: Store
  auth: Auth
  agent: Agent
  encryptionAvailable: () => boolean
  sectionsRoot: string
  skillsRoot: string
  skillManagerDeps: SkillManagerDeps
  vaultPath: string
  vaultSyncDeps: VaultSyncDeps
}): void {
  const {
    ipcMain,
    getWebContents,
    store,
    auth,
    agent,
    encryptionAvailable,
    sectionsRoot,
    skillsRoot,
    skillManagerDeps,
    vaultPath,
    vaultSyncDeps
  } = deps

  // The window can be closed mid-stream, after which getWebContents() or send()
  // throws 'Object has been destroyed'. That throw would escape the turn handlers
  // and leave the chat:send promise pending forever, so it is swallowed here.
  // Callers must persist to SQLite BEFORE calling safeSend: the DB write is the
  // crash-safety story, the renderer notification is best-effort.
  const safeSend = (channel: string, payload: unknown): void => {
    try {
      getWebContents().send(channel, payload)
    } catch {
      // Renderer is gone; nothing to notify.
    }
  }

  // One in-flight turn per chat: concurrent turns would interleave deltas into
  // separate assistant rows while racing on a single session_id.
  const inFlight = new Set<number>()

  ipcMain.handle('auth:status', () => ({
    hasToken: auth.hasToken(),
    encryptionAvailable: encryptionAvailable()
  }))
  ipcMain.handle('auth:save', (_e, token: string) => {
    try {
      auth.saveToken(token.trim())
      return { ok: true }
    } catch (e: unknown) {
      // Never include the token in the error surface.
      const message = e instanceof Error ? e.message : String(e)
      return { ok: false, error: message }
    }
  })
  ipcMain.handle('auth:clear', () => {
    auth.clearToken()
    return { ok: true }
  })

  ipcMain.handle(
    'section:create',
    async (
      _e,
      input: {
        name: string
        icon: string
        color: string
        toolPolicy: ToolPolicy
        extraStartupPrompt: string
        defaultModel: string
      }
    ) => {
      const section = store.createSection(input)
      await ensureSectionWorkspace(sectionWorkspaceDir(sectionsRoot, section.slug))
      return section
    }
  )
  ipcMain.handle('section:list', () => store.listSections())
  ipcMain.handle(
    'section:update',
    (_e, id: number, patch: Parameters<Store['updateSection']>[1]) => {
      store.updateSection(id, patch)
      return { ok: true }
    }
  )
  ipcMain.handle('section:delete', async (_e, id: number) => {
    const section = store.getSection(id)
    store.deleteSection(id)
    if (section)
      await rm(sectionWorkspaceDir(sectionsRoot, section.slug), { recursive: true, force: true })
    return { ok: true }
  })

  ipcMain.handle(
    'skill:install',
    async (_e, { name, sourceUrl }: { name: string; sourceUrl: string }) => {
      // One shared install per sourceUrl (design spec §3): reuse an existing
      // successful install instead of re-downloading. The caller's subsequent
      // skill:attach then symlinks this shared localPath into the new section.
      const existing = store
        .listSkills()
        .find((s) => s.sourceUrl === sourceUrl && s.status === 'installed')
      if (existing) return existing

      const slugHint = name || sourceUrl
      const created = store.createSkill({ name, sourceUrl, localPath: '', slugHint })
      const result = await installSkill(
        { name, sourceUrl, skillsRoot, slug: created.slug },
        skillManagerDeps
      )
      if (result.ok) store.markSkillInstalled(created.id, result.localPath)
      else store.markSkillFailed(created.id, result.reason)
      return store.getSkill(created.id)
    }
  )
  ipcMain.handle('skill:listForSection', (_e, sectionId: number) =>
    store.listSkillsForSection(sectionId)
  )
  ipcMain.handle(
    'skill:attach',
    async (_e, { sectionId, skillId }: { sectionId: number; skillId: number }) => {
      const section = store.getSection(sectionId)
      const skill = store.getSkill(skillId)
      if (!section || !skill || skill.status !== 'installed')
        return { ok: false, error: 'not-installable' }
      store.attachSkillToSection(sectionId, skillId)
      try {
        await linkSkillIntoSection(
          sectionWorkspaceDir(sectionsRoot, section.slug),
          skill.slug,
          skill.localPath
        )
      } catch (e: unknown) {
        // linkSkillIntoSection throws on a missing/empty local_path (see
        // skillManager.ts) — an IPC handler throwing is a bug in itself, since
        // ipcRenderer.invoke() callers expect a structured result, not a
        // rejected promise from an unexpected main-process exception.
        const message = e instanceof Error ? e.message : String(e)
        return { ok: false, error: message }
      }
      return { ok: true }
    }
  )
  ipcMain.handle(
    'skill:detach',
    async (_e, { sectionId, skillId }: { sectionId: number; skillId: number }) => {
      const section = store.getSection(sectionId)
      const skill = store.getSkill(skillId)
      store.detachSkillFromSection(sectionId, skillId)
      if (section && skill)
        await unlinkSkillFromSection(sectionWorkspaceDir(sectionsRoot, section.slug), skill.slug)
      return { ok: true }
    }
  )

  ipcMain.handle('chat:create', (_e, { model, sectionId }: { model: string; sectionId: number }) =>
    store.createChat(model, sectionId)
  )
  ipcMain.handle('chat:list', (_e, sectionId?: number) => store.listChats(sectionId))
  ipcMain.handle('chat:messages', (_e, chatId: number) => store.getMessages(chatId))
  ipcMain.handle('chat:delete', async (_e, chatId: number) => {
    if (inFlight.has(chatId)) return { ok: false, error: 'busy' }
    const existing = store.getChat(chatId)
    try {
      store.deleteChat(chatId)
    } catch (e: unknown) {
      // Defense in depth: deleteChat's own foreign-key ordering is the real
      // fix, but an ipcMain.handle throwing rejects the renderer's invoke()
      // with no structured error to show — surface anything unexpected
      // instead of letting it vanish as an unhandled rejection.
      const message = e instanceof Error ? e.message : String(e)
      return { ok: false, error: message }
    }
    if (existing?.vaultNotePath) {
      // Awaited (not fire-and-forget) so the caller can rely on cleanup being
      // done by the time chat:delete resolves. Still best-effort: a failure
      // here is swallowed, same "vault moved/deleted" tolerance as everywhere
      // else vault files are touched (design spec §6/§7) — the chat is
      // already gone from SQLite regardless of whether this succeeds.
      await deleteChatVaultFiles(vaultPath, existing.vaultNotePath).catch(() => {})
    }
    return { ok: true }
  })

  ipcMain.handle('vault:sync', async () => {
    const token = auth.getToken()
    if (!token) return { synced: 0, skipped: 0, failed: [] }
    const needing = store.listChatsNeedingVaultSync()
    const allChats = store.listChats()
    const total = needing.length
    let synced = 0
    const failed: { chatId: number; title: string; error: string }[] = []
    let completed = 0
    for (const chat of needing) {
      const section = store.getSection(chat.sectionId)
      if (!section) {
        failed.push({ chatId: chat.id, title: chat.title, error: 'section-not-found' })
        completed += 1
        safeSend('vault:sync-progress', { completed, total, chatTitle: chat.title })
        continue
      }
      const messages = store.getMessages(chat.id)
      const result = await syncChat(chat, section, messages, vaultPath, token, store, vaultSyncDeps)
      if (result.ok) synced += 1
      else failed.push({ chatId: chat.id, title: chat.title, error: result.error })
      completed += 1
      safeSend('vault:sync-progress', { completed, total, chatTitle: chat.title })
    }
    return { synced, skipped: allChats.length - needing.length, failed }
  })

  ipcMain.handle('brain:graph', async () => {
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    store.rebuildVaultFts(
      notes.map((n) => ({ path: n.path, title: n.title, body: n.body, tags: n.topics }))
    )
    return { graph: buildGraph(notes), notesParsed: notes.length, notesSkipped: skipped }
  })

  ipcMain.handle('brain:search', (_e, queryText: string) => store.searchVaultFts(queryText))

  ipcMain.handle('brain:readNote', async (_e, notePath: string) => {
    // Defense in depth: every caller today only ever passes a path this same
    // session's brain:graph/brain:search already returned, but this handler
    // takes an arbitrary renderer-supplied string over IPC, so it validates
    // independently rather than trusting the caller — a notePath like
    // "../../../etc/passwd" must not escape the vault directory.
    const vaultRoot = resolve(vaultPath)
    const resolved = resolve(join(vaultRoot, notePath))
    if (!resolved.startsWith(vaultRoot + sep)) return null
    try {
      return await readFile(resolved, 'utf8')
    } catch {
      return null
    }
  })

  ipcMain.handle('chat:send', async (_e, { chatId, text }: { chatId: number; text: string }) => {
    const token = auth.getToken()
    if (!token) return { ok: false, error: 'no-token' }
    const chat = store.listChats().find((c) => c.id === chatId)
    if (!chat) return { ok: false, error: 'chat-not-found' }
    const section = store.getSection(chat.sectionId)
    if (!section) return { ok: false, error: 'section-not-found' }
    // Refuse before any write, so a rejected turn leaves no trace.
    if (inFlight.has(chatId)) return { ok: false, error: 'busy' }
    inFlight.add(chatId)

    store.addMessage(chatId, 'user', text)
    if (chat.title === 'New chat') store.setChatTitle(chatId, text.slice(0, 40))
    const assistant = store.addMessage(chatId, 'assistant', '')
    let acc = ''

    const { tools, disallowedTools } = computeToolAccess(section.toolPolicy)
    const skills = store
      .listSkillsForSection(section.id)
      .filter((s) => s.status === 'installed')
      .map((s) => s.slug)
    // 'Skill' isn't part of toolPolicy.ts's 4-flag ALL_TOOLS — it's keyed
    // off skill attachment itself, not readFiles/writeFiles/runCode/web.
    // See docs/superpowers/specs/2026-08-09-axon-phase10-skill-tool-design.md
    // §3 for why canUseTool doesn't need to (and structurally can't) gate
    // this: the SDK's own `skills` array below is the real boundary.
    if (skills.length > 0) tools.push('Skill')
    const cwd = sectionWorkspaceDir(sectionsRoot, section.slug)

    return await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      let settled = false
      // The only path that clears the in-flight guard, so a chat can never get
      // wedged: every exit (done, error, or an agent that rejects outright)
      // releases it exactly once.
      const finish = (result: { ok: boolean; error?: string }): void => {
        if (settled) return
        settled = true
        inFlight.delete(chatId)
        resolve(result)
      }

      agent
        .sendMessage(
          {
            prompt: text,
            model: chat.model,
            token,
            resume: store.getChatSessionId(chatId) ?? undefined,
            cwd,
            tools,
            disallowedTools,
            skills,
            extraStartupPrompt: section.extraStartupPrompt,
            skillsRoot,
            pdfOutputDir: join(vaultPath, 'PDFs', 'Generated')
          },
          {
            onDelta: (t) => {
              acc += t
              store.updateMessageContent(assistant.id, acc) // crash-safe partial
              safeSend('chat:delta', { chatId, messageId: assistant.id, text: t })
            },
            onDone: (full, sessionId) => {
              store.updateMessageContent(assistant.id, full)
              if (sessionId) store.setChatSessionId(chatId, sessionId)
              safeSend('chat:done', { chatId, messageId: assistant.id, content: full })
              finish({ ok: true })
            },
            onError: (message) => {
              safeSend('chat:error', { chatId, message })
              finish({ ok: false, error: message })
            }
          }
        )
        .catch((e: unknown) => {
          // Backstop: agent.sendMessage catches internally, but if it ever
          // rejects without calling a handler the turn must still resolve.
          const message = e instanceof Error ? e.message : String(e)
          safeSend('chat:error', { chatId, message })
          finish({ ok: false, error: message })
        })
    })
  })
}
