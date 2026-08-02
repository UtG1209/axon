# Axon Phase 4 — Artifacts Pane Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A second panel in chat view that renders HTML, SVG, and mermaid-diagram artifacts live in a sandboxed frame instead of as raw code blocks, plus general markdown rendering for chat text (closing a Phase 1 gap the same parsing pass makes nearly free).

**Architecture:** One pure function, `extractArtifacts`, scans an assistant message's markdown for fenced ` ```html `/` ```svg `/` ```mermaid ` blocks — no new SDK tool, no change to the per-section tool-policy lockdown. `html`/`svg` render in a sandboxed `<iframe srcdoc>` (no `window.axon` access, no network); `mermaid` renders directly via the `mermaid` package (its parser never executes the diagram text as code). The pane's artifact list is a *derived* value — recomputed from already-loaded message content on every render, in both `ChatView` and `HistoryScreen` — not separate state to keep in sync. A new `artifacts` SQLite table records extracted artifacts as a side effect when a message settles, purely so Phase 5's future vault-export job has something to read later; nothing in this phase reads it back.

**Tech Stack:** React 18, Tailwind CSS, TypeScript (unchanged). New dependencies: `react-markdown`, `remark-gfm`, `rehype-highlight`, `highlight.js`, `mermaid` (all MIT/BSD-3).

## Global Constraints

- Project root: `~/cursor/axon`. Phase 4 of the existing app — no new scaffold.
- **No git commits without the user's explicit approval** (standing user rule). At every commit checkpoint: stop, ask the user, commit only on "yes".
- Design spec for this phase: `docs/superpowers/specs/2026-08-02-axon-phase4-artifacts-design.md`. Parent product spec: `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§4 screen 3, §11 phase 4).
- **Detection mechanism, not negotiable per the approved design:** fenced-code-block parsing, never a new agent tool. This means CLAUDE.md hard rule #3's four-layer tool-policy lockdown (`src/main/agent.ts`, `src/main/toolPolicy.ts`) is **not touched anywhere in this plan** — no task adds a tool, changes `computeToolAccess`, or touches `canUseTool`. If any task's implementer finds themselves editing those files, stop and re-read the design spec §2.
- **Security-critical, verify explicitly at manual test time:** the `html`/`svg` sandboxed iframe (`ArtifactFrame.tsx`, Task 4) must never receive `allow-same-origin` in its `sandbox` attribute, and its `srcDoc` must always carry the CSP meta tag blocking network access. Do not "simplify" this by loosening the sandbox to make an artifact "just work" — a broken artifact is the correct, intended behavior for anything that assumes network access (design spec §3).
- **Renderer-only pure-function test policy** (same as Phase 3): `src/renderer/src/lib/extractArtifacts.ts` is DOM-free and gets real Vitest coverage in `tests/`. The new components (`ArtifactFrame.tsx`, `MermaidDiagram.tsx`, `ArtifactsPane.tsx`) and the modified ones (`MessageList.tsx`, `ChatView.tsx`, `HistoryScreen.tsx`) get no automated tests — matches Phase 1-3 precedent (no jsdom in this project's Vitest setup; `vitest.config.ts` only includes `tests/**/*.test.ts`, not `.tsx`). Verified manually in the final task.
- Design quality bar (parent spec §12, unchanged): no Inter, no template-card look, every new screen/state ships loading, empty, and error states. Reuse the existing tokens in `theme.css`/`tailwind.config.js`; this phase adds one new CSS block (`.axon-prose`, Task 3) for markdown vertical rhythm, no new color/font tokens.
- Main-process modules stay Electron-free and dependency-injected — `src/main/store.ts`'s new table/method follow the exact same `better-sqlite3` prepared-statement style already used for every other table in that file.
- New dependencies are installed with plain `npm install <pkg>` (no hand-picked version pins) — same convention Phase 2 used for `tar`.

## File Structure

```
axon/
├── package.json                                MODIFY: react-markdown, remark-gfm, rehype-highlight, highlight.js, mermaid
├── src/main/
│   ├── store.ts                                MODIFY: artifacts table, ArtifactKind type, recordArtifacts
│   └── ipc.ts                                   MODIFY: artifact:record channel
├── src/preload/index.ts                        MODIFY: artifactRecord bridge method
├── src/renderer/src/
│   ├── theme.css                               MODIFY: .axon-prose markdown rhythm block
│   ├── lib/
│   │   ├── api.ts                              MODIFY: ArtifactKind type, api.artifactRecord signature
│   │   └── extractArtifacts.ts                 CREATE: extractArtifacts, deriveArtifacts, ARTIFACT_LANGS
│   └── components/
│       ├── MessageList.tsx                     MODIFY: AssistantTurn renders markdown, routes artifact fences to a chip
│       ├── ChatView.tsx                        MODIFY: derives artifacts, split layout, persist-on-settle
│       ├── HistoryScreen.tsx                   MODIFY: derives artifacts, reuses ArtifactsPane
│       └── artifacts/
│           ├── ArtifactFrame.tsx               CREATE: sandboxed iframe for html/svg
│           ├── MermaidDiagram.tsx              CREATE: mermaid render + fallback
│           └── ArtifactsPane.tsx               CREATE: tab strip + collapse
└── tests/
    ├── extractArtifacts.test.ts                CREATE
    ├── store.test.ts                           MODIFY: `artifacts` describe block
    └── ipc.test.ts                             MODIFY: `ipc — artifacts` describe block
```

---

### Task 1: `extractArtifacts` / `deriveArtifacts` pure functions

**Files:**
- Create: `src/renderer/src/lib/extractArtifacts.ts`
- Test: `tests/extractArtifacts.test.ts`

**Interfaces:**
- Consumes: `Message` type from `src/renderer/src/lib/api.ts` (already exists, unchanged by this task — used only as a type for `deriveArtifacts`'s input shape).
- Produces (used by every later task):

```ts
export type ArtifactKind = 'html' | 'svg' | 'mermaid'
export const ARTIFACT_LANGS: ReadonlySet<string>
export interface ExtractedArtifact { kind: ArtifactKind; title: string; content: string }
export function extractArtifacts(markdown: string, startIndex?: number): ExtractedArtifact[]
export function deriveArtifacts(messages: { role: string; content: string }[]): ExtractedArtifact[]
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/extractArtifacts.test.ts
import { describe, it, expect } from 'vitest'
import { extractArtifacts, deriveArtifacts } from '../src/renderer/src/lib/extractArtifacts'

