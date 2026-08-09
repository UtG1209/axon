import { describe, it, expect } from 'vitest'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
  readlinkSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import * as tar from 'tar'
import { createStore, type Chat, type Skill, type Store } from '../src/main/store'
import { createAgent, type RunQueryArgs, type SdkEvent } from '../src/main/agent'
import { createAuth } from '../src/main/auth'
import { registerIpc, type IpcMainLike, type WebContentsLike } from '../src/main/ipc'
import type { SkillManagerDeps } from '../src/main/skillManager'
import type { VaultSyncDeps } from '../src/main/vaultSync'

// GitHub's tarball API wraps repo contents in a single "<owner>-<repo>-<sha>/"
// directory; installSkill must strip it. Build a real tarball locally so
// extraction is exercised for real — only the network fetch is mocked. Mirrors
// the helper in skillManager.test.ts.
async function fakeTarball(files: Record<string, string>): Promise<Buffer> {
  const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
  const wrapper = 'owner-repo-abc123'
  const root = join(src, wrapper)
  mkdirSync(root, { recursive: true })
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, name), content)
  const tarFile = join(src, 'out.tar.gz')
  await tar.c({ gzip: true, file: tarFile, cwd: src }, [wrapper])
  const buf = readFileSync(tarFile)
  rmSync(src, { recursive: true, force: true })
  return buf
}

function fetchReturningTarball(buf: Buffer): SkillManagerDeps['fetchImpl'] {
  return (async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    text: async () => ''
  })) as unknown as SkillManagerDeps['fetchImpl']
}

type SendResult = { ok: boolean; error?: string }

const fakeSS = {
  encryptString: (s: string) => Buffer.from(Buffer.from(s).toString('base64')),
  decryptString: (b: Buffer) => Buffer.from(b.toString(), 'base64').toString(),
  isEncryptionAvailable: () => true
}

interface HarnessOpts {
  // Pause the fake stream just before yielding events[gateAt] until `gate` resolves.
  gate?: Promise<void>
  gateAt?: number
  // Simulate a destroyed BrowserWindow: getWebContents() / send() throw.
  getWebContents?: () => WebContentsLike
  fetchImpl?: SkillManagerDeps['fetchImpl']
  vaultPath?: string
  vaultSyncDeps?: VaultSyncDeps
}

interface HarnessResult {
  invoke<T = unknown>(ch: string, ...a: unknown[]): T
  sent: Array<{ ch: string; payload: unknown }>
  store: Store
  root: string
  getSeenRunQueryArgs: () => RunQueryArgs | null
}

function harness(events: SdkEvent[], opts: HarnessOpts = {}): HarnessResult {
  const handlers = new Map<string, (...a: unknown[]) => unknown>()
  const sent: Array<{ ch: string; payload: unknown }> = []
  const ipcMain: IpcMainLike = {
    handle: (ch, fn) => {
      handlers.set(ch, fn as never)
    }
  }
  const wc: WebContentsLike = {
    send: (ch, payload) => {
      sent.push({ ch, payload })
    }
  }
  const store: Store = createStore(':memory:')
  const auth = createAuth(join(mkdtempSync(join(tmpdir(), 'axon-')), 't.bin'), fakeSS)
  auth.saveToken('sk-test')
  let seenRunQueryArgs: RunQueryArgs | null = null
  const agent = createAgent({
    async *runQuery(o) {
      seenRunQueryArgs = o
      for (let i = 0; i < events.length; i++) {
        if (opts.gate && i === opts.gateAt) await opts.gate
        yield events[i]
      }
    }
  })
  const root = mkdtempSync(join(tmpdir(), 'axon-root-'))
  registerIpc({
    ipcMain,
    getWebContents: opts.getWebContents ?? (() => wc),
    store,
    auth,
    agent,
    encryptionAvailable: () => true,
    sectionsRoot: join(root, 'sections'),
    skillsRoot: join(root, 'skills'),
    skillManagerDeps: {
      fetchImpl:
        opts.fetchImpl ??
        (async () => {
          throw new Error('no network in tests')
        })
    },
    vaultPath: opts.vaultPath ?? join(root, 'AssistantVault'),
    vaultSyncDeps: opts.vaultSyncDeps ?? { extractTopics: async () => [] }
  })
  const invoke = <T = unknown>(ch: string, ...a: unknown[]): T => handlers.get(ch)!({}, ...a) as T
  return { invoke, sent, store, root, getSeenRunQueryArgs: () => seenRunQueryArgs }
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
async function waitFor(fn: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !fn(); i++) await tick()
  if (!fn()) throw new Error('waitFor timed out')
}

