# Axon Phase 6 — Brain Graph Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Brain" screen — an interactive force-directed graph of the Obsidian vault (chat notes, topics, visuals), with search-to-highlight and topic-cluster filtering, reached from a new sidebar link.

**Architecture:** `src/main/vaultGraph.ts` owns vault parsing (Electron-free, hand-rolled frontmatter/wikilink extraction, mirrors `vault.ts`) and pure node/edge graph building. `store.ts` gains a SQLite FTS5 virtual table, rebuilt on every parse. `ipc.ts` gains three read-only channels (`brain:graph`, `brain:search`, `brain:readNote`) that orchestrate parsing, FTS rebuild, and search. The renderer gets a new full-screen `BrainGraphScreen` (same mode-swap pattern `HistoryScreen` already uses) rendering the graph via the new `react-force-graph-2d` dependency, with a search/topic side panel and an in-app note-preview slide-over.

**Tech Stack:** Same as Phases 1-5 (React 18, Tailwind CSS, TypeScript, better-sqlite3, `@anthropic-ai/claude-agent-sdk`, `react-markdown`/`remark-gfm`/`rehype-highlight`). One new dependency: `react-force-graph-2d` (canvas-based force-directed graph rendering — no existing code in this project does anything like it, so a real library is used rather than hand-rolling physics).

## Global Constraints

- Project root: `~/cursor/axon`. Phase 6 of the existing app — no new scaffold.
- **No git commits without the user's explicit approval** (standing user rule). At every commit checkpoint: stop, ask the user, commit only on "yes".
- **Commit messages for this project: title line + one-sentence summary + bullet list of what shipped. No closing "Built via subagent-driven-development... Verified..." paragraph.**
- Design spec for this phase: `docs/superpowers/specs/2026-08-04-axon-phase6-braingraph-design.md`. Parent product spec: `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§4 screen 6, §7, §11 phase 6).
- **Out of scope, do not build:** manual-Obsidian-edit support (no file watcher, no tolerant parsing beyond "never crash" — see design spec §1-2), a "jump back into this chat" link from a graph node to live chat state (History already owns that), anything PDF/paper-summarizer-related (the `pdf` node type exists in the taxonomy but has zero real data until a future phase writes into `PDFs/`).
- **Main-process modules stay Electron-free and dependency-injected** (`vaultGraph.ts` takes a plain path, never imports `electron`), matching `store.ts`/`vault.ts`/`vaultSync.ts`'s existing pattern — this is what lets it run under Vitest without Electron.
- **The four-layer tool-policy lockdown in `agent.ts`/`toolPolicy.ts` is untouched by this phase.** This phase adds no LLM calls at all — it is pure filesystem parsing and SQLite full-text search.
- **The vault is parsed fresh from disk every time the Brain screen opens** (design spec §2) — no background watcher, no cache surviving a screen close/reopen.
- Renderer-only pure-function test policy (same as Phases 3-5): the graph screen, search-highlight interaction, and topic-click filtering are UI wiring, verified manually (design spec §10) — no new renderer test file this phase. Main-process modules (`vaultGraph.ts`, `store.ts`, `ipc.ts`) all get real Vitest coverage against real temp files/a real temp SQLite db (no mocked filesystem, matching `vault.test.ts`'s established pattern).
- Design quality bar (parent spec §12, unchanged): no Inter, no template-card look, every new UI state (loading/empty/error/populated) reads clearly. Reuse existing Tailwind tokens in `theme.css` for all DOM-rendered chrome. **Disclosed, deliberate exception:** the graph's per-node-type colors are plain hex constants defined directly in `BrainGraphScreen.tsx`, not new `theme.css` tokens — they are consumed only by the HTML5 Canvas 2D drawing API (`ctx.fillStyle`), which cannot resolve CSS custom properties, so a `theme.css` token would be dead weight. `--accent` itself is reused only for the highlight ring on a matched/selected node, consistent with CLAUDE.md hard rule #4's listed uses ("active chat node") — no node type is permanently colored with it.
- New dependency: `react-force-graph-2d` (MIT). Its exact published TypeScript type export names vary across versions; where this plan's code casts a callback parameter as `object` and narrows it manually instead of importing a named type from the library, that is deliberate — match the *behavior* described (props consumed, callback shapes) and adapt only the import/type names if the installed version's `.d.ts` differs.

## File Structure

```
axon/
├── package.json                                 MODIFY: react-force-graph-2d dependency
├── src/main/
│   ├── vaultGraph.ts                            CREATE: parseVaultNotes, buildGraph,
│   │                                             ParsedNote/NodeType/GraphNode/GraphEdge/Graph
│   ├── store.ts                                 MODIFY: vault_fts FTS5 table, rebuildVaultFts,
│   │                                             searchVaultFts
│   └── ipc.ts                                   MODIFY: brain:graph, brain:search,
│                                                 brain:readNote handlers
├── src/preload/index.ts                         MODIFY: brainGraph, brainSearch, brainReadNote
├── src/renderer/src/
│   ├── lib/api.ts                               MODIFY: NodeType/GraphNode/GraphEdge/SearchHit
│   ├── components/
│   │   ├── ChatSidebar.tsx                      MODIFY: "Brain" link next to History
│   │   └── brain/
│   │       ├── BrainGraphScreen.tsx             CREATE: full-screen graph + search + topics
│   │       └── NotePreview.tsx                  CREATE: in-app raw-markdown note preview
│   └── App.tsx                                  MODIFY: brainOpen mode-swap state
└── tests/
    ├── vaultGraph.test.ts                       CREATE
    ├── store.test.ts                            MODIFY: add vault_fts tests
    └── ipc.test.ts                               MODIFY: add brain:* tests
```

---

### Task 1: `src/main/vaultGraph.ts` — vault parsing + graph building

**Files:**
- Create: `src/main/vaultGraph.ts`
- Test: `tests/vaultGraph.test.ts`

**Interfaces:**
- Consumes: nothing from other tasks (reads plain markdown files off disk).
- Produces (used by Tasks 2, 3):

```ts
export interface ParsedNote {
  path: string          // vault-relative, e.g. "Notes/deep-research/note-a.md"
  sectionName: string
  title: string
  body: string           // full note body after frontmatter, raw markdown
  topics: string[]        // deduped [[wikilink]] targets found in the body
  visuals: string[]        // deduped ![[Visuals/...]] embed filenames found in the body
}
export async function parseVaultNotes(
  vaultPath: string
): Promise<{ notes: ParsedNote[]; skipped: number }>