describe('extractArtifacts', () => {
  it('extracts a single html fence, titled "HTML 1"', () => {
    const md = 'Here is a page:\n```html\n<p>hi</p>\n```\nDone.'
    expect(extractArtifacts(md)).toEqual([{ kind: 'html', title: 'HTML 1', content: '<p>hi</p>' }])
  })

  it('extracts multiple fences of mixed kinds in document order, numbering sequentially', () => {
    const md = ['```mermaid', 'graph TD; A-->B;', '```', 'some text', '```svg', '<svg></svg>', '```'].join(
      '\n'
    )
    expect(extractArtifacts(md)).toEqual([
      { kind: 'mermaid', title: 'Diagram 1', content: 'graph TD; A-->B;' },
      { kind: 'svg', title: 'SVG 2', content: '<svg></svg>' }
    ])
  })

  it('continues numbering from startIndex, for artifacts already counted earlier in the chat', () => {
    const md = '```html\n<b>x</b>\n```'
    expect(extractArtifacts(md, 3)).toEqual([{ kind: 'html', title: 'HTML 4', content: '<b>x</b>' }])
  })

  it('is case-insensitive on the fence language tag', () => {
    expect(extractArtifacts('```HTML\n<b>x</b>\n```')).toEqual([
      { kind: 'html', title: 'HTML 1', content: '<b>x</b>' }
    ])
  })

  it('ignores fences in other languages', () => {
    expect(extractArtifacts('```python\nprint(1)\n```')).toEqual([])
  })

  it('ignores an empty or whitespace-only fenced block', () => {
    expect(extractArtifacts('```html\n   \n```')).toEqual([])
  })

  it('returns nothing for markdown with no fences', () => {
    expect(extractArtifacts('just plain text')).toEqual([])
  })

  it('returns nothing for an unterminated fence (no closing ```)', () => {
    expect(extractArtifacts('```html\n<p>unfinished')).toEqual([])
  })

  it('does not leak match state across calls (global regex lastIndex)', () => {
    const md = '```html\n<p>a</p>\n```'
    expect(extractArtifacts(md)).toEqual(extractArtifacts(md))
  })
})