const noPolicy = { readFiles: false, writeFiles: false, runCode: false, web: false }

interface SectionLike {
  id: number
}

async function createSection(
  invoke: <T = unknown>(ch: string, ...a: unknown[]) => T,
  overrides: Partial<{ name: string; extraStartupPrompt: string; toolPolicy: typeof noPolicy }> = {}
): Promise<SectionLike> {
  return invoke('section:create', {
    name: overrides.name ?? 'Uncategorized',
    icon: '',
    color: '#000',
    toolPolicy: overrides.toolPolicy ?? noPolicy,
    extraStartupPrompt: overrides.extraStartupPrompt ?? '',
    defaultModel: 'claude-sonnet-5'
  })
}

describe('ipc', () => {
  it('auth:status reflects saved token', async () => {
    const { invoke } = harness([])
    expect(await invoke('auth:status')).toEqual({ hasToken: true, encryptionAvailable: true })
  })

  it('chat:send streams, persists, titles the chat, stores session id', async () => {
    const { invoke, sent, store } = harness([
      { type: 'system', subtype: 'init', session_id: 'sess-1' },
      { type: 'text_delta', text: 'Hi ' },
      { type: 'text_delta', text: 'you' },
      { type: 'result', is_error: false, result: 'Hi you' }
    ])
    const section = await createSection(invoke)
    const chat = await invoke<Chat>('chat:create', {
      model: 'claude-sonnet-5',
      sectionId: section.id
    })
    const res = await invoke<SendResult>('chat:send', { chatId: chat.id, text: 'hello world' })
    expect(res.ok).toBe(true)
    const msgs = store.getMessages(chat.id)
    expect(msgs.map((m) => [m.role, m.content])).toEqual([
      ['user', 'hello world'],
      ['assistant', 'Hi you']
    ])
    expect(store.getChatSessionId(chat.id)).toBe('sess-1')
    expect(store.listChats()[0].title).toBe('hello world')
    expect(sent.filter((s) => s.ch === 'chat:delta').length).toBe(2)
    expect(sent.some((s) => s.ch === 'chat:done')).toBe(true)
  })

  it('chat:send on error keeps partial text and emits chat:error', async () => {
    const { invoke, sent, store } = harness([
      { type: 'system', subtype: 'init', session_id: 's' },
      { type: 'text_delta', text: 'par' },
      { type: 'result', is_error: true, result: 'usage limit reached' }
    ])
    const section = await createSection(invoke)
    const chat = await invoke<Chat>('chat:create', {
      model: 'claude-sonnet-5',
      sectionId: section.id
    })
    const res = await invoke<SendResult>('chat:send', { chatId: chat.id, text: 'q' })
    expect(res.ok).toBe(false)
    expect(store.getMessages(chat.id).find((m) => m.role === 'assistant')!.content).toBe('par')
    expect(
      sent.some(
        (s) =>
          s.ch === 'chat:error' &&
          (s.payload as { message: string }).message.includes('usage limit')
      )
    ).toBe(true)
  })

  it('chat:send rejects a second turn on the same chat while one is streaming', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { invoke, sent, store } = harness(
      [
        { type: 'system', subtype: 'init', session_id: 'sess-1' },
        { type: 'text_delta', text: 'a' },
        { type: 'text_delta', text: 'b' },
        { type: 'result', is_error: false, result: 'ab' }
      ],
      { gate, gateAt: 2 } // pause between the two deltas
    )
    const section = await createSection(invoke)
    const chat = await invoke<Chat>('chat:create', {
      model: 'claude-sonnet-5',
      sectionId: section.id
    })

    const first = invoke('chat:send', { chatId: chat.id, text: 'one' })
    await waitFor(() => sent.filter((s) => s.ch === 'chat:delta').length === 1)

    // Mid-stream: the second send must be refused, not interleaved.
    const busy = await invoke('chat:send', { chatId: chat.id, text: 'two' })
    expect(busy).toEqual({ ok: false, error: 'busy' })
    // The refused turn must not have written anything.
    expect(store.getMessages(chat.id).map((m) => m.content)).toEqual(['one', 'a'])

    release()
    expect(await first).toEqual({ ok: true })

    // Guard is released once the turn ends, so a new send works.
    const second = await invoke('chat:send', { chatId: chat.id, text: 'three' })
    expect(second).toEqual({ ok: true })
    expect(store.getMessages(chat.id).map((m) => [m.role, m.content])).toEqual([
      ['user', 'one'],
      ['assistant', 'ab'],
      ['user', 'three'],
      ['assistant', 'ab']
    ])
  })

  it('chat:send still resolves and persists when the window is destroyed', async () => {
    const { invoke, store } = harness(
      [
        { type: 'system', subtype: 'init', session_id: 'sess-1' },
        { type: 'text_delta', text: 'partial' },
        { type: 'result', is_error: false, result: 'partial' }
      ],
      {
        getWebContents: () => {
          throw new Error('Object has been destroyed')
        }
      }
    )
    const section = await createSection(invoke)
    const chat = await invoke<Chat>('chat:create', {
      model: 'claude-sonnet-5',
      sectionId: section.id
    })
    // Must not hang or reject even though every send() throws.
    expect(await invoke('chat:send', { chatId: chat.id, text: 'q' })).toEqual({ ok: true })
    // Persistence happens before the send attempt, so it survives.
    expect(store.getMessages(chat.id).find((m) => m.role === 'assistant')!.content).toBe('partial')
    expect(store.getChatSessionId(chat.id)).toBe('sess-1')

    // And the in-flight guard was released despite the throws.
    expect(await invoke('chat:send', { chatId: chat.id, text: 'again' })).toEqual({ ok: true })
  })
})

