import { writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { Chat, Message, Section, Store } from './store'
import { reserveNotePath } from './vault'

export interface VaultSyncDeps {
  extractTopics(transcriptText: string, token: string): Promise<string[]>
}

const KIND_LABEL = { html: 'HTML', svg: 'SVG', mermaid: 'Diagram' } as const
type ArtifactKind = keyof typeof KIND_LABEL

export interface EmbeddedArtifact {
  kind: ArtifactKind
  title: string
  content: string
  /** null for mermaid — embedded inline as a native fence, no separate file written */
  fileName: string | null
}

// A separate, main-process-side copy of the fence-matching logic in
// src/renderer/src/lib/extractArtifacts.ts — intentional, not an oversight:
// that file is a renderer module (bundled by Vite for the browser context)
// and this one runs in the main process; the two build targets don't share
// TypeScript modules in this project (mirrors how api.ts already keeps its
// own independent copies of Section/Chat/Message rather than importing
// store.ts's runtime code into the renderer).
const FENCE_RE = /```(\w+)\r?\n([\s\S]*?)```/g

/**
 * Scans one message's content for html/svg/mermaid fences. html/svg fences
 * are replaced in the returned text with an Obsidian embed link
 * (`![[Visuals/<chatSlug>-<kind>-<n>.<ext>]]`) and reported with a
 * `fileName` for the caller to actually write. mermaid fences are left
 * completely unchanged in the text — Obsidian renders a ```mermaid fence
 * natively, so no separate file or substitution is needed, which also
 * sidesteps mermaid.js requiring a DOM (unavailable in the main process).
 */
export function embedArtifactsInMessage(
  content: string,
  chatSlug: string,
  startIndex: number
): { text: string; artifacts: EmbeddedArtifact[] } {
  const artifacts: EmbeddedArtifact[] = []
  let n = startIndex
  FENCE_RE.lastIndex = 0
  const text = content.replace(FENCE_RE, (whole: string, langRaw: string, body: string) => {
    const lang = langRaw.toLowerCase()
    if (lang !== 'html' && lang !== 'svg' && lang !== 'mermaid') return whole
    const trimmed = body.trim()
    if (!trimmed) return whole
    n += 1
    const kind = lang as ArtifactKind
    const label = KIND_LABEL[kind]
    const title = `${label} ${n}`
    if (kind === 'mermaid') {
      artifacts.push({ kind, title, content: trimmed, fileName: null })
      return whole
    }
    const ext = kind === 'html' ? 'html' : 'svg'
    const fileName = `${chatSlug}-${label.toLowerCase()}-${n}.${ext}`
    artifacts.push({ kind, title, content: trimmed, fileName })
    return `![[Visuals/${fileName}]]`
  })
  return { text, artifacts }
}

export interface VaultNoteInput {
  sectionName: string
  chatTitle: string
  model: string
  /** SQLite `datetime('now')` format, e.g. "2026-08-02 10:00:00" */
  createdAt: string
  /** already role-labeled, artifact-substituted text per message, in order */
  messageBlocks: string[]
  topics: string[]
}

/** Pure note assembly — frontmatter + title + transcript + an optional Topics section. */
export function formatVaultNote(input: VaultNoteInput): string {
  const { sectionName, chatTitle, model, createdAt, messageBlocks, topics } = input
  const date = createdAt.slice(0, 10)
  const tagsLine = topics.length > 0 ? `tags: [${topics.join(', ')}]\n` : ''
  const frontmatter = `---\nsection: ${sectionName}\ndate: ${date}\nmodel: ${model}\n${tagsLine}---\n\n`
  const title = `# ${chatTitle}\n\n`
  const body = messageBlocks.join('\n\n')
  const topicsSection =
    topics.length > 0 ? `\n\n## Topics\n\n${topics.map((t) => `[[${t}]]`).join(' ')}\n` : '\n'
  return frontmatter + title + body + topicsSection
}

const roleLabel = (role: 'user' | 'assistant'): string =>
  role === 'user' ? '**You:**' : '**Axon:**'

export type SyncChatResult = { ok: true; notePath: string } | { ok: false; error: string }

/**
 * Syncs one chat to the vault: writes/overwrites its note at a stable path,
 * writes any html/svg artifacts as real Visuals/ files, and records the
 * sync in the store. Never throws — a failure (extraction, file write, or
 * anything else) is caught and returned as `{ok: false, error}` so the
 * caller's loop over many chats can continue past it (design spec §7).
 */
export async function syncChat(
  chat: Chat,
  section: Section,
  messages: Message[],
  vaultPath: string,
  token: string,
  store: Pick<Store, 'setChatVaultSync'>,
  deps: VaultSyncDeps
): Promise<SyncChatResult> {
  try {
    const notePath = await reserveNotePath(vaultPath, section.slug, chat.title, chat.vaultNotePath)
    const chatSlug = basename(notePath, '.md')

    let runningIndex = 0
    const messageBlocks: string[] = []
    const allArtifacts: EmbeddedArtifact[] = []
    for (const m of messages) {
      if (m.role === 'assistant') {
        const { text, artifacts } = embedArtifactsInMessage(m.content, chatSlug, runningIndex)
        runningIndex += artifacts.length
        messageBlocks.push(`${roleLabel(m.role)} ${text}`)
        allArtifacts.push(...artifacts)
      } else {
        messageBlocks.push(`${roleLabel(m.role)} ${m.content}`)
      }
    }

    const transcriptText = messages.map((m) => `${m.role}: ${m.content}`).join('\n')
    // Wrapped separately from the rest of the function (not just relying on
    // realVaultSyncDeps catching internally): design spec §7 requires
    // extraction failure to be non-fatal to the WHOLE sync, and VaultSyncDeps
    // is an injectable interface — a future/test implementation might not
    // catch on its own, so this is the actual guarantee, not a convenience.
    let topics: string[] = []
    try {
      topics = await deps.extractTopics(transcriptText, token)
    } catch {
      topics = []
    }

    const note = formatVaultNote({
      sectionName: section.name,
      chatTitle: chat.title,
      model: chat.model,
      createdAt: chat.createdAt,
      messageBlocks,
      topics
    })

    for (const a of allArtifacts) {
      if (!a.fileName) continue
      await writeFile(join(vaultPath, 'Visuals', a.fileName), a.content, 'utf8')
    }
    await writeFile(join(vaultPath, notePath), note, 'utf8')

    store.setChatVaultSync(chat.id, notePath)
    return { ok: true, notePath }
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** Best-effort extraction of a top-level JSON array substring from a model's raw text response — models sometimes wrap requested JSON in prose or a code fence despite instructions not to. */
function extractJsonArraySubstring(text: string): string {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start === -1 || end === -1 || end < start) return text
  return text.slice(start, end + 1)
}

/**
 * Real implementation: a single, non-streaming, fully-locked-down SDK call
 * (tools: [], settingSources: [], a deny-all canUseTool backstop) — this is
 * a structured extraction utility, not a chat turn, and does not reuse or
 * touch agent.ts's per-section tool-policy machinery at all.
 */
export function realVaultSyncDeps(): VaultSyncDeps {
  return {
    async extractTopics(transcriptText, token) {
      try {
        const { query, tmpdir } = await importDeps()
        const env = { ...process.env }
        delete env.ANTHROPIC_API_KEY
        delete env.ANTHROPIC_AUTH_TOKEN
        delete env.CLAUDE_API_KEY
        env.CLAUDE_CODE_OAUTH_TOKEN = token
        const prompt =
          'Extract up to 8 short topics, concepts, or paper names mentioned in this chat ' +
          'transcript, as a JSON array of strings and nothing else (no prose, no code fence). ' +
          `If nothing substantive is mentioned, return [].\n\nTranscript:\n${transcriptText}`
        let result = ''
        // The one production `query()` call that does NOT pass `sandbox`
        // (agent.ts's does). Inert today: `tools: []` + `settingSources: []`
        // + `allowedTools: []` + a deny-all `canUseTool` mean no `Bash` can
        // run here at all, so sandbox config would be dead weight. If this
        // call's tool policy is ever loosened to allow `Bash`, it needs
        // `sandbox: computeSandboxSettings(...)` too — otherwise it becomes
        // the single unconfined production SDK call path.
        const stream = query({
          prompt,
          options: {
            model: 'claude-haiku-4-5-20251001',
            cwd: tmpdir(),
            tools: [],
            allowedTools: [],
            disallowedTools: [],
            settingSources: [],
            canUseTool: async () => ({
              behavior: 'deny',
              message: 'Vault sync: no tools available.'
            }),
            env
          }
        })
        for await (const msg of stream) {
          if (msg.type === 'result' && msg.subtype === 'success') result = msg.result
        }
        const parsed = JSON.parse(extractJsonArraySubstring(result)) as unknown
        if (!Array.isArray(parsed)) return []
        return parsed
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .slice(0, 8)
      } catch {
        // Non-fatal by design (design spec §7): the note still syncs with no topics.
        return []
      }
    }
  }
}

async function importDeps(): Promise<{
  query: typeof import('@anthropic-ai/claude-agent-sdk').query
  tmpdir: typeof import('node:os').tmpdir
}> {
  const [{ query }, { tmpdir }] = await Promise.all([
    import('@anthropic-ai/claude-agent-sdk'),
    import('node:os')
  ])
  return { query, tmpdir }
}