describe('deriveArtifacts', () => {
  it('derives artifacts only from assistant messages, in message order, with chat-wide sequential titles', () => {
    const messages = [
      { role: 'user', content: '```html\n<p>ignored, user turn</p>\n```' },
      { role: 'assistant', content: '```mermaid\ngraph TD; A-->B;\n```' },
      { role: 'user', content: 'ok' },
      { role: 'assistant', content: 'no artifact here, then:\n```svg\n<svg/>\n```' }
    ]
    expect(deriveArtifacts(messages)).toEqual([
      { kind: 'mermaid', title: 'Diagram 1', content: 'graph TD; A-->B;' },
      { kind: 'svg', title: 'SVG 2', content: '<svg/>' }
    ])
  })

  it('returns an empty list for messages with no artifacts', () => {
    expect(deriveArtifacts([{ role: 'assistant', content: 'just text' }])).toEqual([])
  })

  it('returns an empty list for no messages', () => {
    expect(deriveArtifacts([])).toEqual([])
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `extractArtifacts` module not found.

- [ ] **Step 3: Implement**

```ts
// src/renderer/src/lib/extractArtifacts.ts
export type ArtifactKind = 'html' | 'svg' | 'mermaid'

export interface ExtractedArtifact {
  kind: ArtifactKind
  title: string
  content: string
}

const KIND_LABELS: Record<ArtifactKind, string> = {
  html: 'HTML',
  svg: 'SVG',
  mermaid: 'Diagram'
}

/** Fence languages routed to the artifacts pane instead of a code block — shared with MessageList's code renderer so the two never drift. */
export const ARTIFACT_LANGS: ReadonlySet<string> = new Set(['html', 'svg', 'mermaid'])

const FENCE_RE = /```(\w+)\r?\n([\s\S]*?)```/g

/**
 * Scans markdown for fenced code blocks tagged html/svg/mermaid and returns
 * them as artifacts. `startIndex` is the count of artifacts already extracted
 * earlier in the same chat, so titles stay sequential across the whole chat
 * (not just this one message) — callers with multi-message context should use
 * `deriveArtifacts` instead of calling this directly with a hand-tracked count.
 */
export function extractArtifacts(markdown: string, startIndex = 0): ExtractedArtifact[] {
  const results: ExtractedArtifact[] = []
  let n = startIndex
  // Reset lastIndex explicitly: FENCE_RE is a module-level `g`-flagged regex,
  // and RegExp.exec mutates lastIndex on the object itself — without this, a
  // second call in the same tick would silently resume from the first call's
  // end position instead of scanning from the start.
  FENCE_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = FENCE_RE.exec(markdown)) !== null) {
    const lang = match[1].toLowerCase()
    if (!ARTIFACT_LANGS.has(lang)) continue
    const content = match[2].trim()
    if (!content) continue
    const kind = lang as ArtifactKind
    n += 1
    results.push({ kind, title: `${KIND_LABELS[kind]} ${n}`, content })
  }
  return results
}

/**
 * Derives every artifact across a chat's messages, in order, with chat-wide
 * sequential titles. Shared by ChatView (derived from live/loaded transcript
 * state) and HistoryScreen (derived from a loaded read-only transcript) so
 * both render identically without a separate persisted read path.
 */
export function deriveArtifacts(messages: { role: string; content: string }[]): ExtractedArtifact[] {
  const all: ExtractedArtifact[] = []
  for (const m of messages) {
    if (m.role !== 'assistant') continue
    const found = extractArtifacts(m.content, all.length)
    all.push(...found)
  }
  return all
}
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all `extractArtifacts`/`deriveArtifacts` tests PASS, full suite still green (59 existing + these new ones).
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 2: `artifacts` table + `recordArtifacts` store method + `artifact:record` IPC

**Files:**
- Modify: `src/main/store.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/lib/api.ts`
- Test: `tests/store.test.ts`, `tests/ipc.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1 (this task's DB/IPC layer is independent of the pure-function layer; `ArtifactKind`'s three literal values are duplicated here as an inline union, matching how this codebase already inlines small unions like `Skill['status']` rather than sharing a single type across the main/renderer boundary).
- Produces (used by Task 5):

```ts
// src/main/store.ts — Store interface addition
recordArtifacts(
  chatId: number,
  messageId: number,
  artifacts: { kind: 'html' | 'svg' | 'mermaid'; title: string; content: string }[]
): void
```

```ts
// src/preload/index.ts / src/renderer/src/lib/api.ts — bridge addition
artifactRecord(
  chatId: number,
  messageId: number,
  artifacts: { kind: 'html' | 'svg' | 'mermaid'; title: string; content: string }[]
): Promise<{ ok: boolean }>
```

- [ ] **Step 1: Write failing store tests**

No read method exists in this phase (design spec §5 — write-only, for Phase
5's future vault export), so these tests assert indirectly via a raw query
against the same db file — the same way `store.test.ts`'s migration tests
already reach past the `Store` interface when needed (see the "demotes
pre-fix installed skill rows" migration test). This needs a real file path,
not `:memory:`: an in-memory database is only reachable through the single
`Database` handle that opened it, and these tests need a second, independent
handle onto the same data.

```ts
// tests/store.test.ts — append this describe block
describe('artifacts', () => {
  it('records artifacts for a message, persisted with their chat/message ids', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'axon.db')
    const s = createStore(file)
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = s.createSection({
      name: 'Paper Summarizer',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = s.createChat('claude-sonnet-5', section.id)
    const msg = s.addMessage(chat.id, 'assistant', '```html\n<p>hi</p>\n```')

    s.recordArtifacts(chat.id, msg.id, [{ kind: 'html', title: 'HTML 1', content: '<p>hi</p>' }])
    s.close()

    const raw = new Database(file)
    const rows = raw
      .prepare(`SELECT chat_id, message_id, kind, title, content FROM artifacts`)
      .all() as { chat_id: number; message_id: number; kind: string; title: string; content: string }[]
    raw.close()
    expect(rows).toEqual([
      { chat_id: chat.id, message_id: msg.id, kind: 'html', title: 'HTML 1', content: '<p>hi</p>' }
    ])
  })

  it('records multiple artifacts for the same message in order', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'axon.db')
    const s = createStore(file)
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = s.createSection({
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = s.createChat('claude-sonnet-5', section.id)
    const msg = s.addMessage(chat.id, 'assistant', 'two artifacts')
    s.recordArtifacts(chat.id, msg.id, [
      { kind: 'mermaid', title: 'Diagram 1', content: 'graph TD; A-->B;' },
      { kind: 'svg', title: 'SVG 2', content: '<svg/>' }
    ])
    s.close()

    const raw = new Database(file)
    const titles = (raw.prepare(`SELECT title FROM artifacts ORDER BY id ASC`).all() as { title: string }[]).map(
      (r) => r.title
    )
    raw.close()
    expect(titles).toEqual(['Diagram 1', 'SVG 2'])
  })

  it('recordArtifacts with an empty array is a no-op', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'axon.db')
    const s = createStore(file)
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = s.createSection({
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = s.createChat('claude-sonnet-5', section.id)
    const msg = s.addMessage(chat.id, 'assistant', 'no artifacts here')
    s.recordArtifacts(chat.id, msg.id, [])
    s.close()

    const raw = new Database(file)
    const count = (raw.prepare(`SELECT COUNT(*) as c FROM artifacts`).get() as { c: number }).c
    raw.close()
    expect(count).toBe(0)
  })
})
```

(`tests/store.test.ts` already imports `Database` from `better-sqlite3`, `mkdtempSync`/`tmpdir`/`join`, and `createStore` at its top — no new imports needed for this test file.)

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `recordArtifacts is not a function`.

- [ ] **Step 3: Implement the table + store method**

```ts
// src/main/store.ts — diff: add the new table to the existing db.exec(...) block, right after the `messages` table
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL REFERENCES chats(id),
      role TEXT NOT NULL CHECK (role IN ('user','assistant')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
+    CREATE TABLE IF NOT EXISTS artifacts (
+      id INTEGER PRIMARY KEY AUTOINCREMENT,
+      chat_id INTEGER NOT NULL REFERENCES chats(id),
+      message_id INTEGER NOT NULL REFERENCES messages(id),
+      kind TEXT NOT NULL CHECK (kind IN ('html','svg','mermaid')),
+      title TEXT NOT NULL,
+      content TEXT NOT NULL,
+      created_at TEXT NOT NULL DEFAULT (datetime('now'))
+    );
  `)
```

(This is a brand-new table using `CREATE TABLE IF NOT EXISTS`, the same pattern `sections`/`skills`/`section_skills` already use — idempotent by construction, no `PRAGMA table_info` migration needed. Only `ALTER TABLE ADD COLUMN` on an *existing* table needs that guarded pattern, and this task adds no such column.)

```ts
// src/main/store.ts — diff: Store interface, add after updateMessageContent
  updateMessageContent(id: number, content: string): void
+  recordArtifacts(
+    chatId: number,
+    messageId: number,
+    artifacts: { kind: 'html' | 'svg' | 'mermaid'; title: string; content: string }[]
+  ): void
  setChatTitle(chatId: number, title: string): void
```

```ts
// src/main/store.ts — diff: implementation, add right after updateMessageContent's implementation
    updateMessageContent(id, content) {
      db.prepare(`UPDATE messages SET content = ? WHERE id = ?`).run(content, id)
    },
+    recordArtifacts(chatId, messageId, artifacts) {
+      if (artifacts.length === 0) return
+      const insert = db.prepare(
+        `INSERT INTO artifacts (chat_id, message_id, kind, title, content) VALUES (?,?,?,?,?)`
+      )
+      for (const a of artifacts) insert.run(chatId, messageId, a.kind, a.title, a.content)
+    },
    setChatTitle(chatId, title) {
```

- [ ] **Step 4: Run to verify pass** — `npm test` → the three new store tests PASS.

- [ ] **Step 5: Write failing IPC test**

```ts
// tests/ipc.test.ts — append this describe block
describe('ipc — artifact:record', () => {
  it('persists rows for the given chat/message', async () => {
    const { invoke, store } = harness([])
    const section = await invoke('section:create', {
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: noPolicy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    const msg = store.addMessage(chat.id, 'assistant', '```html\n<p>hi</p>\n```')

    const res = await invoke('artifact:record', {
      chatId: chat.id,
      messageId: msg.id,
      artifacts: [{ kind: 'html', title: 'HTML 1', content: '<p>hi</p>' }]
    })
    expect(res).toEqual({ ok: true })
  })
})
```

(`harness()` already returns `store` alongside `invoke` — see the `HarnessResult` interface at the top of this file — so this test reaches the real `Store` instance the IPC layer is wired to, exactly like the existing `'chat:send streams, persists...'` tests do.)

- [ ] **Step 6: Run to verify fail** — `npm test` → FAIL: no handler registered for `artifact:record`.

- [ ] **Step 7: Wire the IPC channel**

```ts
// src/main/ipc.ts — diff: add right after the chat:messages handler, before chat:delete
  ipcMain.handle('chat:messages', (_e, chatId: number) => store.getMessages(chatId))
+  ipcMain.handle(
+    'artifact:record',
+    (
+      _e,
+      {
+        chatId,
+        messageId,
+        artifacts
+      }: {
+        chatId: number
+        messageId: number
+        artifacts: { kind: 'html' | 'svg' | 'mermaid'; title: string; content: string }[]
+      }
+    ) => {
+      store.recordArtifacts(chatId, messageId, artifacts)
+      return { ok: true }
+    }
+  )
  ipcMain.handle('chat:delete', (_e, chatId: number) => {
```

- [ ] **Step 8: Run to verify pass** — `npm test` → the new IPC test PASSES, full suite green.

- [ ] **Step 9: Wire the preload bridge and renderer type**

```ts
// src/preload/index.ts — diff
  chatSend: (args: { chatId: number; text: string }): Promise<OkOrError> =>
    ipcRenderer.invoke('chat:send', args),
+  artifactRecord: (
+    chatId: number,
+    messageId: number,
+    artifacts: { kind: 'html' | 'svg' | 'mermaid'; title: string; content: string }[]
+  ): Promise<{ ok: boolean }> =>
+    ipcRenderer.invoke('artifact:record', { chatId, messageId, artifacts }),
```

```ts
// src/renderer/src/lib/api.ts — diff: no import changes needed (this file already
// re-declares its own Chat/Message/Section/Skill shapes independent of src/main —
// the AxonApi type from preload's `window.axon` is what actually enforces the
// contract; this file's own types are for the renderer's own component props).
// No new interface needed here — `api.artifactRecord` is used directly via
// `window.axon`'s typed bridge, same as `api.chatSend` already is.
```

(No edit to `api.ts` is actually required by this task — `export const api = window.axon` already exposes `artifactRecord` with the correct type the moment the preload bridge above compiles, exactly like every other `api.*` method. This step exists only to confirm that explicitly, so the next task doesn't go looking for a method that isn't there.)

- [ ] **Step 10: Verify** — `npm run typecheck` clean (both node and web — `api.artifactRecord` should already be callable with full type inference from `ChatView` once Task 5 uses it). `npm run lint` — 0 errors in touched files. `npm test` — full suite green.
- [ ] **Step 11: Checkpoint** — ask user before commit.

---

### Task 3: Markdown rendering in `MessageList`

**Files:**
- Modify: `src/renderer/src/components/MessageList.tsx`, `src/renderer/src/theme.css`, `package.json`

**Interfaces:**
- Consumes: `ARTIFACT_LANGS` from Task 1's `extractArtifacts.ts`.
- Produces: `AssistantTurn` now renders real markdown; artifact-language fences render as an inline chip instead of a code block (no data flows out of this component from that chip — Task 5 derives the actual pane content independently from the raw message content, not from anything this component parses).

- [ ] **Step 1: Install dependencies**

```bash
npm install react-markdown remark-gfm rehype-highlight highlight.js
```

- [ ] **Step 2: Add markdown vertical rhythm to `theme.css`**

Tailwind's preflight strips default margins from every element, so raw `react-markdown` output (paragraphs, lists, headings) renders with no spacing at all without this. Append at the end of `src/renderer/src/theme.css`, after the existing `@media (prefers-reduced-motion: reduce)` block:

```css
/* Minimal prose rhythm for markdown-rendered assistant turns. No typography
   plugin — Tailwind preflight already stripped default margins, this restores
   just enough spacing to read as intentional. */
.axon-prose p {
  margin: 0 0 0.75em;
}

.axon-prose p:last-child {
  margin-bottom: 0;
}

.axon-prose ul,
.axon-prose ol {
  margin: 0 0 0.75em;
  padding-left: 1.4em;
}

.axon-prose li {
  margin: 0.15em 0;
}

.axon-prose li > p {
  margin: 0;
}

.axon-prose h1,
.axon-prose h2,
.axon-prose h3,
.axon-prose h4 {
  margin: 1em 0 0.5em;
  font-family: var(--font-display);
  font-weight: 500;
  line-height: 1.3;
}

.axon-prose h1:first-child,
.axon-prose h2:first-child,
.axon-prose h3:first-child,
.axon-prose h4:first-child {
  margin-top: 0;
}

.axon-prose pre {
  margin: 0 0 0.75em;
  overflow-x: auto;
  border-radius: 8px;
  border: 1px solid var(--line);
  padding: 0.75em 1em;
  background: var(--panel);
}

.axon-prose code {
  font-size: 0.9em;
}

.axon-prose :not(pre) > code {
  background: var(--panel);
  border-radius: 4px;
  padding: 0.1em 0.35em;
}

.axon-prose blockquote {
  margin: 0 0 0.75em;
  padding-left: 0.9em;
  border-left: 2px solid var(--line);
  color: var(--muted);
}

.axon-prose table {
  border-collapse: collapse;
  margin: 0 0 0.75em;
}

.axon-prose th,
.axon-prose td {
  border: 1px solid var(--line);
  padding: 0.35em 0.6em;
}
```

- [ ] **Step 3: Rewrite `AssistantTurn` in `MessageList.tsx`**

```tsx
// src/renderer/src/components/MessageList.tsx — full new file content
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import 'highlight.js/styles/github-dark.css'
import type { Message } from '../lib/api'
import { ARTIFACT_LANGS } from '../lib/extractArtifacts'

interface Props {
  messages: Message[]
  /** id of the assistant message currently receiving deltas, if any */
  streamingId: number | null
}

const STICK_THRESHOLD_PX = 48

/**
 * The transcript. Owns its scroll container so it can implement stick-to-bottom:
 * follow new text only while the reader is already at the bottom, so scrolling up
 * to re-read mid-stream is never yanked back.
 */
export function MessageList({ messages, streamingId }: Props): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)
  const [atBottom, setAtBottom] = useState(true)

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior })
  }, [])

  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const stuck = distance <= STICK_THRESHOLD_PX
    stickRef.current = stuck
    setAtBottom(stuck)
  }, [])

  // Runs on every delta (content changes identity of `messages`).
  useLayoutEffect(() => {
    if (stickRef.current) scrollToBottom()
  }, [messages, scrollToBottom])

  // A newly opened chat always starts pinned to the latest turn. This syncs
  // React to a DOM measurement that only the effect can make (the container has
  // just been re-populated), so the setState is deliberate: without it a reader
  // who had scrolled up in the previous chat keeps a stale "jump to latest".
  const firstId = messages[0]?.id
  useEffect(() => {
    stickRef.current = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
    setAtBottom(true)
    scrollToBottom()
  }, [firstId, scrollToBottom])

  return (
    <div className="relative min-h-0 flex-1">
      {/* px-8 sits on the scroll container so the column width matches the composer exactly */}
      <div ref={scrollRef} onScroll={onScroll} className="h-full overflow-y-auto px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 pb-10 pt-8">
          {messages.map((m) =>
            m.role === 'user' ? (
              <UserTurn key={m.id} content={m.content} />
            ) : (
              <AssistantTurn key={m.id} content={m.content} streaming={m.id === streamingId} />
            )
          )}
        </div>
      </div>

      {!atBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel px-3 py-1 font-display text-xs text-muted shadow-lg shadow-black/30 transition-colors hover:text-primary"
        >
          Jump to latest ↓
        </button>
      )}
    </div>
  )
}

function UserTurn({ content }: { content: string }): React.JSX.Element {
  return (
    <div className="flex justify-end">
      <p className="selectable max-w-[85%] whitespace-pre-wrap break-words rounded-lg rounded-br-sm bg-panel px-3.5 py-2.5 text-base text-primary">
        {content}
      </p>
    </div>
  )
}

/**
 * A fenced block tagged html/svg/mermaid renders as a small pointer to the
 * artifacts pane instead of a code block. This component does not extract or
 * pass along the block's content — ChatView/HistoryScreen derive the pane's
 * actual artifact list independently, straight from raw message content via
 * `deriveArtifacts` (see extractArtifacts.ts), so there is exactly one place
 * that logic lives.
 */
const markdownComponents: Components = {
  code({ className, children, ...rest }) {
    const lang = /language-(\w+)/.exec(className ?? '')?.[1]?.toLowerCase()
    if (lang && ARTIFACT_LANGS.has(lang)) {
      return (
        <span className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted">
          → shown in Artifacts pane
        </span>
      )
    }
    return (
      <code className={className} {...rest}>
        {children}
      </code>
    )
  }
}

/**
 * Signature element: every assistant turn hangs off a hairline conductor — the
 * axon. While the turn streams, a signal travels down it and the node pulses.
 */
function AssistantTurn({
  content,
  streaming
}: {
  content: string
  streaming: boolean
}): React.JSX.Element {
  return (
    // The rail hangs in the gutter so the prose aligns with the composer edge.
    <div className="relative -ml-5 pl-5">
      <div
        className="absolute bottom-1 left-0 top-1.5 w-px overflow-hidden bg-line"
        aria-hidden="true"
      >
        {streaming && (
          <div className="axon-rail-signal h-8 w-px bg-gradient-to-b from-transparent via-accent to-transparent" />
        )}
      </div>
      <span
        className={`absolute left-[-2.5px] top-2 h-1.5 w-1.5 rounded-full ${
          streaming ? 'axon-node-pulse bg-accent' : 'bg-line'
        }`}
        aria-hidden="true"
      />

      <div className="selectable axon-prose text-base text-primary">
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={markdownComponents}>
          {content}
        </ReactMarkdown>
        {streaming && (
          <span
            className="axon-caret ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] bg-accent"
            aria-hidden="true"
          />
        )}
      </div>
      {streaming && content.length === 0 && (
        <span className="sr-only" role="status">
          Responding
        </span>
      )}
    </div>
  )
}
```

(If `npm run typecheck:web` flags the `code` component's prop types: this targets `react-markdown`'s `Components['code']` shape as of v9 — `{ className, children, ...rest }` on a plain `<code>` element, no `inline` boolean. That prop was removed from react-markdown's types in v9; the reliable signal for "is this a fenced block, not inline code" is the presence of a `language-*` class on `className`, which is what this code already checks — do not try to reintroduce an `inline` prop.)

- [ ] **Step 4: Verify** — `npm run typecheck` clean. `npm run lint` — 0 errors in touched files. `npm test` still green (no `tests/**/*.test.ts` file touched by this task).
- [ ] **Step 5: Manual sanity check** — `npm run dev`, open any chat-only section, send a message asking for **bold text**, a bullet list, and a ```python fenced code block. Confirm bold/list render as real markdown (not raw `**`/`-` characters) and the python block shows as a highlighted code block. Full artifact-fence behavior (the chip, the pane) isn't wired until Task 5 — a `html`/`svg`/`mermaid` fence at this point should show the chip text with nothing to click yet; that's expected, not a bug to chase down in this task.
- [ ] **Step 6: Checkpoint** — ask user before commit.

---

### Task 4: `ArtifactFrame` (sandboxed html/svg) + `MermaidDiagram`

**Files:**
- Create: `src/renderer/src/components/artifacts/ArtifactFrame.tsx`, `src/renderer/src/components/artifacts/MermaidDiagram.tsx`
- Modify: `package.json`

**Interfaces:**
- Consumes: nothing from earlier tasks (these are standalone rendering primitives).
- Produces (used by Task 5's `ArtifactsPane`):

```ts
// ArtifactFrame.tsx
interface Props { kind: 'html' | 'svg'; content: string }
export function ArtifactFrame(props: Props): React.JSX.Element

// MermaidDiagram.tsx
interface Props { content: string }
export function MermaidDiagram(props: Props): React.JSX.Element
```

No automated test for this task (DOM-dependent rendering — mermaid's `render()` needs a real `document`, which this project's Vitest setup doesn't provide; iframe sandboxing is not meaningfully unit-testable either). Verified manually in the final task, including the network-blocking behavior specifically (Global Constraints above).

- [ ] **Step 1: Install mermaid**

```bash
npm install mermaid
```

- [ ] **Step 2: Create `ArtifactFrame.tsx`**

```tsx
// src/renderer/src/components/artifacts/ArtifactFrame.tsx
interface Props {
  kind: 'html' | 'svg'
  content: string
}

// No allow-same-origin: this frame can never read window.axon, the app's
// storage, or its parent document, no matter what script the artifact runs.
// default-src 'none' + no http(s) in any -src blocks every network fetch the
// artifact's own markup/script might attempt (design spec §3 — deliberate:
// an artifact that assumes a CDN renders broken, not silently phones home).
const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:"

function wrapHtml(body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>html,body{margin:0;height:100%;}</style></head><body>${body}</body></html>`
}

/** Renders html/svg artifacts in an isolated sandboxed frame — see CSP above. */
export function ArtifactFrame({ kind, content }: Props): React.JSX.Element {
  const doc =
    kind === 'html'
      ? wrapHtml(content)
      : wrapHtml(
          `<div style="display:flex;align-items:center;justify-content:center;height:100%;">${content}</div>`
        )

  return (
    <iframe
      title="Artifact preview"
      srcDoc={doc}
      sandbox="allow-scripts"
      className="h-full w-full border-0 bg-white"
    />
  )
}
```

- [ ] **Step 3: Create `MermaidDiagram.tsx`**

```tsx
// src/renderer/src/components/artifacts/MermaidDiagram.tsx
import { useEffect, useState } from 'react'
import mermaid from 'mermaid'

// securityLevel: 'strict' guards against script/tag injection via node labels
// — mermaid's parser treats the diagram text as a declarative graph
// description either way, never executable code, so no iframe sandbox is
// needed here unlike ArtifactFrame (design spec §3).
mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'dark' })