export type NodeType = 'chat-note' | 'topic' | 'visual' | 'pdf'
export interface GraphNode {
  id: string
  type: NodeType
  label: string
  sectionName?: string
}
export interface GraphEdge {
  source: string
  target: string
}
export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}
export function buildGraph(notes: ParsedNote[]): Graph
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/vaultGraph.test.ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseVaultNotes, buildGraph, type ParsedNote } from '../src/main/vaultGraph'

function freshVaultPath(): string {
  return join(mkdtempSync(join(tmpdir(), 'axon-vaultgraph-')), 'AssistantVault')
}

function writeNote(vaultPath: string, relPath: string, content: string): void {
  const abs = join(vaultPath, relPath)
  mkdirSync(join(abs, '..'), { recursive: true })
  writeFileSync(abs, content)
}

const NOTE_A =
  '---\n' +
  'section: Deep Research\n' +
  'date: 2026-08-04\n' +
  'model: claude-sonnet-5\n' +
  'tags: [Transformers, Attention]\n' +
  '---\n\n' +
  '# Note A\n\n' +
  '**You:** hi\n\n' +
  '**Axon:** discussing [[Transformers]] and [[Attention]]. See ![[Visuals/note-a-html-1.html]]\n\n' +
  '## Topics\n\n' +
  '[[Transformers]] [[Attention]]\n'

describe('parseVaultNotes', () => {
  it('extracts title, section, deduped topics, and deduped visual embeds from a real note', async () => {
    const vaultPath = freshVaultPath()
    writeNote(vaultPath, 'Notes/deep-research/note-a.md', NOTE_A)
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(skipped).toBe(0)
    expect(notes).toEqual([
      {
        path: 'Notes/deep-research/note-a.md',
        sectionName: 'Deep Research',
        title: 'Note A',
        body: notes[0].body, // assembled below — assert its shape via topics/visuals instead
        topics: ['Transformers', 'Attention'],
        visuals: ['note-a-html-1.html']
      }
    ])
    expect(notes[0].body).toContain('discussing [[Transformers]]')
  })

  it('scans Notes/ recursively across section subdirectories', async () => {
    const vaultPath = freshVaultPath()
    writeNote(vaultPath, 'Notes/deep-research/a.md', NOTE_A)
    writeNote(
      vaultPath,
      'Notes/uncategorized/b.md',
      '---\nsection: Uncategorized\ndate: 2026-08-04\nmodel: claude-haiku-4-5-20251001\n---\n\n# Note B\n\nplain text, no topics\n'
    )
    const { notes } = await parseVaultNotes(vaultPath)
    expect(notes.map((n) => n.path).sort()).toEqual([
      'Notes/deep-research/a.md',
      'Notes/uncategorized/b.md'
    ])
    expect(notes.find((n) => n.path === 'Notes/uncategorized/b.md')?.topics).toEqual([])
  })

  it('skips a file with no frontmatter delimiters instead of throwing', async () => {
    const vaultPath = freshVaultPath()
    writeNote(vaultPath, 'Notes/a/broken.md', 'Not a real note, just some text.')
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(notes).toEqual([])
    expect(skipped).toBe(1)
  })

  it('skips a file with frontmatter but no title heading instead of throwing', async () => {
    const vaultPath = freshVaultPath()
    writeNote(vaultPath, 'Notes/a/no-title.md', '---\nsection: A\n---\n\nJust some body text.\n')
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(notes).toEqual([])
    expect(skipped).toBe(1)
  })

  it('returns zero notes, not an error, when the Notes directory does not exist yet', async () => {
    const vaultPath = freshVaultPath() // never created on disk at all
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(notes).toEqual([])
    expect(skipped).toBe(0)
  })
})