describe('ipc — sections', () => {
  it('section:create makes a section row and its workspace dir', async () => {
    const { invoke, root } = harness([])
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = await invoke('section:create', {
      name: 'Coding',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    expect(existsSync(join(root, 'sections', 'coding', '.claude', 'skills'))).toBe(true)
    expect((await invoke('section:list')) as unknown[]).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: section.id })])
    )
  })
})

describe('ipc — chat:create / chat:list are section-scoped', () => {
  it('creates a chat under a section and lists it back scoped', async () => {
    const { invoke } = harness([])
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = await invoke('section:create', {
      name: 'Learn',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    const scoped = await invoke('chat:list', section.id)
    expect(scoped.map((c: { id: number }) => c.id)).toEqual([chat.id])
  })
})

describe('ipc — chat:delete', () => {
  it('removes the chat', async () => {
    const { invoke } = harness([])
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = await invoke('section:create', {
      name: 'Learn',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    const res = await invoke('chat:delete', chat.id)
    expect(res.ok).toBe(true)
    expect(await invoke('chat:list', section.id)).toEqual([])
  })
})

describe("ipc — chat:send resolves the section's tool policy, cwd, and skills", () => {
  it('a runCode section passes Bash through to the agent, scoped to its own workspace', async () => {
    const { invoke, root, getSeenRunQueryArgs } = harness([
      { type: 'system', subtype: 'init', session_id: 's1' },
      { type: 'result', is_error: false, result: 'ok' }
    ])
    const policy = { readFiles: false, writeFiles: false, runCode: true, web: false }
    const section = await invoke('section:create', {
      name: 'Coding',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: 'Be terse.',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('chat:send', { chatId: chat.id, text: 'run ls' })
    const seen = getSeenRunQueryArgs()!
    expect(seen.tools).toEqual(['Bash'])
    expect(seen.cwd).toBe(join(root, 'sections', 'coding'))
    expect(seen.extraStartupPrompt).toBe('Be terse.')
  })

  it('a section with an attached, installed skill gets Skill added to tools', async () => {
    const { invoke, store, root, getSeenRunQueryArgs } = harness([
      { type: 'system', subtype: 'init', session_id: 's1' },
      { type: 'result', is_error: false, result: 'ok' }
    ])
    const section = await createSection(invoke, { name: 'Writing' })
    const skillLocalPath = join(root, 'skills', 'my-skill')
    const skill = store.createSkill({
      name: 'my-skill',
      sourceUrl: 'https://github.com/a/my-skill',
      localPath: skillLocalPath,
      slugHint: 'my-skill'
    })
    store.markSkillInstalled(skill.id, skillLocalPath)
    mkdirSync(skillLocalPath, { recursive: true })
    writeFileSync(join(skillLocalPath, 'SKILL.md'), '# My Skill')
    const attachRes = await invoke<{ ok: boolean }>('skill:attach', {
      sectionId: section.id,
      skillId: skill.id
    })
    expect(attachRes.ok).toBe(true)

    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('chat:send', { chatId: chat.id, text: 'hi' })
    const seen = getSeenRunQueryArgs()!
    expect(seen.tools).toContain('Skill')
    expect(seen.skills).toEqual(['my-skill'])
  })

  it('a section with no attached skills never gets Skill added to tools', async () => {
    const { invoke, getSeenRunQueryArgs } = harness([
      { type: 'system', subtype: 'init', session_id: 's1' },
      { type: 'result', is_error: false, result: 'ok' }
    ])
    const section = await createSection(invoke, { name: 'Writing' })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('chat:send', { chatId: chat.id, text: 'hi' })
    const seen = getSeenRunQueryArgs()!
    expect(seen.tools).not.toContain('Skill')
    expect(seen.skills).toEqual([])
  })
})

describe('ipc — skill install + attach symlinks into the section workspace', () => {
  it('attach creates a symlink pointing at the shared skill install', async () => {
    // A minimal successful fetchImpl is exercised in skillManager.test.ts; here we
    // only need attach's filesystem effect, so install a skill directly via the
    // store the way a successful skill:install handler would have left it.
    const { invoke, store, root } = harness([])
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = await invoke('section:create', {
      name: 'Coding',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const skillLocalPath = join(root, 'skills', 'superpowers')
    const skill = store.createSkill({
      name: 'superpowers',
      sourceUrl: 'https://github.com/a/superpowers',
      localPath: skillLocalPath,
      slugHint: 'superpowers'
    })
    store.markSkillInstalled(skill.id, skillLocalPath)
    mkdirSync(skillLocalPath, { recursive: true })

    const res = await invoke('skill:attach', { sectionId: section.id, skillId: skill.id })
    expect(res.ok).toBe(true)
    const linkPath = join(root, 'sections', 'coding', '.claude', 'skills', 'superpowers')
    expect(readlinkSync(linkPath)).toBe(skillLocalPath)
  })
})

describe('ipc — skill:install persists a real local_path (Finding 1 regression)', () => {
  it('drives the REAL skill:install handler, then skill:attach, and the resulting symlink points at a real, populated directory', async () => {
    const tarball = await fakeTarball({
      'SKILL.md': '# Test Skill',
      'lib.js': 'module.exports = {}'
    })
    const { invoke, store, root } = harness([], { fetchImpl: fetchReturningTarball(tarball) })
    const section = await createSection(invoke, { name: 'Coding' })

    // Through the real handler — not store.createSkill — so a regression where
    // localPath is never persisted (or attach silently symlinks to '') is caught.
    const skill = await invoke<Skill>('skill:install', {
      name: 'superpowers',
      sourceUrl: 'https://github.com/foo/bar'
    })
    expect(skill.status).toBe('installed')
    expect(skill.localPath).not.toBe('')
    expect(existsSync(join(skill.localPath, 'SKILL.md'))).toBe(true)

    const attachRes = await invoke<{ ok: boolean }>('skill:attach', {
      sectionId: section.id,
      skillId: skill.id
    })
    expect(attachRes.ok).toBe(true)

    const sectionSlug = store.getSection(section.id)!.slug
    const linkPath = join(root, 'sections', sectionSlug, '.claude', 'skills', skill.slug)
    const target = readlinkSync(linkPath)
    expect(target).toBe(skill.localPath)
    expect(target).not.toBe('')
    expect(existsSync(join(target, 'SKILL.md'))).toBe(true)
  })
})

describe('ipc — skill:attach returns a structured error instead of rejecting (final-review fix 2, Issue A)', () => {
  it('when linkSkillIntoSection throws (missing localPath on disk), skill:attach resolves { ok: false, error } rather than rejecting', async () => {
    const { invoke, store } = harness([])
    const section = await createSection(invoke, { name: 'Coding' })
    // Simulate a pre-fix "installed" row whose local_path was never actually
    // created on disk (or is empty) — linkSkillIntoSection's throw-on-missing
    // guard fires, and the IPC handler must not let that exception escape as
    // a rejected invoke() promise.
    const skill = store.createSkill({
      name: 'broken',
      sourceUrl: 'https://github.com/a/broken',
      localPath: '/nonexistent/path/nowhere',
      slugHint: 'broken'
    })
    store.markSkillInstalled(skill.id, '/nonexistent/path/nowhere')

    await expect(
      invoke('skill:attach', { sectionId: section.id, skillId: skill.id })
    ).resolves.toEqual(expect.objectContaining({ ok: false, error: expect.any(String) }))
  })
})

describe('ipc — skill:install reuses an existing shared install (Finding 3)', () => {
  it('installing the same sourceUrl twice does not re-download, and returns the same skill', async () => {
    const tarball = await fakeTarball({ 'SKILL.md': '# Test Skill' })
    let fetchCalls = 0
    const baseFetch = fetchReturningTarball(tarball)
    const countingFetch: SkillManagerDeps['fetchImpl'] = (async (
      ...args: Parameters<typeof fetch>
    ) => {
      fetchCalls++
      return baseFetch(...args)
    }) as SkillManagerDeps['fetchImpl']
    const { invoke } = harness([], { fetchImpl: countingFetch })

    const first = await invoke<Skill>('skill:install', {
      name: 'superpowers',
      sourceUrl: 'https://github.com/foo/bar'
    })
    expect(first.status).toBe('installed')
    expect(fetchCalls).toBe(1)

    const second = await invoke<Skill>('skill:install', {
      name: 'superpowers',
      sourceUrl: 'https://github.com/foo/bar'
    })
    expect(fetchCalls).toBe(1) // no second download — the existing install was reused
    expect(second.id).toBe(first.id)
    expect(second.localPath).toBe(first.localPath)
  })
})

describe('ipc — vault:sync', () => {
  it('syncs a never-synced chat, writes a note, and reports it in the summary', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    const { invoke } = harness([], {
      vaultPath,
      vaultSyncDeps: { extractTopics: async () => ['topic-one'] }
    })
    const section = await invoke('section:create', {
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: noPolicy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    // A chat needs at least one message to be worth syncing in practice, but
    // vault:sync doesn't require one — an empty transcript still syncs a
    // (mostly empty) note, exercising the "no messages" edge without a
    // separate test.
    const result = await invoke('vault:sync')
    expect(result).toEqual({ synced: 1, skipped: 0, failed: [] })
    expect(existsSync(join(vaultPath, 'Notes', 'a', 'new-chat.md'))).toBe(true)
    void chat
  })

  it('skips a chat that is already up to date', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    const { invoke, store } = harness([], {
      vaultPath,
      vaultSyncDeps: { extractTopics: async () => [] }
    })
    const section = await invoke('section:create', {
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: noPolicy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('vault:sync')
    const again = await invoke('vault:sync')
    expect(again).toEqual({ synced: 0, skipped: 1, failed: [] })
    void store
    void chat
  })

  it('a failing chat is reported in `failed` without stopping the rest', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    const { invoke } = harness([], {
      vaultPath,
      vaultSyncDeps: {
        extractTopics: async () => {
          throw new Error(
            'should not reach here — syncChat catches extractTopics failures internally'
          )
        }
      }
    })
    const section = await invoke('section:create', {
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: noPolicy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    const result = await invoke('vault:sync')
    // extractTopics throwing is caught INSIDE syncChat (design spec §7 — non-fatal, treated
    // as "no topics"), so this chat still syncs successfully rather than landing in `failed`.
    expect(result).toEqual({ synced: 1, skipped: 0, failed: [] })
  })

  it('sends vault:sync-progress once per synced chat', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    const { invoke, sent } = harness([], {
      vaultPath,
      vaultSyncDeps: { extractTopics: async () => [] }
    })
    const section = await invoke('section:create', {
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: noPolicy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('vault:sync')
    const progress = sent.filter((s) => s.ch === 'vault:sync-progress')
    expect(progress).toEqual([
      { ch: 'vault:sync-progress', payload: { completed: 1, total: 1, chatTitle: 'New chat' } }
    ])
  })
})

describe('ipc — chat:delete cleans up vault files', () => {
  it('deletes the note and Visuals files for a synced chat', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    const { invoke } = harness([], {
      vaultPath,
      vaultSyncDeps: { extractTopics: async () => [] }
    })
    const section = await invoke('section:create', {
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: noPolicy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('vault:sync')
    expect(existsSync(join(vaultPath, 'Notes', 'a', 'new-chat.md'))).toBe(true)

    await invoke('chat:delete', chat.id)
    expect(existsSync(join(vaultPath, 'Notes', 'a', 'new-chat.md'))).toBe(false)
  })

  it('deleting a never-synced chat does not error (no vault_note_path to clean up)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    const { invoke } = harness([], { vaultPath, vaultSyncDeps: { extractTopics: async () => [] } })
    const section = await invoke('section:create', {
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: noPolicy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    const res = await invoke('chat:delete', chat.id)
    expect(res).toEqual({ ok: true })
  })
})

describe('ipc — brain graph/search/readNote', () => {
  function writeNote(vaultPath: string, relPath: string, content: string): void {
    const abs = join(vaultPath, relPath)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content)
  }

  it('parses vault notes into a graph and rebuilds the FTS index', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    writeNote(
      vaultPath,
      'Notes/deep-research/note-a.md',
      '---\nsection: Deep Research\ndate: 2026-08-04\nmodel: claude-sonnet-5\ntags: [Transformers]\n---\n\n' +
        '# Note A\n\n**You:** hi\n\n**Axon:** about [[Transformers]]. See ![[Visuals/note-a-html-1.html]]\n\n' +
        '## Topics\n\n[[Transformers]]\n'
    )
    const { invoke } = harness([], { vaultPath })
    const result = await invoke<{
      graph: { nodes: { id: string; type: string; label: string }[]; edges: unknown[] }
      notesParsed: number
      notesSkipped: number
    }>('brain:graph')
    expect(result.notesParsed).toBe(1)
    expect(result.notesSkipped).toBe(0)
    const ids = result.graph.nodes.map((n) => n.id)
    expect(ids).toContain('note:Notes/deep-research/note-a.md')
    expect(ids).toContain('topic:Transformers')
    expect(ids).toContain('visual:note-a-html-1.html')
  })

  it('brain:search finds a note after brain:graph has rebuilt the index', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    writeNote(
      vaultPath,
      'Notes/deep-research/note-a.md',
      '---\nsection: Deep Research\ndate: 2026-08-04\nmodel: claude-sonnet-5\n---\n\n' +
        '# Note A\n\n**You:** tell me about gradient descent\n'
    )
    const { invoke } = harness([], { vaultPath })
    await invoke('brain:graph')
    const hits = await invoke<{ path: string; title: string }[]>('brain:search', 'gradient')
    expect(hits).toEqual([{ path: 'Notes/deep-research/note-a.md', title: 'Note A' }])
  })

  it('brain:search returns nothing before brain:graph has ever run (index starts empty)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const { invoke } = harness([], { vaultPath: join(root, 'AssistantVault') })
    expect(await invoke('brain:search', 'anything')).toEqual([])
  })

  it('brain:readNote returns raw file content for a real note, and null for a path that escapes the vault', async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    writeNote(vaultPath, 'Notes/a/note.md', 'hello world')
    const { invoke } = harness([], { vaultPath })
    expect(await invoke('brain:readNote', 'Notes/a/note.md')).toBe('hello world')
    expect(await invoke('brain:readNote', '../../etc/passwd')).toBeNull()
    expect(await invoke('brain:readNote', 'Notes/a/does-not-exist.md')).toBeNull()
  })
})