let renderCount = 0

interface Props {
  content: string
}

/** Renders mermaid diagram text directly to SVG. A parse/render error shows a fallback with the raw source — never a blank pane. */
export function MermaidDiagram({ content }: Props): React.JSX.Element {
  const [svg, setSvg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setSvg(null)
    setError(null)
    const id = `axon-mermaid-${++renderCount}`
    mermaid
      .render(id, content)
      .then((result) => {
        if (alive) setSvg(result.svg)
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : 'Could not render diagram.')
      })
    return () => {
      alive = false
    }
  }, [content])

  if (error) {
    return (
      <div className="p-4 text-sm text-muted">
        <p className="mb-2 text-danger">Couldn&apos;t render diagram.</p>
        <pre className="whitespace-pre-wrap break-words rounded-md border border-line bg-panel p-3 text-xs">
          {content}
        </pre>
      </div>
    )
  }

  if (!svg) {
    return <div className="grid h-full place-items-center text-sm text-muted">Rendering…</div>
  }

  return (
    // svg is mermaid's own trusted render output (securityLevel: 'strict'),
    // not raw model/user-controlled markup — safe to inject directly.
    <div className="flex h-full items-center justify-center p-4" dangerouslySetInnerHTML={{ __html: svg }} />
  )
}
```

- [ ] **Step 4: Verify** — `npm run typecheck` clean. `npm run lint` — 0 errors in touched files. `npm test` still green.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 5: `ArtifactsPane` + `ChatView` integration

**Files:**
- Create: `src/renderer/src/components/artifacts/ArtifactsPane.tsx`
- Modify: `src/renderer/src/components/ChatView.tsx`

**Interfaces:**
- Consumes: `deriveArtifacts`, `extractArtifacts`, `ExtractedArtifact` (Task 1); `ArtifactFrame`, `MermaidDiagram` (Task 4); `api.artifactRecord` (Task 2).
- Produces: `ArtifactsPane` props:

```ts
interface ArtifactsPaneProps {
  artifacts: ExtractedArtifact[]
  onCollapse: () => void
}
```

No automated test for this task (renderer components). Verified manually in the final task.

- [ ] **Step 1: Create `ArtifactsPane.tsx`**

```tsx
// src/renderer/src/components/artifacts/ArtifactsPane.tsx
import { useState } from 'react'
import type { ExtractedArtifact } from '../../lib/extractArtifacts'
import { ArtifactFrame } from './ArtifactFrame'
import { MermaidDiagram } from './MermaidDiagram'