describe('buildGraph', () => {
  const noteA: ParsedNote = {
    path: 'Notes/a/note-a.md',
    sectionName: 'A',
    title: 'Note A',
    body: '',
    topics: ['Transformers'],
    visuals: ['note-a-html-1.html']
  }
  const noteB: ParsedNote = {
    path: 'Notes/a/note-b.md',
    sectionName: 'A',
    title: 'Note B',
    body: '',
    topics: ['Transformers', 'Attention'],
    visuals: []
  }

  it('creates one node per note, one deduped node per distinct topic/visual, and edges from notes to them', () => {
    const graph = buildGraph([noteA, noteB])
    const ids = graph.nodes.map((n) => n.id).sort()
    expect(ids).toEqual([
      'note:Notes/a/note-a.md',
      'note:Notes/a/note-b.md',
      'topic:Attention',
      'topic:Transformers',
      'visual:note-a-html-1.html'
    ])
    expect(graph.nodes.find((n) => n.id === 'topic:Transformers')?.type).toBe('topic')
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        { source: 'note:Notes/a/note-a.md', target: 'topic:Transformers' },
        { source: 'note:Notes/a/note-a.md', target: 'visual:note-a-html-1.html' },
        { source: 'note:Notes/a/note-b.md', target: 'topic:Transformers' },
        { source: 'note:Notes/a/note-b.md', target: 'topic:Attention' }
      ])
    )
    // Transformers is shared: exactly one topic node, two edges into it.
    expect(graph.edges.filter((e) => e.target === 'topic:Transformers')).toHaveLength(2)
  })

  it('returns an empty graph for an empty note list', () => {
    expect(buildGraph([])).toEqual({ nodes: [], edges: [] })
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `vaultGraph` module not found.

- [ ] **Step 3: Implement**

```ts
// src/main/vaultGraph.ts
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

export interface ParsedNote {
  path: string
  sectionName: string
  title: string
  body: string
  topics: string[]
  visuals: string[]
}

interface FileRef {
  absPath: string
  relPath: string
}

/** Recursively lists every .md file under `dir`, `relPath` given relative to `vaultPath`. Missing directories yield an empty list, not an error — a vault deleted since app startup is tolerated the same way `vault.ts` already tolerates it (parent spec §9). */
async function listMarkdownFilesRecursive(dir: string, vaultPath: string): Promise<FileRef[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const results: FileRef[] = []
  for (const entry of entries) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...(await listMarkdownFilesRecursive(abs, vaultPath)))
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push({ absPath: abs, relPath: relative(vaultPath, abs) })
    }
  }
  return results
}

/**
 * Splits `---\n...\n---\n` frontmatter from the body, mirroring the exact
 * format vaultSync.ts's formatVaultNote writes. Returns null (caller skips
 * the file) if the file doesn't start with a frontmatter block at all —
 * this project never writes a note without one, but "never crash on a bad
 * file" is cheap general robustness (design spec §2), not manual-edit
 * support.
 */
function splitFrontmatter(raw: string): { frontmatter: Record<string, string>; body: string } | null {
  if (!raw.startsWith('---\n')) return null
  const end = raw.indexOf('\n---\n', 4)
  if (end === -1) return null
  const fmBlock = raw.slice(4, end)
  const body = raw.slice(end + 5)
  const frontmatter: Record<string, string> = {}
  for (const line of fmBlock.split('\n')) {
    const idx = line.indexOf(':')
    if (idx === -1) continue
    frontmatter[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  }
  return { frontmatter, body }
}

// Negative lookbehind excludes `![[Visuals/...]]` embeds (they also contain
// `[[`) from being double-counted as topic wikilinks. `[^\]|#]+` stops at a
// `|` alias or `#` heading-link, matching only the link target itself.
const WIKILINK_RE = /(?<!!)\[\[([^\]|#]+)/g
const EMBED_RE = /!\[\[Visuals\/([^\]]+)\]\]/g

function extractWikilinks(body: string): string[] {
  const seen = new Set<string>()
  WIKILINK_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = WIKILINK_RE.exec(body))) seen.add(m[1].trim())
  return [...seen]
}

function extractVisualEmbeds(body: string): string[] {
  const seen = new Set<string>()
  EMBED_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = EMBED_RE.exec(body))) seen.add(m[1].trim())
  return [...seen]
}

/**
 * Parses every note under `<vaultPath>/Notes/**` into a `ParsedNote`. Runs
 * fresh on every call — no caching, no watcher (design spec §2). A file
 * that fails to parse for any reason (missing frontmatter, missing title
 * heading, an unexpected read error) is skipped and counted, never fatal to
 * the rest of the scan (design spec §9).
 */
export async function parseVaultNotes(
  vaultPath: string
): Promise<{ notes: ParsedNote[]; skipped: number }> {
  const files = await listMarkdownFilesRecursive(join(vaultPath, 'Notes'), vaultPath)
  const notes: ParsedNote[] = []
  let skipped = 0
  for (const file of files) {
    try {
      const raw = await readFile(file.absPath, 'utf8')
      const split = splitFrontmatter(raw)
      if (!split) {
        skipped += 1
        continue
      }
      const titleMatch = /^# (.+)$/m.exec(split.body)
      if (!titleMatch) {
        skipped += 1
        continue
      }
      notes.push({
        path: file.relPath,
        sectionName: split.frontmatter.section ?? 'Unknown',
        title: titleMatch[1].trim(),
        body: split.body,
        topics: extractWikilinks(split.body),
        visuals: extractVisualEmbeds(split.body)
      })
    } catch {
      skipped += 1
    }
  }
  return { notes, skipped }
}

export type NodeType = 'chat-note' | 'topic' | 'visual' | 'pdf'
export interface GraphNode {
  id: string
  type: NodeType
  label: string
  sectionName?: string
}
export interface GraphEdge {
  source: string
  target: string
}
export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/**
 * Builds the node/edge graph from parsed notes. IDs are prefixed by type
 * (`note:`, `topic:`, `visual:`) so a topic that happens to share text with
 * a chat title, or a visual filename, can never collide with it. Edges are
 * always chat-note → topic or chat-note → visual (design spec §4) — never
 * topic-to-topic or visual-to-visual, since nothing in the current note
 * format produces those relationships.
 */
export function buildGraph(notes: ParsedNote[]): Graph {
  const nodes = new Map<string, GraphNode>()
  const edges: GraphEdge[] = []

  for (const note of notes) {
    const noteId = `note:${note.path}`
    nodes.set(noteId, {
      id: noteId,
      type: 'chat-note',
      label: note.title,
      sectionName: note.sectionName
    })

    for (const topic of note.topics) {
      const topicId = `topic:${topic}`
      if (!nodes.has(topicId)) nodes.set(topicId, { id: topicId, type: 'topic', label: topic })
      edges.push({ source: noteId, target: topicId })
    }

    for (const visual of note.visuals) {
      const visualId = `visual:${visual}`
      if (!nodes.has(visualId))
        nodes.set(visualId, { id: visualId, type: 'visual', label: visual })
      edges.push({ source: noteId, target: visualId })
    }
  }

  return { nodes: [...nodes.values()], edges }
}
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all `vaultGraph.test.ts` tests PASS, full suite still green.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 2: `store.ts` — FTS5 vault index

**Files:**
- Modify: `src/main/store.ts`
- Test: `tests/store.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1 — this task's rows are plain `{path, title, body, tags}` objects, not `ParsedNote` directly (keeps `store.ts` free of any dependency on `vaultGraph.ts`, matching the existing rule that `store.ts` never imports sibling main-process modules).
- Produces (used by Task 3):

```ts
// Store interface additions
rebuildVaultFts(rows: { path: string; title: string; body: string; tags: string[] }[]): void
searchVaultFts(queryText: string): { path: string; title: string }[]
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/store.test.ts — append this describe block
describe('vault_fts', () => {
  it('rebuildVaultFts clears previous rows and inserts fresh ones — a second call fully replaces the first', () => {
    store.rebuildVaultFts([
      {
        path: 'Notes/a/one.md',
        title: 'Transformers Explained',
        body: 'attention is all you need',
        tags: ['transformers', 'attention']
      }
    ])
    expect(store.searchVaultFts('transformers')).toEqual([
      { path: 'Notes/a/one.md', title: 'Transformers Explained' }
    ])

    store.rebuildVaultFts([
      { path: 'Notes/a/two.md', title: 'Something Else', body: 'unrelated content', tags: [] }
    ])
    expect(store.searchVaultFts('transformers')).toEqual([])
    expect(store.searchVaultFts('something')).toEqual([
      { path: 'Notes/a/two.md', title: 'Something Else' }
    ])
  })

  it('matches on body text and on tags, not only the title', () => {
    store.rebuildVaultFts([
      {
        path: 'Notes/a/one.md',
        title: 'My Chat',
        body: 'discussing gradient descent in depth',
        tags: ['optimization']
      }
    ])
    expect(store.searchVaultFts('gradient')).toEqual([{ path: 'Notes/a/one.md', title: 'My Chat' }])
    expect(store.searchVaultFts('optimization')).toEqual([
      { path: 'Notes/a/one.md', title: 'My Chat' }
    ])
  })

  it('treats a malformed FTS5 query as no matches instead of throwing (design spec §9)', () => {
    store.rebuildVaultFts([{ path: 'Notes/a/one.md', title: 'X', body: 'y', tags: [] }])
    expect(() => store.searchVaultFts('"unterminated')).not.toThrow()
    expect(store.searchVaultFts('"unterminated')).toEqual([])
  })

  it('an empty vault_fts (nothing synced yet) searches without error', () => {
    expect(store.searchVaultFts('anything')).toEqual([])
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `rebuildVaultFts`/`searchVaultFts` not functions.

- [ ] **Step 3: Implement**

```ts
// src/main/store.ts — diff: add the migration right after the existing
// "chats.vault_synced_at / vault_note_path" migration block, before `interface SectionRow`
    db.exec(`ALTER TABLE chats ADD COLUMN vault_note_path TEXT`)
  }
  // ---------------------------------------------------------------------------

+  // --- migration: vault_fts (idempotent — FTS5 virtual tables have no ALTER
+  // concept, but CREATE VIRTUAL TABLE IF NOT EXISTS is itself idempotent) ---
+  db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS vault_fts USING fts5(path UNINDEXED, title, body, tags)`)
+  // ---------------------------------------------------------------------------
+
  interface SectionRow {
```

```ts
// src/main/store.ts — diff: Store interface — add after listChatsNeedingVaultSync
  listChatsNeedingVaultSync(): Chat[]
+  rebuildVaultFts(rows: { path: string; title: string; body: string; tags: string[] }[]): void
+  searchVaultFts(queryText: string): { path: string; title: string }[]
  setChatTitle(chatId: number, title: string): void
```

```ts
// src/main/store.ts — diff: implementation — add right after listChatsNeedingVaultSync's
// implementation, before setChatTitle
    listChatsNeedingVaultSync() {
      return (
        db
          .prepare(
            `SELECT * FROM chats WHERE vault_synced_at IS NULL OR updated_at > vault_synced_at ORDER BY updated_at ASC`
          )
          .all() as ChatRow[]
      ).map(rowToChat)
    },
+    rebuildVaultFts(rows) {
+      const clear = db.prepare(`DELETE FROM vault_fts`)
+      const insert = db.prepare(
+        `INSERT INTO vault_fts (path, title, body, tags) VALUES (?,?,?,?)`
+      )
+      // A transaction so a rebuild is atomic — a reader mid-search never sees
+      // a half-cleared index (better-sqlite3's .transaction() wraps this in
+      // BEGIN/COMMIT, same as every other multi-statement write in this file
+      // would if it needed one; this is the first such case).
+      const tx = db.transaction(
+        (rows: { path: string; title: string; body: string; tags: string[] }[]) => {
+          clear.run()
+          for (const r of rows) insert.run(r.path, r.title, r.body, r.tags.join(' '))
+        }
+      )
+      tx(rows)
+    },
+    searchVaultFts(queryText) {
+      try {
+        return db
+          .prepare(`SELECT path, title FROM vault_fts WHERE vault_fts MATCH ? ORDER BY rank`)
+          .all(queryText) as { path: string; title: string }[]
+      } catch {
+        // FTS5 MATCH syntax errors (e.g. an unescaped/unterminated quote the
+        // user typed) are treated as "no matches" rather than crashing the
+        // search box (design spec §9).
+        return []
+      }
+    },
    setChatTitle(chatId, title) {
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all `vault_fts` tests PASS, full suite still green.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 3: `brain:graph` / `brain:search` / `brain:readNote` IPC + preload + api.ts

**Files:**
- Modify: `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/lib/api.ts`
- Test: `tests/ipc.test.ts`

**Interfaces:**
- Consumes: `parseVaultNotes`/`buildGraph`/`ParsedNote`/`GraphNode`/`GraphEdge`/`NodeType` (Task 1); `rebuildVaultFts`/`searchVaultFts` (Task 2). `vaultPath` is already threaded into `registerIpc`'s deps since Phase 5 — no new parameter needed.
- Produces (used by Tasks 4, 5):

```ts
// brain:graph → { graph: { nodes: GraphNode[]; edges: GraphEdge[] }; notesParsed: number; notesSkipped: number }
// brain:search(queryText: string) → { path: string; title: string }[]
// brain:readNote(notePath: string) → string | null
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/ipc.test.ts — diff: imports (dirname is new, everything else already present)
-import { join } from 'node:path'
+import { dirname, join } from 'node:path'
```

```ts
// tests/ipc.test.ts — append this describe block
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
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `brain:graph`/`brain:search`/`brain:readNote` channels not registered.

- [ ] **Step 3: Implement**

```ts
// src/main/ipc.ts — diff: imports
-import { rm } from 'node:fs/promises'
+import { readFile, rm } from 'node:fs/promises'
+import { join, resolve, sep } from 'node:path'
import type { Store, ToolPolicy } from './store'
import type { Auth } from './auth'
import type { Agent } from './agent'
import { computeToolAccess } from './toolPolicy'
import { deleteChatVaultFiles } from './vault'
import { syncChat, type VaultSyncDeps } from './vaultSync'
+import { parseVaultNotes, buildGraph } from './vaultGraph'
```

```ts
// src/main/ipc.ts — diff: add right after the existing `vault:sync` handler, before `chat:send`
    return { synced, skipped: allChats.length - needing.length, failed }
  })

+  ipcMain.handle('brain:graph', async () => {
+    const { notes, skipped } = await parseVaultNotes(vaultPath)
+    store.rebuildVaultFts(
+      notes.map((n) => ({ path: n.path, title: n.title, body: n.body, tags: n.topics }))
+    )
+    return { graph: buildGraph(notes), notesParsed: notes.length, notesSkipped: skipped }
+  })
+
+  ipcMain.handle('brain:search', (_e, queryText: string) => store.searchVaultFts(queryText))
+
+  ipcMain.handle('brain:readNote', async (_e, notePath: string) => {
+    // Defense in depth: every caller today only ever passes a path this same
+    // session's brain:graph/brain:search already returned, but this handler
+    // takes an arbitrary renderer-supplied string over IPC, so it validates
+    // independently rather than trusting the caller — a notePath like
+    // "../../../etc/passwd" must not escape the vault directory.
+    const vaultRoot = resolve(vaultPath)
+    const resolved = resolve(join(vaultRoot, notePath))
+    if (!resolved.startsWith(vaultRoot + sep)) return null
+    try {
+      return await readFile(resolved, 'utf8')
+    } catch {
+      return null
+    }
+  })
+
  ipcMain.handle('chat:send', async (_e, { chatId, text }: { chatId: number; text: string }) => {
```

```ts
// src/preload/index.ts — diff: imports
import type { Section, Skill, Chat, Message } from '../main/store'
+import type { GraphNode, GraphEdge } from '../main/vaultGraph'
```

```ts
// src/preload/index.ts — diff: add right after vaultSync
  vaultSync: (): Promise<{
    synced: number
    skipped: number
    failed: { chatId: number; title: string; error: string }[]
  }> => ipcRenderer.invoke('vault:sync'),
+  brainGraph: (): Promise<{
+    graph: { nodes: GraphNode[]; edges: GraphEdge[] }
+    notesParsed: number
+    notesSkipped: number
+  }> => ipcRenderer.invoke('brain:graph'),
+  brainSearch: (queryText: string): Promise<{ path: string; title: string }[]> =>
+    ipcRenderer.invoke('brain:search', queryText),
+  brainReadNote: (notePath: string): Promise<string | null> =>
+    ipcRenderer.invoke('brain:readNote', notePath),
```

```ts
// src/renderer/src/lib/api.ts — diff: add after the Message interface. This file keeps its own
// independent copies of shared shapes rather than importing main-process runtime code, matching
// how Section/Chat/Message already do.
export interface Message {
  id: number
  chatId: number
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

+export type NodeType = 'chat-note' | 'topic' | 'visual' | 'pdf'
+export interface GraphNode {
+  id: string
+  type: NodeType
+  label: string
+  sectionName?: string
+}
+export interface GraphEdge {
+  source: string
+  target: string
+}
+export interface SearchHit {
+  path: string
+  title: string
+}
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all new `ipc.test.ts` tests PASS, full suite green.
- [ ] **Step 5: Verify** — `npm run typecheck` clean (node + web). `npm run lint` — 0 errors.
- [ ] **Step 6: Checkpoint** — ask user before commit.

---

### Task 4: `react-force-graph-2d` dependency + `BrainGraphScreen` base + entry point

**Files:**
- Modify: `package.json`, `src/renderer/src/App.tsx`, `src/renderer/src/components/ChatSidebar.tsx`
- Create: `src/renderer/src/components/brain/BrainGraphScreen.tsx`

**Interfaces:**
- Consumes: `api.brainGraph()` (Task 3); `GraphNode`/`GraphEdge`/`NodeType` from `lib/api.ts` (Task 3).
- Produces (used by Task 5): the `BrainGraphScreen` component, extended in place by Task 5 — this task delivers a working but search/topic-free version (graph render + loading/empty/error states) so it's independently testable/reviewable before Task 5's interaction layer lands on top.

- [ ] **Step 1: Install the dependency**

```bash
npm install react-force-graph-2d
```

Confirm `package.json`'s `dependencies` gained a `react-force-graph-2d` entry and `package-lock.json` updated. No manual edit needed — `npm install` writes both.

- [ ] **Step 2: Create `BrainGraphScreen.tsx`**

```tsx
// src/renderer/src/components/brain/BrainGraphScreen.tsx
import { useEffect, useRef, useState } from 'react'
import ForceGraph2D from 'react-force-graph-2d'
import { api, type GraphEdge, type GraphNode, type NodeType } from '../../lib/api'

interface Props {
  onClose: () => void
}

// Canvas 2D drawing colors — not Tailwind/theme.css tokens, since
// ctx.fillStyle cannot resolve CSS custom properties (see this plan's
// Global Constraints for the full rationale).
const NODE_COLORS: Record<NodeType, string> = {
  'chat-note': '#7dd3fc',
  topic: '#fbbf24',
  visual: '#c4b5fd',
  pdf: '#94a3b8'
}

/** Tracks a container element's rendered size via ResizeObserver — ForceGraph2D needs explicit pixel dimensions, and this screen has no fixed layout size (it fills whatever space App.tsx's flex layout gives it). */
function useContainerSize(): [React.RefObject<HTMLDivElement>, { width: number; height: number }] {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, size]
}

/**
 * Full-screen force-directed graph of the vault's chat notes, topics, and
 * visuals. Parses fresh from disk every time this screen opens (design spec
 * §2) — no background watcher, no cache surviving a close/reopen.
 */
export function BrainGraphScreen({ onClose }: Props): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; edges: GraphEdge[] }>({
    nodes: [],
    edges: []
  })
  const [containerRef, size] = useContainerSize()

  useEffect(() => {
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setLoading(true)
      setError(null)
      try {
        const result = await api.brainGraph()
        if (!alive) return
        setGraph(result.graph)
      } catch (e) {
        if (!alive) return
        setError(e instanceof Error ? e.message : 'Could not load the vault graph.')
      } finally {
        if (alive) setLoading(false)
      }
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="flex h-screen flex-1 flex-col bg-surface font-body text-primary">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-8">
        <h1 className="font-display text-lg font-medium tracking-tight">Brain</h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close brain graph"
          className="text-sm text-muted hover:text-primary"
        >
          ✕
        </button>
      </header>

      <div ref={containerRef} className="relative min-h-0 flex-1">
        {loading ? (
          <div className="grid h-full place-items-center text-sm text-muted">
            Reading the vault…
          </div>
        ) : error ? (
          <div className="grid h-full place-items-center px-8 text-center text-sm text-muted">
            Could not load the vault graph. {error}
          </div>
        ) : graph.nodes.length === 0 ? (
          <div className="grid h-full place-items-center px-8 text-center text-sm text-muted">
            No notes yet — sync a chat to see it here.
          </div>
        ) : (
          size.width > 0 && (
            <ForceGraph2D
              graphData={{ nodes: graph.nodes, links: graph.edges }}
              width={size.width}
              height={size.height}
              backgroundColor="transparent"
              nodeRelSize={4}
              nodeLabel="label"
              nodeColor={(n) => NODE_COLORS[(n as GraphNode).type]}
              linkColor={() => 'rgba(31, 39, 53, 0.8)'}
            />
          )
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Wire the "Brain" entry point in `ChatSidebar.tsx`**

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff: Props
interface Props {
  sections: Section[]
  sectionsLoading: boolean
  activeSectionId: number | null
  onSelectSection: (id: number) => void
  onOpenBuilder: () => void
  onOpenHistory: () => void
+  onOpenBrain: () => void
  chats: Chat[]
```

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff: function signature
export function ChatSidebar({
  sections,
  sectionsLoading,
  activeSectionId,
  onSelectSection,
  onOpenBuilder,
  onOpenHistory,
+  onOpenBrain,
  chats,
```

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff: header row, right after the existing
// History button (inside the same `<div className="flex items-center gap-3">`)
          <button
            type="button"
            onClick={onOpenHistory}
            className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary"
          >
            History
          </button>
+          <button
+            type="button"
+            onClick={onOpenBrain}
+            className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary"
+          >
+            Brain
+          </button>
        </div>
```

- [ ] **Step 4: Wire the mode-swap in `App.tsx`**

```tsx
// src/renderer/src/App.tsx — diff: imports
import { AuthSetup } from './components/AuthSetup'
+import { BrainGraphScreen } from './components/brain/BrainGraphScreen'
import { ChatSidebar } from './components/ChatSidebar'
```

```tsx
// src/renderer/src/App.tsx — diff: state
  const [builderOpen, setBuilderOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
+  const [brainOpen, setBrainOpen] = useState(false)
```

```tsx
// src/renderer/src/App.tsx — diff: the mode-swap render. History and Brain are mutually
// exclusive full-screen overlays over the same sidebar+chat-view area.
  return (
    <div className="flex h-screen bg-surface font-body text-primary">
      {historyOpen ? (
        <HistoryScreen
          sections={sections}
          onContinueChat={onContinueChat}
          onClose={() => setHistoryOpen(false)}
        />
+      ) : brainOpen ? (
+        <BrainGraphScreen onClose={() => setBrainOpen(false)} />
      ) : (
        <>
          <ChatSidebar
            sections={sections}
            sectionsLoading={sectionsLoading}
            activeSectionId={activeSectionId}
            onSelectSection={(id) => {
              setActiveSectionId(id)
              setActiveChatId(null)
            }}
            onOpenBuilder={() => setBuilderOpen(true)}
            onOpenHistory={() => setHistoryOpen(true)}
+            onOpenBrain={() => setBrainOpen(true)}
            chats={chats}
```

- [ ] **Step 5: Verify** — `npm run typecheck:web` clean. `npm run lint` — 0 errors. `npm test` — full suite green (no test files touched by this task). `npm run dev` and click "Brain" — confirm the screen opens showing either an empty state (if the vault has no notes yet) or a rendered graph, and "✕" returns to the normal chat view.
- [ ] **Step 6: Checkpoint** — ask user before commit.

---

### Task 5: Search-to-highlight, topic filtering, and note preview

**Files:**
- Modify: `src/renderer/src/components/brain/BrainGraphScreen.tsx` (full rewrite of Task 4's body)
- Create: `src/renderer/src/components/brain/NotePreview.tsx`

**Interfaces:**
- Consumes: `api.brainSearch`, `api.brainReadNote` (Task 3); `Graph`/`GraphNode`/`GraphEdge` shapes (Task 3/4).
- Produces: the complete Brain screen described in design spec §6-7.

- [ ] **Step 1: Create `NotePreview.tsx`**

```tsx
// src/renderer/src/components/brain/NotePreview.tsx
import { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import 'highlight.js/styles/github-dark.css'
import { api } from '../../lib/api'

interface Props {
  path: string
  onClose: () => void
}

/** Right-side slide-over rendering a vault note's raw markdown in-app — no "open in Obsidian" (design spec §6: the user doesn't have Obsidian installed, and staying in-app is simpler regardless). */
export function NotePreview({ path, onClose }: Props): React.JSX.Element {
  const [content, setContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setLoading(true)
      setError(null)
      setContent(null)
      try {
        const text = await api.brainReadNote(path)
        if (!alive) return
        if (text === null) setError('This note could not be found.')
        else setContent(text)
      } catch (e) {
        if (!alive) return
        setError(e instanceof Error ? e.message : 'Could not load this note.')
      } finally {
        if (alive) setLoading(false)
      }
    })
    return () => {
      alive = false
    }
  }, [path])

  return (
    <aside className="flex h-screen w-[480px] shrink-0 flex-col border-l border-line bg-panel">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-5">
        <span className="font-display text-sm font-medium text-primary">Note preview</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close note preview"
          className="text-sm text-muted hover:text-primary"
        >
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {loading ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : error ? (
          <p className="text-sm text-muted">{error}</p>
        ) : (
          <div className="selectable axon-prose text-sm text-primary">
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
              {content ?? ''}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </aside>
  )
}
```

- [ ] **Step 2: Replace `BrainGraphScreen.tsx` in full**

```tsx
// src/renderer/src/components/brain/BrainGraphScreen.tsx — full replacement of Task 4's version
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph2D from 'react-force-graph-2d'
import { api, type GraphEdge, type GraphNode, type NodeType, type SearchHit } from '../../lib/api'
import { NotePreview } from './NotePreview'

interface Props {
  onClose: () => void
}

type Graph = { nodes: GraphNode[]; edges: GraphEdge[] }

// Canvas 2D drawing colors — not Tailwind/theme.css tokens, since
// ctx.fillStyle cannot resolve CSS custom properties. --accent itself is
// reused only for the highlight ring below (CLAUDE.md hard rule #4 lists
// "active chat node" among --accent's allowed meanings) — no node type is
// permanently colored with it.
const NODE_COLORS: Record<NodeType, string> = {
  'chat-note': '#7dd3fc',
  topic: '#fbbf24',
  visual: '#c4b5fd',
  pdf: '#94a3b8'
}
const ACCENT = '#5eead4'
const TEXT_PRIMARY = '#e6eaf2'
const DIM_ALPHA = 0.15

function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function useContainerSize(): [React.RefObject<HTMLDivElement>, { width: number; height: number }] {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, size]
}

/** The topic node itself plus every chat-note/visual directly connected to it (design spec §7). */
function clusterForTopic(graph: Graph, topicId: string): Set<string> {
  const ids = new Set<string>([topicId])
  for (const e of graph.edges) {
    if (e.source === topicId) ids.add(e.target)
    if (e.target === topicId) ids.add(e.source)
  }
  return ids
}

/**
 * Full-screen force-directed graph of the vault's chat notes, topics, and
 * visuals. Parses fresh from disk every time this screen opens (design spec
 * §2). Search highlights matching note nodes and dims everything else
 * (design spec §6); clicking a topic node or picking one from the list
 * isolates its cluster the same way (design spec §7) — both share one
 * `highlightedIds` state so the dim/highlight visual language never drifts
 * between the two.
 */
export function BrainGraphScreen({ onClose }: Props): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [graph, setGraph] = useState<Graph>({ nodes: [], edges: [] })
  const [notesSkipped, setNotesSkipped] = useState(0)
  const [query, setQuery] = useState('')
  const [searchHits, setSearchHits] = useState<SearchHit[]>([])
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null)
  const [previewPath, setPreviewPath] = useState<string | null>(null)
  const [containerRef, size] = useContainerSize()

  useEffect(() => {
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setLoading(true)
      setError(null)
      try {
        const result = await api.brainGraph()
        if (!alive) return
        setGraph(result.graph)
        setNotesSkipped(result.notesSkipped)
      } catch (e) {
        if (!alive) return
        setError(e instanceof Error ? e.message : 'Could not load the vault graph.')
      } finally {
        if (alive) setLoading(false)
      }
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length === 0) {
      setSearchHits([])
      return
    }
    let alive = true
    void api
      .brainSearch(trimmed)
      .then((hits) => {
        if (alive) setSearchHits(hits)
      })
      .catch(() => {
        if (alive) setSearchHits([])
      })
    return () => {
      alive = false
    }
  }, [query])

  const topics = useMemo(
    () =>
      graph.nodes
        .filter((n) => n.type === 'topic')
        .slice()
        .sort((a, b) => a.label.localeCompare(b.label)),
    [graph.nodes]
  )

  const highlightedIds = useMemo(() => {
    if (query.trim().length > 0) return new Set(searchHits.map((h) => `note:${h.path}`))
    if (selectedTopicId) return clusterForTopic(graph, selectedTopicId)
    return null
  }, [query, searchHits, selectedTopicId, graph])

  const onSelectTopic = useCallback((topicId: string) => {
    setQuery('')
    setSelectedTopicId((current) => (current === topicId ? null : topicId))
  }, [])

  const onClearFilter = useCallback(() => {
    setQuery('')
    setSelectedTopicId(null)
  }, [])

  // react-force-graph-2d types callback parameters loosely (the library
  // augments plain data objects with runtime position fields), so callbacks
  // below accept `object` and narrow via a local cast rather than depending
  // on an exact library type-export name (see this plan's Global Constraints).
  const onNodeClick = useCallback(
    (node: object) => {
      const n = node as GraphNode
      if (n.type === 'topic') onSelectTopic(n.id)
      else if (n.type === 'chat-note') setPreviewPath(n.id.slice('note:'.length))
    },
    [onSelectTopic]
  )

  const drawNode = useCallback(
    (node: object, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const n = node as GraphNode & { x?: number; y?: number }
      const highlighted = highlightedIds === null || highlightedIds.has(n.id)
      const baseColor = NODE_COLORS[n.type]
      const radius = n.type === 'chat-note' ? 5 : 3.5
      const x = n.x ?? 0
      const y = n.y ?? 0
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
      ctx.fillStyle = highlighted ? baseColor : withAlpha(baseColor, DIM_ALPHA)
      ctx.fill()
      if (highlighted && highlightedIds !== null) {
        ctx.lineWidth = 1.5 / globalScale
        ctx.strokeStyle = ACCENT
        ctx.stroke()
      }
      if (globalScale > 1.2 || (highlightedIds !== null && highlighted)) {
        const fontSize = 11 / globalScale
        ctx.font = `${fontSize}px IBM Plex Sans, system-ui, sans-serif`
        ctx.fillStyle = highlighted ? TEXT_PRIMARY : withAlpha(TEXT_PRIMARY, DIM_ALPHA)
        ctx.textAlign = 'center'
        ctx.fillText(n.label, x, y + radius + fontSize)
      }
    },
    [highlightedIds]
  )

  const linkColor = useCallback(
    (link: object) => {
      if (highlightedIds === null) return 'rgba(31, 39, 53, 0.8)'
      const l = link as { source: string | { id: string }; target: string | { id: string } }
      const sourceId = typeof l.source === 'string' ? l.source : l.source.id
      const targetId = typeof l.target === 'string' ? l.target : l.target.id
      const active = highlightedIds.has(sourceId) && highlightedIds.has(targetId)
      return active ? 'rgba(94, 234, 212, 0.6)' : 'rgba(31, 39, 53, 0.2)'
    },
    [highlightedIds]
  )

  return (
    <div className="flex h-screen flex-1 bg-surface font-body text-primary">
      <div className="flex w-[320px] shrink-0 flex-col border-r border-line bg-panel">
        <div className="flex items-center justify-between px-5 pb-3 pt-6">
          <h1 className="font-display text-lg font-medium tracking-tight">Brain</h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close brain graph"
            className="text-sm text-muted hover:text-primary"
          >
            ✕
          </button>
        </div>
        <div className="px-3 pb-3">
          <input
            value={query}
            onChange={(e) => {
              setSelectedTopicId(null)
              setQuery(e.target.value)
            }}
            placeholder="Search notes…"
            className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
          />
        </div>

        {notesSkipped > 0 && (
          // Design spec §9: a malformed note is silently excluded from the
          // graph, not surfaced as a per-file error — this summary count is
          // the only visibility into that, shown only when it's non-zero so
          // the common case (nothing skipped) stays uncluttered.
          <p className="px-5 pb-3 font-display text-2xs text-muted">
            {notesSkipped} file{notesSkipped === 1 ? '' : 's'} skipped (couldn&apos;t be parsed)
          </p>
        )}

        {highlightedIds !== null && (
          <div className="flex items-center justify-between px-5 pb-3">
            <span className="font-display text-2xs uppercase tracking-[0.1em] text-muted">
              {query.trim().length > 0 ? `${searchHits.length} match(es)` : 'Topic cluster'}
            </span>
            <button
              type="button"
              onClick={onClearFilter}
              className="font-display text-2xs uppercase tracking-[0.1em] text-accent hover:opacity-80"
            >
              Clear
            </button>
          </div>
        )}

        {query.trim().length > 0 && (
          <nav aria-label="Search results" className="min-h-0 shrink-0 overflow-y-auto px-3">
            <ul className="space-y-0.5 pb-3">
              {searchHits.length === 0 ? (
                <p className="px-2 pt-1 text-sm text-muted">No matches.</p>
              ) : (
                searchHits.map((hit) => (
                  <li key={hit.path}>
                    <button
                      type="button"
                      onClick={() => setPreviewPath(hit.path)}
                      className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-base text-muted transition-colors hover:bg-surface/50 hover:text-primary"
                    >
                      <span className="min-w-0 flex-1 truncate">{hit.title}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </nav>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto border-t border-line px-3 pt-3">
          <h2 className="px-2 pb-1.5 font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
            Topics
          </h2>
          {topics.length === 0 ? (
            <p className="px-2 pb-2 text-sm text-muted">No topics yet.</p>
          ) : (
            <ul className="space-y-0.5 pb-4">
              {topics.map((topic) => {
                const active = topic.id === selectedTopicId
                return (
                  <li key={topic.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTopic(topic.id)}
                      aria-current={active ? 'true' : undefined}
                      className={`flex w-full items-center rounded-md px-2 py-1.5 text-left text-base transition-colors ${
                        active
                          ? 'bg-surface text-primary'
                          : 'text-muted hover:bg-surface/50 hover:text-primary'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{topic.label}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      <div ref={containerRef} className="relative min-h-0 flex-1">
        {loading ? (
          <div className="grid h-full place-items-center text-sm text-muted">
            Reading the vault…
          </div>
        ) : error ? (
          <div className="grid h-full place-items-center px-8 text-center text-sm text-muted">
            Could not load the vault graph. {error}
          </div>
        ) : graph.nodes.length === 0 ? (
          <div className="grid h-full place-items-center px-8 text-center text-sm text-muted">
            No notes yet — sync a chat to see it here.
          </div>
        ) : (
          size.width > 0 && (
            <ForceGraph2D
              graphData={{ nodes: graph.nodes, links: graph.edges }}
              width={size.width}
              height={size.height}
              backgroundColor="transparent"
              nodeRelSize={4}
              nodeLabel="label"
              nodeCanvasObject={drawNode}
              linkColor={linkColor}
              onNodeClick={onNodeClick}
              onBackgroundClick={onClearFilter}
            />
          )
        )}
      </div>

      {previewPath && <NotePreview path={previewPath} onClose={() => setPreviewPath(null)} />}
    </div>
  )
}
```

- [ ] **Step 3: Verify** — `npm run typecheck:web` clean. `npm run lint` — 0 errors in both new/modified files. `npm test` — full suite green (no test files touched by this task).
- [ ] **Step 4: Checkpoint** — ask user before commit.

---

### Task 6: Manual verification + build gate

**Files:** none new.

- [ ] **Step 1: Full test suite** — `npm test` → all green (pre-existing count plus the new `vaultGraph.test.ts` file and the new `store.test.ts`/`ipc.test.ts` blocks — confirm the final count and sanity-check it against what actually ran, don't just assume a number).
- [ ] **Step 2: Build gate** — `npm run build` → zero errors, zero warnings. Fix and re-run until clean.
- [ ] **Step 3: Manual walkthrough** — `npm run dev`:
  - With the vault already containing synced notes from Phase 5's testing, click "Brain" in the sidebar header — confirm the screen opens and a graph renders with distinctly colored chat-note/topic/visual nodes.
  - Type a word you know appears in one synced chat's transcript into the search box — confirm the matching note is highlighted (and its title appears in the side-panel results list) while everything else visibly dims. Click the result — confirm the note preview slide-over opens on the right with real rendered markdown (frontmatter's title, the transcript, any `[[wikilinks]]` shown as plain text since Obsidian-style link resolution isn't part of this preview). Close it.
  - Clear the search box — confirm the graph returns to full brightness.
  - Click a topic node directly in the graph (or pick one from the Topics list on the left) — confirm its cluster (the topic plus every note/visual connected to it) stays highlighted while the rest dims, and clicking empty canvas space or the "Clear" button resets it.
  - Click a chat-note node directly in the graph — confirm it opens the same note-preview slide-over.
  - Rename or delete the vault's `Notes/` directory temporarily (or test against a brand-new profile with no vault yet) and reopen the Brain screen — confirm the "No notes yet — sync a chat to see it here." empty state, not an error or a blank screen. Restore the directory afterward if you temporarily moved it.
  - Confirm no regressions in Phase 1-5 flows: History screen still opens independently of Brain (and the two never show at once), Sync to vault still works, chat/section flows are unaffected.
- [ ] **Step 4: Checkpoint** — ask user; if approved, this is the Phase 6 milestone commit (title + bullet list of what shipped, no closing process/verification paragraph — see Global Constraints).