interface Props {
  artifacts: ExtractedArtifact[]
  onCollapse: () => void
}

/**
 * Second panel in chat view: a tab strip over every artifact extracted so far
 * in this chat, plus the active one's live rendering. The caller must mount
 * this with `key={chatId}` (see ChatView/HistoryScreen) — its own selection
 * state is per-chat, and titles are only unique within one chat (Task 1), so
 * without a remount-on-chat-switch a stale selectedTitle from a previous chat
 * could coincidentally match an unrelated artifact in the newly opened one.
 */
export function ArtifactsPane({ artifacts, onCollapse }: Props): React.JSX.Element {
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null)
  // Falls back to the newest artifact whenever selectedTitle is unset or no
  // longer matches anything — e.g. right after this chat's first artifact
  // appears mid-stream, with nothing manually picked yet.
  const active = artifacts.find((a) => a.title === selectedTitle) ?? artifacts[artifacts.length - 1] ?? null

  return (
    <aside className="flex h-screen w-[480px] shrink-0 flex-col border-l border-line bg-panel">
      <div className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-line px-3">
        {artifacts.map((a) => (
          <button
            key={a.title}
            type="button"
            onClick={() => setSelectedTitle(a.title)}
            aria-current={a.title === active?.title ? 'true' : undefined}
            className={`shrink-0 rounded-md px-2.5 py-1.5 font-display text-sm transition-colors ${
              a.title === active?.title
                ? 'bg-surface text-primary'
                : 'text-muted hover:bg-surface/50 hover:text-primary'
            }`}
          >
            {a.title}
          </button>
        ))}
        <button
          type="button"
          onClick={onCollapse}
          aria-label="Collapse artifacts pane"
          className="ml-auto shrink-0 text-sm text-muted hover:text-primary"
        >
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {active === null ? (
          <div className="grid h-full place-items-center text-sm text-muted">No artifact selected.</div>
        ) : active.kind === 'mermaid' ? (
          <MermaidDiagram content={active.content} />
        ) : (
          <ArtifactFrame kind={active.kind} content={active.content} />
        )}
      </div>
    </aside>
  )
}
```

- [ ] **Step 2: Wire artifact derivation, persistence, and the split layout into `ChatView.tsx`**

```tsx
// src/renderer/src/components/ChatView.tsx — diff: imports
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, modelLabel, type Chat, type Message, type Section } from '../lib/api'
import { AddContextModal } from './AddContextModal'
+import { ArtifactsPane } from './artifacts/ArtifactsPane'
import { Composer } from './Composer'
+import { deriveArtifacts, extractArtifacts } from '../lib/extractArtifacts'
import { MessageList } from './MessageList'
import { ModelPicker } from './ModelPicker'
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: new state, right after busyHint
  const [busyHint, setBusyHint] = useState(false)
+  /** chatId -> true once the user has explicitly collapsed the pane for that chat */
+  const [paneCollapsed, setPaneCollapsed] = useState<Record<number, boolean>>({})
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: derived values, right after `const messages = ...` / `const loading = ...`
  const messages = transcript.chatId === chatId ? transcript.messages : []
  const loading = chatId !== null && transcript.chatId !== chatId
+  const artifacts = deriveArtifacts(messages)
+  const paneVisible = artifacts.length > 0 && !(chatId !== null && paneCollapsed[chatId])
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: onDone handler, persist newly-settled artifacts
    const offDone = api.onDone(({ chatId: cid, messageId, content }) => {
      setStreaming((s) => {
        if (!(cid in s)) return s
        const next = { ...s }
        delete next[cid]
        return next
      })
      const placeholder = placeholderRef.current[cid] ?? null
-      updateMessages(cid, (prev) => settleMessage(prev, cid, messageId, content, placeholder))
+      updateMessages(cid, (prev) => {
+        // Every OTHER message in this chat, regardless of whether the
+        // settling one is currently keyed by its placeholder id or its real
+        // one — gives the correct "how many artifacts precede this message"
+        // count for numbering this message's own artifacts.
+        const others = prev.filter((m) => m.id !== messageId && m.id !== placeholder)
+        const found = extractArtifacts(content, deriveArtifacts(others).length)
+        if (found.length > 0) {
+          void api.artifactRecord(cid, messageId, found).catch((e: unknown) => {
+            // Best-effort (design spec §8): the in-memory pane already shows
+            // this artifact via the `artifacts` derived value above — losing
+            // the durable row just means Phase 5's future export won't see
+            // it, never fatal to the chat turn itself.
+            console.error('artifact:record failed', e)
+          })
+        }
+        return settleMessage(prev, cid, messageId, content, placeholder)
+      })
      delete placeholderRef.current[cid]
      void refreshChats()
    })
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: collapse handler, near the other callbacks (e.g. right after dismissError)
  const dismissError = useCallback(() => {
    if (chatId === null) return
    setErrors((e) => {
      const next = { ...e }
      delete next[chatId]
      return next
    })
  }, [chatId])

+  const onCollapsePane = useCallback(() => {
+    if (chatId === null) return
+    setPaneCollapsed((c) => ({ ...c, [chatId]: true }))
+  }, [chatId])
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: render, wrap `main` and add the pane as a sibling
  return (
-    <main className="flex h-screen min-w-0 flex-1 flex-col bg-surface">
+    <div className="flex h-screen min-w-0 flex-1">
+    <main className="flex h-screen min-w-0 flex-1 flex-col bg-surface">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-8">
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: closing tags, end of the returned JSX
      {addContextOpen && (
        <AddContextModal
          sections={allSections}
          onClose={() => setAddContextOpen(false)}
          onInsert={(block) => setDraft(draft + block)}
        />
      )}
    </main>
+    {paneVisible && <ArtifactsPane key={chatId} artifacts={artifacts} onCollapse={onCollapsePane} />}
+    </div>
  )
}
```

(Everything between the `header` and the `addContextOpen` block — the loading/unstarted/`MessageList` conditional, the `Composer` — is unchanged; only the outer wrapping element and the two new lines around it move.)

- [ ] **Step 3: Verify** — `npm run typecheck:web` fully clean. `npm run lint` — 0 errors in touched files. `npm test` still green (no main-process files touched by this task).
- [ ] **Step 4: Checkpoint** — ask user before commit.

---

### Task 6: `HistoryScreen` reuses `ArtifactsPane`

**Files:**
- Modify: `src/renderer/src/components/HistoryScreen.tsx`

**Interfaces:**
- Consumes: `deriveArtifacts` (Task 1), `ArtifactsPane` (Task 5).

No automated test for this task (renderer component). Verified manually in the final task.

- [ ] **Step 1: Wire it in**

```tsx
// src/renderer/src/components/HistoryScreen.tsx — diff: imports
import { useEffect, useState } from 'react'
import { api, relativeTime, type Chat, type Message, type Section } from '../lib/api'
import { groupChatsBySection, filterChatsByTitle } from '../lib/chatGrouping'
+import { deriveArtifacts } from '../lib/extractArtifacts'
import { useAllChats } from '../lib/useAllChats'
+import { ArtifactsPane } from './artifacts/ArtifactsPane'
import { MessageList } from './MessageList'
```

```tsx
// src/renderer/src/components/HistoryScreen.tsx — diff: new state, right after transcriptError
  const [transcriptError, setTranscriptError] = useState<string | null>(null)
+  const [paneCollapsed, setPaneCollapsed] = useState(false)
```

```tsx
// src/renderer/src/components/HistoryScreen.tsx — diff: reset the collapse flag whenever the selected chat changes
  useEffect(() => {
    if (selectedChatId === null) return
+    setPaneCollapsed(false)
    let alive = true
```

```tsx
// src/renderer/src/components/HistoryScreen.tsx — diff: derived values, right after `const selectedChat = ...`
  const groups = groupChatsBySection(filterChatsByTitle(chats, query), sections)
  const selectedChat = chats.find((c) => c.id === selectedChatId) ?? null
+  const artifacts = deriveArtifacts(transcript)
+  const paneVisible = artifacts.length > 0 && !paneCollapsed
```

```tsx
// src/renderer/src/components/HistoryScreen.tsx — diff: render, wrap the right-hand pane column and add ArtifactsPane
      <div className="flex min-w-0 flex-1 flex-col">
        {selectedChat ? (
          <>
            <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-8">
              <h2 className="truncate font-display text-base font-medium tracking-tight text-primary">
                {selectedChat.title}
              </h2>
              <button
                type="button"
                onClick={() => onContinueChat(selectedChat)}
                className="shrink-0 rounded-md border border-line px-3 py-1.5 font-display text-sm text-primary hover:bg-panel"
              >
                Continue this chat
              </button>
            </header>
            {transcriptLoading ? (
              <div className="grid flex-1 place-items-center text-sm text-muted">Loading…</div>
            ) : transcriptError ? (
              <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
                Could not load this chat. {transcriptError}
              </div>
            ) : transcript.length === 0 ? (
              <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
                No messages in this chat yet.
              </div>
            ) : (
              <MessageList messages={transcript} streamingId={null} />
            )}
          </>
        ) : (
          <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
            Select a chat to preview it.
          </div>
        )}
      </div>
+      {paneVisible && (
+        <ArtifactsPane key={selectedChatId} artifacts={artifacts} onCollapse={() => setPaneCollapsed(true)} />
+      )}
    </div>
  )
}
```

(The outer `<div className="flex h-screen flex-1 ...">` that already wraps the whole screen — visible at the top of the current file — already lays its children out as a flex row, so `ArtifactsPane` slots in as a third column exactly like it does as `ChatView`'s second column. No new wrapper needed here, unlike Task 5.)

- [ ] **Step 2: Verify** — `npm run typecheck:web` fully clean. `npm run lint` — 0 errors in touched files. `npm test` still green.
- [ ] **Step 3: Checkpoint** — ask user before commit.

---

### Task 7: Manual verification + build gate

**Files:** none new.

- [ ] **Step 1: Full test suite** — `npm test` → all green (59 pre-existing + the new `extractArtifacts`/`deriveArtifacts` tests from Task 1 + the new store/IPC tests from Task 2).
- [ ] **Step 2: Build gate** — `npm run build` → zero errors, zero warnings. Fix and re-run until clean.
- [ ] **Step 3: Manual walkthrough** — `npm run dev`:
  - In any section, send a message and ask the model to reply with **bold text**, a bullet list, and a fenced ` ```python ` block — confirm real markdown rendering (Task 3).
  - Ask for a self-contained HTML page in a ` ```html ` fence (e.g. "give me a single HTML file with a red box and a button that shows an alert on click"). Confirm: the artifacts pane opens automatically before the message finishes streaming, the tab strip shows "HTML 1", the button and click behavior actually work inside the frame.
  - In the same chat, ask for a mermaid flowchart in a ` ```mermaid ` fence. Confirm a second tab "Diagram 2" appears (numbering continues from the first artifact, not restarting), and the diagram renders as an actual graph, not raw text.
  - Ask for an artifact whose HTML references an external resource (e.g. `<img src="https://example.com/some.png">` or a `<script src="https://cdn.example.com/lib.js">`) — confirm it renders broken (the image/script fails to load) rather than succeeding, proving the sandboxed frame's network block is real, not just documented.
  - Ask for an intentionally malformed mermaid block (e.g. `not valid mermaid syntax at all`) inside a ` ```mermaid ` fence — confirm the pane shows the "Couldn't render diagram" fallback with the raw source visible, not a blank pane or a crashed chat view.
  - Click the pane's "✕" — confirm it collapses back to full-width chat, and stays collapsed even if you send another message that produces a new artifact in the same chat.
  - Open History, select the chat with artifacts — confirm the same pane appears with the same tabs, read-only (no send affordance), and collapses/expands independently of the live chat view's own collapse state.
  - Confirm no regressions in Phase 1-3 flows: create a section, send a plain-text message, delete a chat, "+ Add context" still inserts a formatted block into the draft.
- [ ] **Step 4: Checkpoint** — ask user; if approved, this is the Phase 4 milestone commit.
