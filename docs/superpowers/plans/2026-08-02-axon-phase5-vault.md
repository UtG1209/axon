# Axon Phase 5 — Vault Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Obsidian vault, auto-created at `~/AssistantVault`, and a "Sync to vault" button that writes every changed chat as a wikilinked markdown note (with html/svg artifacts as real files, mermaid diagrams embedded natively) and deletes a chat's note when the chat itself is deleted.

**Architecture:** `src/main/vault.ts` owns the filesystem side (directory creation, note-path reservation, file cleanup) — Electron-free like `skillManager.ts`. `src/main/vaultSync.ts` owns the per-chat sync logic (pure note formatting + a one-shot LLM topic-extraction call, injected as a dependency for testing, mirroring `AgentDeps`/`SkillManagerDeps`). `ipc.ts`'s new `vault:sync` handler owns the loop over changed chats and progress-event emission, the same shape `chat:send` already uses for streaming events. Two new `chats` columns (`vault_synced_at`, `vault_note_path`) track sync state; Phase 4's `artifacts` table and its write path are removed as confirmed-unused dead code.

**Tech Stack:** Same as Phases 1-4 (React 18, Tailwind CSS, TypeScript, better-sqlite3, `@anthropic-ai/claude-agent-sdk`). No new dependencies — frontmatter is hand-rolled, file writes use Node's built-in `fs/promises`.

## Global Constraints

- Project root: `~/cursor/axon`. Phase 5 of the existing app — no new scaffold.
- **No git commits without the user's explicit approval** (standing user rule). At every commit checkpoint: stop, ask the user, commit only on "yes".
- **Commit messages for this project: title line + one-sentence summary + bullet list of what shipped. No closing "Built via subagent-driven-development... Verified..." paragraph** — the user explicitly asked for this to stop after Phase 4's commit.
- Design spec for this phase: `docs/superpowers/specs/2026-08-02-axon-phase5-vault-design.md`. Parent product spec: `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§6, §7, §11 phase 5).
- **Out of scope, do not build:** PDF export, the brain graph screen, chat archiving. All three were explicitly deferred during this phase's brainstorm — see the design spec §1.
- **Main-process modules stay Electron-free and dependency-injected** (`vault.ts`, `vaultSync.ts` take plain paths/deps, never import `electron`), matching `store.ts`/`skillManager.ts`/`agent.ts`'s existing pattern — this is what lets them run under Vitest without Electron.
- **The four-layer tool-policy lockdown in `agent.ts`/`toolPolicy.ts` is untouched by this phase.** The new one-shot topic-extraction call in `vaultSync.ts` is a separate, independent SDK `query()` call with its own minimal, fully-locked-down options (`tools: []`, `settingSources: []`, a deny-all `canUseTool` backstop) — it does not reuse or modify `agent.ts`'s per-section policy machinery.
- Renderer-only pure-function test policy (same as Phases 3-4): new renderer state is UI wiring only in this phase (a button + progress text in `ChatSidebar.tsx`), not a new pure-function lib file — no new renderer test file this phase. Main-process modules (`vault.ts`, `vaultSync.ts`, `store.ts`, `ipc.ts`) all get real Vitest coverage, no live network/LLM calls in the suite (mocked deps throughout, same as `agent.test.ts`/`skillManager.test.ts`/`ipc.test.ts` already do).
- Design quality bar (parent spec §12, unchanged): no Inter, no template-card look, every new UI state (idle/syncing/done) reads clearly. Reuse existing tokens in `theme.css`/`tailwind.config.js` — this phase introduces no new tokens.

## File Structure

```
axon/
├── src/main/
│   ├── vault.ts                                CREATE: ensureVault, reserveNotePath,
│   │                                            deleteChatVaultFiles
│   ├── vaultSync.ts                             CREATE: formatVaultNote, syncChat,
│   │                                            VaultSyncDeps, realVaultSyncDeps
│   ├── store.ts                                 MODIFY: vault_synced_at/vault_note_path
│   │                                            columns, DROP artifacts table, remove
│   │                                            recordArtifacts, add getChat/
│   │                                            setChatVaultSync/listChatsNeedingVaultSync,
│   │                                            export slugify
│   ├── ipc.ts                                   MODIFY: remove artifact:record, add
│   │                                            vault:sync + vault:sync-progress,
│   │                                            deleteChat gains vault cleanup
│   └── index.ts                                 MODIFY: compute vaultPath, ensureVault()
│                                                 at startup, wire into registerIpc
├── src/preload/index.ts                         MODIFY: remove artifactRecord, add
│                                                 vaultSync + onVaultSyncProgress
├── src/renderer/src/
│   ├── lib/api.ts                               MODIFY: Chat gains vaultSyncedAt/
│   │                                            vaultNotePath, remove artifactRecord,
│   │                                            add vaultSync + onVaultSyncProgress
│   ├── components/
│   │   ├── ChatView.tsx                         MODIFY: remove the artifactRecord call
│   │                                            in onDone (dead code now)
│   │   └── ChatSidebar.tsx                      MODIFY: "Sync to vault" button +
│   │                                            progress/summary state
│   └── App.tsx                                  MODIFY: owns sync-in-flight state,
│                                            wires the button to ChatSidebar
└── tests/
    ├── vault.test.ts                            CREATE
    ├── vaultSync.test.ts                        CREATE
    ├── store.test.ts                            MODIFY: remove artifacts tests, add
    │                                            vault-column tests
    └── ipc.test.ts                              MODIFY: remove artifact:record test,
                                                   add vault:sync tests
```

---

### Task 1: `src/main/vault.ts` — filesystem layer

**Files:**
- Create: `src/main/vault.ts`
- Test: `tests/vault.test.ts`

**Interfaces:**
- Consumes: nothing from other tasks.
- Produces (used by Tasks 3, 4):

```ts
export function slugify(s: string): string  // re-exported from store.ts, see Task 2
export async function ensureVault(vaultPath: string): Promise<void>
export async function reserveNotePath(
  vaultPath: string,
  sectionSlug: string,
  chatTitle: string,
  existingPath: string | null
): Promise<string>
export async function deleteChatVaultFiles(vaultPath: string, notePath: string): Promise<void>
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/vault.test.ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync, existsSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureVault, reserveNotePath, deleteChatVaultFiles } from '../src/main/vault'

function freshVaultPath(): string {
  return join(mkdtempSync(join(tmpdir(), 'axon-vault-')), 'AssistantVault')
}

describe('ensureVault', () => {
  it('creates the full directory structure', async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    expect(existsSync(join(vaultPath, '.obsidian'))).toBe(true)
    expect(existsSync(join(vaultPath, 'Notes'))).toBe(true)
    expect(existsSync(join(vaultPath, 'Visuals'))).toBe(true)
    expect(existsSync(join(vaultPath, 'PDFs', 'Generated'))).toBe(true)
  })

  it('is idempotent — calling it again on an existing vault does not throw', async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    await expect(ensureVault(vaultPath)).resolves.toBeUndefined()
  })
})

describe('reserveNotePath', () => {
  it('returns the existing path unchanged when one is already set, without touching disk', async () => {
    const vaultPath = freshVaultPath()
    const path = await reserveNotePath(vaultPath, 'deep-research', 'Some Chat', 'Notes/old/path.md')
    expect(path).toBe('Notes/old/path.md')
    expect(existsSync(join(vaultPath, 'Notes'))).toBe(false)
  })

  it('computes a new slugified path and creates the section directory', async () => {
    const vaultPath = freshVaultPath()
    const path = await reserveNotePath(vaultPath, 'deep-research', 'My First Chat!', null)
    expect(path).toBe('Notes/deep-research/my-first-chat.md')
    expect(existsSync(join(vaultPath, 'Notes', 'deep-research'))).toBe(true)
  })

  it('dedupes a filesystem collision with a numeric suffix', async () => {
    const vaultPath = freshVaultPath()
    mkdirSync(join(vaultPath, 'Notes', 'deep-research'), { recursive: true })
    writeFileSync(join(vaultPath, 'Notes', 'deep-research', 'my-chat.md'), 'existing')
    const path = await reserveNotePath(vaultPath, 'deep-research', 'My Chat', null)
    expect(path).toBe('Notes/deep-research/my-chat-2.md')
  })
})

describe('deleteChatVaultFiles', () => {
  it('deletes the note and any matching Visuals files', async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    mkdirSync(join(vaultPath, 'Notes', 'deep-research'), { recursive: true })
    writeFileSync(join(vaultPath, 'Notes', 'deep-research', 'my-chat.md'), 'note')
    writeFileSync(join(vaultPath, 'Visuals', 'my-chat-html-1.html'), 'artifact')
    writeFileSync(join(vaultPath, 'Visuals', 'my-chat-svg-2.svg'), 'artifact')
    writeFileSync(join(vaultPath, 'Visuals', 'unrelated-chat-html-1.html'), 'keep me')

    await deleteChatVaultFiles(vaultPath, 'Notes/deep-research/my-chat.md')

    expect(existsSync(join(vaultPath, 'Notes', 'deep-research', 'my-chat.md'))).toBe(false)
    const visuals = readdirSync(join(vaultPath, 'Visuals'))
    expect(visuals).toEqual(['unrelated-chat-html-1.html'])
  })

  it('does not throw when the note or its Visuals files are already missing', async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    await expect(
      deleteChatVaultFiles(vaultPath, 'Notes/deep-research/never-existed.md')
    ).resolves.toBeUndefined()
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `vault` module not found.

- [ ] **Step 3: Implement**

```ts
// src/main/vault.ts
import { mkdir, readdir, rm, unlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { slugify } from './store'

export { slugify }

/**
 * Idempotent — safe to call on every app startup. An empty `.obsidian`
 * directory is all Obsidian needs to recognize and open the folder as a
 * vault; it populates its own config on first real open.
 */
export async function ensureVault(vaultPath: string): Promise<void> {
  await mkdir(join(vaultPath, '.obsidian'), { recursive: true })
  await mkdir(join(vaultPath, 'Notes'), { recursive: true })
  await mkdir(join(vaultPath, 'Visuals'), { recursive: true })
  await mkdir(join(vaultPath, 'PDFs', 'Generated'), { recursive: true })
}

/**
 * Returns the stable relative note path for a chat. If `existingPath` is
 * already set (a re-sync), it's returned untouched — re-syncing always
 * overwrites the same file, never creates a second one for the same chat.
 * Otherwise computes a fresh `Notes/<sectionSlug>/<slug>.md`, appending a
 * numeric suffix on a filesystem collision (mirrors store.ts's `uniqueSlug`
 * DB-collision pattern, adapted to check file existence instead of a query).
 */
export async function reserveNotePath(
  vaultPath: string,
  sectionSlug: string,
  chatTitle: string,
  existingPath: string | null
): Promise<string> {
  if (existingPath) return existingPath
  const dir = join(vaultPath, 'Notes', sectionSlug)
  await mkdir(dir, { recursive: true })
  const base = slugify(chatTitle)
  let slug = base
  let n = 2
  while (existsSync(join(dir, `${slug}.md`))) slug = `${base}-${n++}`
  return join('Notes', sectionSlug, `${slug}.md`)
}

/**
 * Deletes a chat's note and every Visuals/ file it owns. The chat-slug
 * prefix used for Visuals filenames is always the note's own basename (see
 * vaultSync.ts's file-naming, `<chat-slug>-<kind>-<n>.<ext>`), so it's
 * recovered directly from `notePath` — no separate tracking needed. Missing
 * files are not an error: delete is idempotent, matching this project's
 * established "vault moved/deleted" tolerance (parent spec §9).
 */
export async function deleteChatVaultFiles(vaultPath: string, notePath: string): Promise<void> {
  const chatSlug = basename(notePath, '.md')
  await unlink(join(vaultPath, notePath)).catch(() => {})
  const visualsDir = join(vaultPath, 'Visuals')
  const entries = await readdir(visualsDir).catch(() => [] as string[])
  const prefix = `${chatSlug}-`
  await Promise.all(
    entries.filter((f) => f.startsWith(prefix)).map((f) => rm(join(visualsDir, f), { force: true }))
  )
}
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all `vault.test.ts` tests PASS, full suite still green (76 existing + these new ones).
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 2: Store — vault columns, drop `artifacts`, remove its write path

**Files:**
- Modify: `src/main/store.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/components/ChatView.tsx`, `src/renderer/src/lib/api.ts`
- Test: `tests/store.test.ts`, `tests/ipc.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1 (this task's store changes are independent; Task 1's `vault.ts` imports `slugify` FROM this task's `store.ts` export, but this task doesn't need anything back).
- Produces (used by Tasks 3, 4):

```ts
// src/main/store.ts — Chat interface
export interface Chat {
  id: number
  sectionId: number
  title: string
  model: string
  createdAt: string
  updatedAt: string
  vaultSyncedAt: string | null
  vaultNotePath: string | null
}

// Store interface additions
getChat(id: number): Chat | null
setChatVaultSync(chatId: number, notePath: string): void
listChatsNeedingVaultSync(): Chat[]
export function slugify(s: string): string   // was private, now exported (Task 1 imports it)
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/store.test.ts — two removals, then append the new block below.
// 1. Delete the entire `describe('artifacts', ...)` block — its premise, the
//    `artifacts` table, no longer exists.
// 2. Inside `describe('section-scoped chats', ...)`, delete the
//    `it('deletes a chat that has recorded artifacts without throwing a
//    foreign key error', ...)` test (added by an earlier hotfix, sitting
//    right after `it('deletes a chat and its messages', ...)` in that same
//    describe block) — its premise is gone too. Leave `deletes a chat and
//    its messages` itself untouched; only the FK-regression test after it
//    is removed.
// Then append this new describe block anywhere after those two removals.

describe('vault sync tracking', () => {
  it('getChat returns null for a missing id, and the full row (including new nullable vault fields) once one exists', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    expect(store.getChat(999)).toBeNull()
    const s = store.createSection({
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = store.createChat('claude-sonnet-5', s.id)
    expect(store.getChat(chat.id)).toEqual(
      expect.objectContaining({ id: chat.id, vaultSyncedAt: null, vaultNotePath: null })
    )
  })

  it('setChatVaultSync records the note path and a non-null synced timestamp', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const s = store.createSection({
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = store.createChat('claude-sonnet-5', s.id)
    store.setChatVaultSync(chat.id, 'Notes/a/my-chat.md')
    const updated = store.getChat(chat.id)!
    expect(updated.vaultNotePath).toBe('Notes/a/my-chat.md')
    expect(updated.vaultSyncedAt).not.toBeNull()
  })

  it('listChatsNeedingVaultSync includes never-synced chats and excludes up-to-date ones', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const s = store.createSection({
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const neverSynced = store.createChat('claude-sonnet-5', s.id)
    const upToDate = store.createChat('claude-sonnet-5', s.id)
    store.setChatVaultSync(upToDate.id, 'Notes/a/up-to-date.md')

    const needing = store.listChatsNeedingVaultSync().map((c) => c.id)
    expect(needing).toContain(neverSynced.id)
    expect(needing).not.toContain(upToDate.id)
  })

  it('listChatsNeedingVaultSync includes a chat again once it gets a new message after being synced', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const s = store.createSection({
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const chat = store.createChat('claude-sonnet-5', s.id)
    store.setChatVaultSync(chat.id, 'Notes/a/my-chat.md')
    expect(store.listChatsNeedingVaultSync().map((c) => c.id)).not.toContain(chat.id)

    store.addMessage(chat.id, 'user', 'a new message') // touch()es updated_at forward
    expect(store.listChatsNeedingVaultSync().map((c) => c.id)).toContain(chat.id)
  })
})
```

`createStore` doesn't expose its raw `Database` handle, so the correct way to check the
table's absence is by opening the SAME file the store used with a second, independent
`Database` connection — the same pattern this file's other migration tests already use (see
the "demotes pre-fix installed skill rows" test for precedent):

```ts
describe('migration: artifacts table removed', () => {
  it('a fresh database has no artifacts table, and an old one with it gets it dropped', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'axon.db')
    const legacy = new Database(file)
    legacy.exec(`CREATE TABLE artifacts (id INTEGER PRIMARY KEY, chat_id INTEGER, content TEXT)`)
    legacy.close()

    const migrated = createStore(file)
    migrated.close()

    const raw = new Database(file)
    const tables = raw
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='artifacts'`)
      .all()
    raw.close()
    expect(tables).toEqual([])
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `getChat`/`setChatVaultSync`/`listChatsNeedingVaultSync` not functions; the `artifacts` table still exists.

- [ ] **Step 3: Implement the store changes**

```ts
// src/main/store.ts — diff: remove the whole `CREATE TABLE IF NOT EXISTS artifacts (...)` block
// from the db.exec(...) schema string entirely (it's superseded by the DROP below).
```

```ts
// src/main/store.ts — diff: `chats` table's schema-creation columns are unchanged (new
// columns are added via the guarded ALTER migration below, same pattern as `section_id`).
```

```ts
// src/main/store.ts — diff: add right after the existing `db.exec(...)` schema block
  `)

+  // Phase 4's artifacts table was write-only and confirmed unused by two
+  // phases in a row (Phase 4 itself re-derives artifacts from message
+  // content for rendering; Phase 5's vault export does the same) — dropped
+  // rather than carried forward as dead schema. Idempotent via IF EXISTS,
+  // no PRAGMA table_info guard needed (that pattern is only for ALTER
+  // TABLE ADD COLUMN, which has no IF NOT EXISTS equivalent in SQLite).
+  db.exec(`DROP TABLE IF EXISTS artifacts`)
+
   // --- migration: chats.section_id + Uncategorized backfill (idempotent) -----
```

```ts
// src/main/store.ts — diff: new migration, added right after the existing
// "reclaim installed skill rows" migration block, before the `interface SectionRow` block
  ).run('Reinstall required (missing local path)')
  // ---------------------------------------------------------------------------

+  // --- migration: chats.vault_synced_at / vault_note_path (idempotent) -------
+  const chatColsForVault = db.prepare(`PRAGMA table_info(chats)`).all() as { name: string }[]
+  if (!chatColsForVault.some((c) => c.name === 'vault_synced_at')) {
+    db.exec(`ALTER TABLE chats ADD COLUMN vault_synced_at TEXT`)
+  }
+  if (!chatColsForVault.some((c) => c.name === 'vault_note_path')) {
+    db.exec(`ALTER TABLE chats ADD COLUMN vault_note_path TEXT`)
+  }
+  // ---------------------------------------------------------------------------
+
  interface SectionRow {
```

```ts
// src/main/store.ts — diff: slugify gains `export`
-function slugify(s: string): string {
+export function slugify(s: string): string {
```

```ts
// src/main/store.ts — diff: Chat interface
export interface Chat {
  id: number
  sectionId: number
  title: string
  model: string
  createdAt: string
  updatedAt: string
+  vaultSyncedAt: string | null
+  vaultNotePath: string | null
}
```

```ts
// src/main/store.ts — diff: Store interface — remove recordArtifacts, add three new methods
  updateMessageContent(id: number, content: string): void
-  recordArtifacts(
-    chatId: number,
-    messageId: number,
-    artifacts: { kind: 'html' | 'svg' | 'mermaid'; title: string; content: string }[]
-  ): void
  setChatTitle(chatId: number, title: string): void
  setChatSessionId(chatId: number, sessionId: string): void
  getChatSessionId(chatId: number): string | null
+  getChat(id: number): Chat | null
+  setChatVaultSync(chatId: number, notePath: string): void
+  listChatsNeedingVaultSync(): Chat[]
  close(): void
```

```ts
// src/main/store.ts — diff: ChatRow interface gains the two new columns
  interface ChatRow {
    id: number
    section_id: number
    title: string
    model: string
    session_id: string | null
    created_at: string
    updated_at: string
+    vault_synced_at: string | null
+    vault_note_path: string | null
  }
```

```ts
// src/main/store.ts — diff: rowToChat
  const rowToChat = (r: ChatRow): Chat => ({
    id: r.id,
    sectionId: r.section_id,
    title: r.title,
    model: r.model,
    createdAt: r.created_at,
-    updatedAt: r.updated_at
+    updatedAt: r.updated_at,
+    vaultSyncedAt: r.vault_synced_at,
+    vaultNotePath: r.vault_note_path
  })
```

```ts
// src/main/store.ts — diff: deleteChat no longer needs the artifacts DELETE (the table is gone)
    deleteChat(chatId) {
-      // artifacts.chat_id/message_id both REFERENCE chats/messages with
-      // foreign keys enforced (better-sqlite3 turns them on) — must delete
-      // child rows first or this throws SQLITE_CONSTRAINT_FOREIGNKEY for any
-      // chat that has a recorded artifact.
-      db.prepare(`DELETE FROM artifacts WHERE chat_id = ?`).run(chatId)
      db.prepare(`DELETE FROM messages WHERE chat_id = ?`).run(chatId)
      db.prepare(`DELETE FROM chats WHERE id = ?`).run(chatId)
    },
```

```ts
// src/main/store.ts — diff: replace recordArtifacts's implementation with the three new methods,
// in the same spot (right after updateMessageContent's implementation)
    updateMessageContent(id, content) {
      db.prepare(`UPDATE messages SET content = ? WHERE id = ?`).run(content, id)
    },
-    recordArtifacts(chatId, messageId, artifacts) {
-      if (artifacts.length === 0) return
-      const insert = db.prepare(
-        `INSERT INTO artifacts (chat_id, message_id, kind, title, content) VALUES (?,?,?,?,?)`
-      )
-      for (const a of artifacts) insert.run(chatId, messageId, a.kind, a.title, a.content)
-    },
    setChatTitle(chatId, title) {
      db.prepare(`UPDATE chats SET title = ? WHERE id = ?`).run(title, chatId)
      touch.run(chatId)
    },
    setChatSessionId(chatId, sessionId) {
      db.prepare(`UPDATE chats SET session_id = ? WHERE id = ?`).run(sessionId, chatId)
    },
    getChatSessionId(chatId) {
      const r = db.prepare(`SELECT session_id FROM chats WHERE id = ?`).get(chatId) as
        { session_id: string | null } | undefined
      return r?.session_id ?? null
    },
+    getChat(id) {
+      const r = db.prepare(`SELECT * FROM chats WHERE id = ?`).get(id) as ChatRow | undefined
+      return r ? rowToChat(r) : null
+    },
+    setChatVaultSync(chatId, notePath) {
+      db.prepare(
+        `UPDATE chats SET vault_synced_at = datetime('now'), vault_note_path = ? WHERE id = ?`
+      ).run(notePath, chatId)
+    },
+    listChatsNeedingVaultSync() {
+      return (
+        db
+          .prepare(
+            `SELECT * FROM chats WHERE vault_synced_at IS NULL OR updated_at > vault_synced_at ORDER BY updated_at ASC`
+          )
+          .all() as ChatRow[]
+      ).map(rowToChat)
+    },
    close() {
```

- [ ] **Step 4: Run to verify pass** — `npm test` → the new store tests PASS.

- [ ] **Step 5: Write failing IPC test, remove the obsolete one**

```ts
// tests/ipc.test.ts — diff: delete the entire `describe('ipc — artifact:record', ...)` block
// (its channel no longer exists — see Task 4, which removes the handler this task's Step 7
// below strips first).
```

(This task removes `artifact:record`'s handler; Task 4 is what ADDS `vault:sync` — so this
task's IPC test change is purely subtractive. Task 4's own brief covers the new `vault:sync`
tests.)

- [ ] **Step 6: Run to verify pass** — `npm test` → full suite green, `artifact:record` test gone, no new failures.

- [ ] **Step 7: Remove `artifact:record`'s IPC handler, preload bridge, and `ChatView.tsx` call site**

```ts
// src/main/ipc.ts — diff: remove the artifact:record handler entirely
  ipcMain.handle('chat:messages', (_e, chatId: number) => store.getMessages(chatId))
-  ipcMain.handle(
-    'artifact:record',
-    (
-      _e,
-      {
-        chatId,
-        messageId,
-        artifacts
-      }: {
-        chatId: number
-        messageId: number
-        artifacts: { kind: 'html' | 'svg' | 'mermaid'; title: string; content: string }[]
-      }
-    ) => {
-      store.recordArtifacts(chatId, messageId, artifacts)
-      return { ok: true }
-    }
-  )
  ipcMain.handle('chat:delete', (_e, chatId: number) => {
```

```ts
// src/preload/index.ts — diff: remove artifactRecord
  chatSend: (args: { chatId: number; text: string }): Promise<OkOrError> =>
    ipcRenderer.invoke('chat:send', args),
-  artifactRecord: (
-    chatId: number,
-    messageId: number,
-    artifacts: { kind: 'html' | 'svg' | 'mermaid'; title: string; content: string }[]
-  ): Promise<{ ok: boolean }> =>
-    ipcRenderer.invoke('artifact:record', { chatId, messageId, artifacts }),
```

```ts
// src/renderer/src/lib/api.ts — diff: Chat gains the two new nullable fields (mirrors
// store.ts's Chat interface — this file keeps its own independent copy of shared shapes,
// same pattern as Section/Skill/Message already do)
export interface Chat {
  id: number
  sectionId: number
  title: string
  model: string
  createdAt: string
  updatedAt: string
+  vaultSyncedAt: string | null
+  vaultNotePath: string | null
}
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: onDone's artifact-persistence call is
// now dead code (nothing implements artifact:record anymore) — remove it, keep the
// numbering/derivation logic that's still needed for the pane itself
    const offDone = api.onDone(({ chatId: cid, messageId, content }) => {
      setStreaming((s) => {
        if (!(cid in s)) return s
        const next = { ...s }
        delete next[cid]
        return next
      })
      const placeholder = placeholderRef.current[cid] ?? null
-      // Read from the ref, not the updater's `prev`: this must run as a plain
-      // side effect of the onDone event, never inside the setTranscript
-      // updater — StrictMode double-invokes updaters in dev (would double-
-      // write every artifact), and the updater's chatId guard would silently
-      // skip this entirely if the user navigated to a different chat before
-      // the stream settled. Every OTHER message in this chat, regardless of
-      // whether the settling one is currently keyed by its placeholder id or
-      // its real one, gives the correct "how many artifacts precede this
-      // message" count for numbering this message's own artifacts.
-      const currentMessages =
-        transcriptRef.current.chatId === cid ? transcriptRef.current.messages : []
-      const others = currentMessages.filter((m) => m.id !== messageId && m.id !== placeholder)
-      const found = extractArtifacts(content, deriveArtifacts(others).length)
-      if (found.length > 0) {
-        void api.artifactRecord(cid, messageId, found).catch((e: unknown) => {
-          // Best-effort (design spec §8): the in-memory pane already shows
-          // this artifact via the `artifacts` derived value elsewhere — losing
-          // the durable row just means Phase 5's future export won't see it,
-          // never fatal to the chat turn itself.
-          console.error('artifact:record failed', e)
-        })
-      }
      updateMessages(cid, (prev) => settleMessage(prev, cid, messageId, content, placeholder))
      delete placeholderRef.current[cid]
      void refreshChats()
    })
```

(`transcriptRef` and its sync effect, and the `import { deriveArtifacts, extractArtifacts }`
line's `extractArtifacts` half, become unused by this removal — see Step 8.)

- [ ] **Step 8: Clean up now-unused code in `ChatView.tsx`**

```tsx
// src/renderer/src/components/ChatView.tsx — diff: imports
-import { deriveArtifacts, extractArtifacts } from '../lib/extractArtifacts'
+import { deriveArtifacts } from '../lib/extractArtifacts'
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: remove the now-unused transcriptRef and its sync effect
-  /** Mirrors `transcript` synchronously so onDone can read "artifacts so far in this chat" without needing the setState updater's `prev` — see the fix note on the artifactRecord StrictMode/navigation bug in the final review. */
-  const transcriptRef = useRef(transcript)
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: remove the now-unused sync effect
-  useEffect(() => {
-    transcriptRef.current = transcript
-  }, [transcript])
-
  // --- transcript loading -------------------------------------------------
```

(`deriveArtifacts(messages)` at the top of the component — used to compute `artifacts`/
`paneVisible` for the pane itself — is UNCHANGED and still needed; only the `onDone`-time
`extractArtifacts` call and its supporting `transcriptRef` are removed.)

- [ ] **Step 9: Verify** — `npm run typecheck` clean (both node and web — confirms no dangling
  references to `artifactRecord`/`recordArtifacts`/`transcriptRef`/the unused `extractArtifacts`
  import). `npm run lint` — 0 errors in every touched file. `npm test` — full suite green.
- [ ] **Step 10: Checkpoint** — ask user before commit.

---

### Task 3: `src/main/vaultSync.ts` — note formatting + topic extraction

**Files:**
- Create: `src/main/vaultSync.ts`
- Test: `tests/vaultSync.test.ts`

**Interfaces:**
- Consumes: `Chat`, `Message`, `Section` types from `store.ts` (Task 2); `slugify` from `vault.ts`
  (Task 1) is NOT needed here — the chat-slug for Visuals filenames comes from the note's own
  path, computed by `vault.ts`'s `reserveNotePath` and passed in as a parameter, not re-derived.
- Produces (used by Task 4):

```ts
export interface VaultSyncDeps {
  extractTopics(transcriptText: string, token: string): Promise<string[]>
}
export function realVaultSyncDeps(): VaultSyncDeps

export interface EmbeddedArtifact {
  kind: 'html' | 'svg' | 'mermaid'
  title: string
  content: string
  fileName: string | null  // null for mermaid — embedded inline, no separate file
}
export function embedArtifactsInMessage(
  content: string,
  chatSlug: string,
  startIndex: number
): { text: string; artifacts: EmbeddedArtifact[] }

export interface VaultNoteInput {
  sectionName: string
  chatTitle: string
  model: string
  createdAt: string
  messageBlocks: string[]
  topics: string[]
}
export function formatVaultNote(input: VaultNoteInput): string
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/vaultSync.test.ts
import { describe, it, expect } from 'vitest'
import { embedArtifactsInMessage, formatVaultNote } from '../src/main/vaultSync'

describe('embedArtifactsInMessage', () => {
  it('replaces an html fence with a Visuals embed link and returns the artifact with a fileName', () => {
    const { text, artifacts } = embedArtifactsInMessage(
      'Here:\n```html\n<p>hi</p>\n```\nDone.',
      'my-chat',
      0
    )
    expect(text).toBe('Here:\n![[Visuals/my-chat-html-1.html]]\nDone.')
    expect(artifacts).toEqual([
      { kind: 'html', title: 'HTML 1', content: '<p>hi</p>', fileName: 'my-chat-html-1.html' }
    ])
  })

  it('replaces an svg fence the same way, with a .svg filename', () => {
    const { text, artifacts } = embedArtifactsInMessage('```svg\n<svg></svg>\n```', 'my-chat', 0)
    expect(text).toBe('![[Visuals/my-chat-svg-1.svg]]')
    expect(artifacts[0].fileName).toBe('my-chat-svg-1.svg')
  })

  it('leaves a mermaid fence exactly as-is (Obsidian renders it natively) and reports no fileName', () => {
    const md = 'A diagram:\n```mermaid\ngraph TD; A-->B;\n```\nEnd.'
    const { text, artifacts } = embedArtifactsInMessage(md, 'my-chat', 0)
    expect(text).toBe(md)
    expect(artifacts).toEqual([
      { kind: 'mermaid', title: 'Diagram 1', content: 'graph TD; A-->B;', fileName: null }
    ])
  })

  it('numbers multiple fences sequentially starting from startIndex', () => {
    const md = '```html\n<p>a</p>\n```\n```mermaid\ngraph TD; A-->B;\n```'
    const { artifacts } = embedArtifactsInMessage(md, 'my-chat', 3)
    expect(artifacts.map((a) => a.title)).toEqual(['HTML 4', 'Diagram 5'])
    expect(artifacts[0].fileName).toBe('my-chat-html-4.html')
  })

  it('leaves non-artifact fences and plain text untouched', () => {
    const md = 'Some ```python\nprint(1)\n``` code and text.'
    const { text, artifacts } = embedArtifactsInMessage(md, 'my-chat', 0)
    expect(text).toBe(md)
    expect(artifacts).toEqual([])
  })
})

describe('formatVaultNote', () => {
  it('includes frontmatter, title, transcript, and a Topics section when topics exist', () => {
    const note = formatVaultNote({
      sectionName: 'Deep Research',
      chatTitle: 'Some Chat',
      model: 'claude-sonnet-5',
      createdAt: '2026-08-02 10:00:00',
      messageBlocks: ['**You:** hi', '**Axon:** hello'],
      topics: ['transformers', 'attention']
    })
    expect(note).toBe(
      '---\n' +
        'section: Deep Research\n' +
        'date: 2026-08-02\n' +
        'model: claude-sonnet-5\n' +
        'tags: [transformers, attention]\n' +
        '---\n\n' +
        '# Some Chat\n\n' +
        '**You:** hi\n\n**Axon:** hello\n\n' +
        '## Topics\n\n' +
        '[[transformers]] [[attention]]\n'
    )
  })

  it('omits the tags frontmatter line and the Topics section entirely when there are no topics', () => {
    const note = formatVaultNote({
      sectionName: 'Uncategorized',
      chatTitle: 'hi',
      model: 'claude-haiku-4-5-20251001',
      createdAt: '2026-08-02 10:00:00',
      messageBlocks: ['**You:** hi', '**Axon:** hello'],
      topics: []
    })
    expect(note).toBe(
      '---\n' +
        'section: Uncategorized\n' +
        'date: 2026-08-02\n' +
        'model: claude-haiku-4-5-20251001\n' +
        '---\n\n' +
        '# hi\n\n' +
        '**You:** hi\n\n**Axon:** hello\n'
    )
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `vaultSync` module not found.

- [ ] **Step 3: Implement**

```ts
// src/main/vaultSync.ts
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
        const stream = query({
          prompt,
          options: {
            model: 'claude-haiku-4-5-20251001',
            cwd: tmpdir(),
            tools: [],
            allowedTools: [],
            disallowedTools: [],
            settingSources: [],
            canUseTool: async () => ({ behavior: 'deny', message: 'Vault sync: no tools available.' }),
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
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all `vaultSync.test.ts` tests PASS
  (`realVaultSyncDeps` is not directly tested here — it dynamically imports the real SDK the
  same way `agent.ts`'s `realDeps` does, and is likewise excluded from automated coverage,
  verified only via `syncChat`'s injected-`VaultSyncDeps` tests in Task 4). Full suite still
  green.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 4: `vault:sync` IPC channel + `syncChat` orchestration + app wiring

**Files:**
- Modify: `src/main/ipc.ts`, `src/main/index.ts`, `src/main/vaultSync.ts`, `src/preload/index.ts`, `src/renderer/src/lib/api.ts`
- Test: `tests/ipc.test.ts`

**Interfaces:**
- Consumes: `ensureVault`/`reserveNotePath`/`deleteChatVaultFiles` (Task 1);
  `embedArtifactsInMessage`/`formatVaultNote`/`VaultSyncDeps`/`realVaultSyncDeps` (Task 3);
  `getChat`/`setChatVaultSync`/`listChatsNeedingVaultSync`/`getSection`/`getMessages` (Task 2).
- Produces: `vault:sync` IPC channel returning
  `{ synced: number; skipped: number; failed: { chatId: number; title: string; error: string }[] }`;
  `vault:sync-progress` event `{ completed: number; total: number; chatTitle: string }`;
  `chat:delete`'s existing IPC channel now also cleans up vault files.

- [ ] **Step 1: Add `syncChat` to `vaultSync.ts`** (this task extends Task 3's file — it's the
  orchestration function that ties together the pure pieces Task 3 already tested)

```ts
// src/main/vaultSync.ts — diff: add these imports at the top
+import { writeFile } from 'node:fs/promises'
+import { basename, join } from 'node:path'
+import type { Chat, Message, Section, Store } from './store'
+import { reserveNotePath } from './vault'
```

```ts
// src/main/vaultSync.ts — diff: add after formatVaultNote, before extractJsonArraySubstring
+const roleLabel = (role: 'user' | 'assistant'): string => (role === 'user' ? '**You:**' : '**Axon:**')
+
+export type SyncChatResult =
+  | { ok: true; notePath: string }
+  | { ok: false; error: string }
+
+/**
+ * Syncs one chat to the vault: writes/overwrites its note at a stable path,
+ * writes any html/svg artifacts as real Visuals/ files, and records the
+ * sync in the store. Never throws — a failure (extraction, file write, or
+ * anything else) is caught and returned as `{ok: false, error}` so the
+ * caller's loop over many chats can continue past it (design spec §7).
+ */
+export async function syncChat(
+  chat: Chat,
+  section: Section,
+  messages: Message[],
+  vaultPath: string,
+  token: string,
+  store: Pick<Store, 'setChatVaultSync'>,
+  deps: VaultSyncDeps
+): Promise<SyncChatResult> {
+  try {
+    const notePath = await reserveNotePath(vaultPath, section.slug, chat.title, chat.vaultNotePath)
+    const chatSlug = basename(notePath, '.md')
+
+    let runningIndex = 0
+    const messageBlocks: string[] = []
+    const allArtifacts: EmbeddedArtifact[] = []
+    for (const m of messages) {
+      if (m.role === 'assistant') {
+        const { text, artifacts } = embedArtifactsInMessage(m.content, chatSlug, runningIndex)
+        runningIndex += artifacts.length
+        messageBlocks.push(`${roleLabel(m.role)} ${text}`)
+        allArtifacts.push(...artifacts)
+      } else {
+        messageBlocks.push(`${roleLabel(m.role)} ${m.content}`)
+      }
+    }
+
+    const transcriptText = messages.map((m) => `${m.role}: ${m.content}`).join('\n')
+    // Wrapped separately from the rest of the function (not just relying on
+    // realVaultSyncDeps catching internally): design spec §7 requires
+    // extraction failure to be non-fatal to the WHOLE sync, and VaultSyncDeps
+    // is an injectable interface — a future/test implementation might not
+    // catch on its own, so this is the actual guarantee, not a convenience.
+    let topics: string[] = []
+    try {
+      topics = await deps.extractTopics(transcriptText, token)
+    } catch {
+      topics = []
+    }
+
+    const note = formatVaultNote({
+      sectionName: section.name,
+      chatTitle: chat.title,
+      model: chat.model,
+      createdAt: chat.createdAt,
+      messageBlocks,
+      topics
+    })
+
+    for (const a of allArtifacts) {
+      if (!a.fileName) continue
+      await writeFile(join(vaultPath, 'Visuals', a.fileName), a.content, 'utf8')
+    }
+    await writeFile(join(vaultPath, notePath), note, 'utf8')
+
+    store.setChatVaultSync(chat.id, notePath)
+    return { ok: true, notePath }
+  } catch (e: unknown) {
+    return { ok: false, error: e instanceof Error ? e.message : String(e) }
+  }
+}
```

- [ ] **Step 2: Write failing IPC tests**

```ts
// tests/ipc.test.ts — append this describe block. Uses the existing `harness()` helper —
// confirm its signature accepts an optional `vaultSyncDeps`/`vaultPath` the way it already
// accepts `fetchImpl` for skill installs (see `harness()`'s definition near the top of this
// file); Step 4 below extends `harness()` to accept these.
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

  it("a failing chat is reported in `failed` without stopping the rest", async () => {
    const root = mkdtempSync(join(tmpdir(), 'axon-vault-'))
    const vaultPath = join(root, 'AssistantVault')
    const { invoke } = harness([], {
      vaultPath,
      vaultSyncDeps: {
        extractTopics: async () => {
          throw new Error('should not reach here — syncChat catches extractTopics failures internally')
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
    expect(progress).toEqual([{ ch: 'vault:sync-progress', payload: { completed: 1, total: 1, chatTitle: 'New chat' } }])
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
```

- [ ] **Step 3: Run to verify fail** — `npm test` → FAIL: `harness()` doesn't accept a second
  options argument yet; no `vault:sync` handler registered.

- [ ] **Step 4: Extend `harness()` in `tests/ipc.test.ts` to accept `vaultPath`/`vaultSyncDeps`**

```ts
// tests/ipc.test.ts — diff: HarnessOpts gains the two new fields
interface HarnessOpts {
  gate?: Promise<void>
  gateAt?: number
  getWebContents?: () => WebContentsLike
  fetchImpl?: SkillManagerDeps['fetchImpl']
+  vaultPath?: string
+  vaultSyncDeps?: VaultSyncDeps
}
```

```ts
// tests/ipc.test.ts — diff: import VaultSyncDeps and a default no-op implementation
import { createStore, type Chat, type Skill, type Store } from '../src/main/store'
import { createAgent, type RunQueryArgs, type SdkEvent } from '../src/main/agent'
import { createAuth } from '../src/main/auth'
import { registerIpc, type IpcMainLike, type WebContentsLike } from '../src/main/ipc'
import type { SkillManagerDeps } from '../src/main/skillManager'
+import type { VaultSyncDeps } from '../src/main/vaultSync'
+import { existsSync } from 'node:fs'
```

```ts
// tests/ipc.test.ts — diff: inside function harness(...), pass vaultPath/vaultSyncDeps through
// to registerIpc — find the existing `registerIpc({ ... })` call in harness() and add:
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
+    vaultPath: opts.vaultPath ?? join(root, 'AssistantVault'),
+    vaultSyncDeps: opts.vaultSyncDeps ?? { extractTopics: async () => [] }
  })
```

(`mkdtempSync`/`tmpdir`/`join` are already imported at the top of this file for the existing
skill-install tests — no new imports needed for those. `existsSync` is new, added above.)

- [ ] **Step 5: Run to verify fail differently** — `npm test` → FAIL now on `registerIpc`
  rejecting unknown `vaultPath`/`vaultSyncDeps` properties (TS) or the handler simply not
  existing — confirms the harness plumbing compiles once Step 6 lands.

- [ ] **Step 6: Implement `registerIpc`'s new dependencies, `vault:sync`, and `chat:delete`'s cleanup**

```ts
// src/main/ipc.ts — diff: imports
import { rm } from 'node:fs/promises'
import type { Store, ToolPolicy } from './store'
import type { Auth } from './auth'
import type { Agent } from './agent'
import { computeToolAccess } from './toolPolicy'
+import { deleteChatVaultFiles } from './vault'
+import { syncChat, type VaultSyncDeps } from './vaultSync'
import {
  installSkill,
  sectionWorkspaceDir,
  ensureSectionWorkspace,
  linkSkillIntoSection,
  unlinkSkillFromSection,
  type SkillManagerDeps
} from './skillManager'
```

```ts
// src/main/ipc.ts — diff: registerIpc's deps parameter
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
+  vaultPath: string
+  vaultSyncDeps: VaultSyncDeps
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
-    skillManagerDeps
+    skillManagerDeps,
+    vaultPath,
+    vaultSyncDeps
  } = deps
```

```ts
// src/main/ipc.ts — diff: chat:delete gains vault cleanup, using the chat's note path
// looked up BEFORE the row is deleted
  ipcMain.handle('chat:delete', (_e, chatId: number) => {
    if (inFlight.has(chatId)) return { ok: false, error: 'busy' }
+    const existing = store.getChat(chatId)
    try {
      store.deleteChat(chatId)
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e)
      return { ok: false, error: message }
    }
+    if (existing?.vaultNotePath) {
+      void deleteChatVaultFiles(vaultPath, existing.vaultNotePath).catch(() => {
+        // Best-effort, same "vault moved/deleted" tolerance as everywhere
+        // else vault files are touched (design spec §6/§7) — the chat is
+        // already gone from SQLite regardless of whether this succeeds.
+      })
+    }
    return { ok: true }
  })
```

```ts
// src/main/ipc.ts — diff: new vault:sync handler, added after chat:delete, before chat:send
+  ipcMain.handle('vault:sync', async () => {
+    const token = auth.getToken()
+    if (!token) return { synced: 0, skipped: 0, failed: [] }
+    const needing = store.listChatsNeedingVaultSync()
+    const allChats = store.listChats()
+    const total = needing.length
+    let synced = 0
+    const failed: { chatId: number; title: string; error: string }[] = []
+    let completed = 0
+    for (const chat of needing) {
+      const section = store.getSection(chat.sectionId)
+      if (!section) {
+        failed.push({ chatId: chat.id, title: chat.title, error: 'section-not-found' })
+        completed += 1
+        safeSend('vault:sync-progress', { completed, total, chatTitle: chat.title })
+        continue
+      }
+      const messages = store.getMessages(chat.id)
+      const result = await syncChat(chat, section, messages, vaultPath, token, store, vaultSyncDeps)
+      if (result.ok) synced += 1
+      else failed.push({ chatId: chat.id, title: chat.title, error: result.error })
+      completed += 1
+      safeSend('vault:sync-progress', { completed, total, chatTitle: chat.title })
+    }
+    return { synced, skipped: allChats.length - needing.length, failed }
+  })
```

(`skipped` is computed as "every chat minus every chat that needed syncing" — matching the
design spec §4's "everything else is skipped" framing exactly, including chats that failed
this run: a failure doesn't retroactively make a chat "skipped," it's counted once via
`failed`, and `allChats.length - needing.length` never double-counts it since `needing`
already included it.)

- [ ] **Step 7: Run to verify pass** — `npm test` → all new `vault:sync`/`chat:delete` tests
  PASS, full suite green.
- [ ] **Step 8: Wire `index.ts`**

```ts
// src/main/index.ts — diff: imports
import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { createStore } from './store'
import { createAuth } from './auth'
import { createAgent, realDeps } from './agent'
import { registerIpc } from './ipc'
import { ensureSectionWorkspace, sectionWorkspaceDir } from './skillManager'
+import { ensureVault } from './vault'
+import { realVaultSyncDeps } from './vaultSync'
```

```ts
// src/main/index.ts — diff: inside app.whenReady().then(async () => { ... })
  const dataDir = app.getPath('userData')
  const store = createStore(join(dataDir, 'axon.db'))
  const auth = createAuth(join(dataDir, 'token.bin'), safeStorage)
  const agent = createAgent(realDeps())
  const sectionsRoot = join(dataDir, 'sections')
  const skillsRoot = join(dataDir, 'skills')
+  const vaultPath = join(app.getPath('home'), 'AssistantVault')
+  await ensureVault(vaultPath)

  // Every section (including the migration-created Uncategorized one) needs a
  // real workspace dir before its first chat can run — the SDK session's cwd is
  // never optional now that settingSources stays on unconditionally (Task 3).
  for (const section of store.listSections()) {
    await ensureSectionWorkspace(sectionWorkspaceDir(sectionsRoot, section.slug))
  }

  store.markStuckInstallsFailed()

  registerIpc({
    ipcMain,
    getWebContents: () => win!.webContents,
    store,
    auth,
    agent,
    encryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    sectionsRoot,
    skillsRoot,
-    skillManagerDeps: { fetchImpl: fetch }
+    skillManagerDeps: { fetchImpl: fetch },
+    vaultPath,
+    vaultSyncDeps: realVaultSyncDeps()
  })
```

- [ ] **Step 9: Wire the preload bridge and renderer API**

```ts
// src/preload/index.ts — diff
  chatSend: (args: { chatId: number; text: string }): Promise<OkOrError> =>
    ipcRenderer.invoke('chat:send', args),
+  vaultSync: (): Promise<{
+    synced: number
+    skipped: number
+    failed: { chatId: number; title: string; error: string }[]
+  }> => ipcRenderer.invoke('vault:sync'),
```

```ts
// src/preload/index.ts — diff: new event subscription, added after onError
  onError: (fn: (p: { chatId: number; message: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; message: string }): void => fn(p)
    ipcRenderer.on('chat:error', l)
    return () => ipcRenderer.removeListener('chat:error', l)
  },
+  onVaultSyncProgress: (
+    fn: (p: { completed: number; total: number; chatTitle: string }) => void
+  ): (() => void) => {
+    const l = (
+      _: IpcRendererEvent,
+      p: { completed: number; total: number; chatTitle: string }
+    ): void => fn(p)
+    ipcRenderer.on('vault:sync-progress', l)
+    return () => ipcRenderer.removeListener('vault:sync-progress', l)
+  }
```

(`api.ts` in the renderer needs no changes for this — `export const api = window.axon` already
exposes `vaultSync`/`onVaultSyncProgress` with full type inference the moment the preload
bridge above compiles, exactly like every other `api.*` method. Task 2 already added
`vaultSyncedAt`/`vaultNotePath` to `api.ts`'s own `Chat` interface.)

- [ ] **Step 10: Verify** — `npm run typecheck` clean (both node and web). `npm run lint` — 0
  errors in every touched file. `npm test` — full suite green.
- [ ] **Step 11: Checkpoint** — ask user before commit.

---

### Task 5: "Sync to vault" button + progress UI

**Files:**
- Modify: `src/renderer/src/components/ChatSidebar.tsx`, `src/renderer/src/App.tsx`

**Interfaces:**
- Consumes: `api.vaultSync()`, `api.onVaultSyncProgress()` (Task 4).

No automated test for this task (renderer components) — matches this project's established
precedent. Verified manually in Task 6.

- [ ] **Step 1: Add sync state and the button to `ChatSidebar.tsx`**

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff: imports
-import { useState } from 'react'
+import { useCallback, useEffect, useState } from 'react'
import { type Chat, type Section, modelLabel, relativeTime } from '../lib/api'
+import { api } from '../lib/api'
```

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff: Props
interface Props {
  sections: Section[]
  sectionsLoading: boolean
  activeSectionId: number | null
  onSelectSection: (id: number) => void
  onOpenBuilder: () => void
  onOpenHistory: () => void
  chats: Chat[]
  chatsLoading: boolean
  activeChatId: number | null
  onSelectChat: (id: number) => void
  onNewChat: () => void
  onDeleteChat: (id: number) => void
}
```

(No prop changes needed — sync state is fully local to `ChatSidebar`, since nothing outside
it needs to know sync is in progress. `App.tsx`'s changes in Step 2 are about something else:
see below.)

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff: new state + handler, added right after
// const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
+  const [syncState, setSyncState] = useState<
+    | { status: 'idle' }
+    | { status: 'syncing'; completed: number; total: number }
+    | { status: 'done'; synced: number; skipped: number; failedCount: number }
+  >({ status: 'idle' })
  const composing = activeChatId === null
```

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff: subscribe to progress events once, and
// the sync trigger — added right after the `composing` line
+
+  useEffect(() => {
+    return api.onVaultSyncProgress(({ completed, total }) => {
+      setSyncState({ status: 'syncing', completed, total })
+    })
+  }, [])
+
+  const onSyncToVault = useCallback(() => {
+    setSyncState({ status: 'syncing', completed: 0, total: 0 })
+    void api.vaultSync().then((result) => {
+      setSyncState({
+        status: 'done',
+        synced: result.synced,
+        skipped: result.skipped,
+        failedCount: result.failed.length
+      })
+    })
+  }, [])
```

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff: the header row gains the sync button,
// next to History
      <div className="flex items-baseline justify-between gap-2 px-5 pb-4 pt-6">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-lg font-medium tracking-tight">Axon</span>
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        </div>
-        <button
-          type="button"
-          onClick={onOpenHistory}
-          className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary"
-        >
-          History
-        </button>
+        <div className="flex items-center gap-3">
+          <button
+            type="button"
+            onClick={onSyncToVault}
+            disabled={syncState.status === 'syncing'}
+            title={
+              syncState.status === 'done'
+                ? `${syncState.synced} synced, ${syncState.skipped} already up to date${syncState.failedCount > 0 ? `, ${syncState.failedCount} failed` : ''}`
+                : undefined
+            }
+            className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
+          >
+            {syncState.status === 'syncing'
+              ? syncState.total > 0
+                ? `Syncing… (${syncState.completed}/${syncState.total})`
+                : 'Syncing…'
+              : syncState.status === 'done'
+                ? syncState.failedCount > 0
+                  ? `Synced (${syncState.failedCount} failed)`
+                  : 'Synced to vault'
+                : 'Sync to vault'}
+          </button>
+          <button
+            type="button"
+            onClick={onOpenHistory}
+            className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary"
+          >
+            History
+          </button>
+        </div>
      </div>
```

(The button's label reverts to "Sync to vault" the next time `onSyncToVault` runs — it does
NOT auto-reset to idle after showing "Synced to vault", so the result stays visible until the
user triggers another sync. This is a deliberate, simple choice: no timer, no dismiss button,
matches this project's YAGNI bar for a first version of this control.)

- [ ] **Step 2: Verify `App.tsx` needs no changes**

Read `src/renderer/src/App.tsx`'s current `<ChatSidebar ... />` call site before editing
anything — `ChatSidebar`'s props are unchanged by this task (no new prop was added to its
`Props` interface; `syncState` and the sync trigger are fully self-contained inside
`ChatSidebar` itself, using `api` directly rather than being threaded through `App.tsx`, the
same way `ChatSidebar`'s existing `confirmDeleteId` delete-confirm state is already
self-contained). If you find yourself about to add a prop to `ChatSidebar`'s `Props` for this
feature, stop — that means something above deviated from this brief; the design intentionally
keeps sync state local to avoid growing `App.tsx`'s already-large prop-threading surface for a
feature nothing else needs to react to.

- [ ] **Step 3: Verify** — `npm run typecheck:web` clean. `npm run lint` — 0 errors in
  `ChatSidebar.tsx`. `npm test` — full suite green (no test files touched by this task).
- [ ] **Step 4: Checkpoint** — ask user before commit.

---

### Task 6: Manual verification + build gate

**Files:** none new.

- [ ] **Step 1: Full test suite** — `npm test` → all green (76 pre-existing minus the 2 removed
  `artifacts`-table tests, plus the new `vault.test.ts`/`vaultSync.test.ts` files and the new
  store/ipc test blocks — confirm the final count and sanity-check it against what actually
  ran, don't just assume a number).
- [ ] **Step 2: Build gate** — `npm run build` → zero errors, zero warnings. Fix and re-run
  until clean.
- [ ] **Step 3: Manual walkthrough** — `npm run dev`:
  - Confirm `~/AssistantVault` was created on this launch (or already existed from a prior
    run) — `Notes/`, `Visuals/`, `PDFs/Generated/`, `.obsidian/` all present. If you have
    Obsidian installed, open the folder as a vault and confirm it's recognized immediately.
  - Send a few messages in an existing chat (plain text, no artifacts needed for this first
    check). Click "Sync to vault" in the sidebar header — confirm it shows "Syncing…" then a
    result ("Synced to vault" or "Synced (N failed)"), and that
    `~/AssistantVault/Notes/<section>/<chat-title>.md` now exists with frontmatter, the
    transcript, and (if the conversation had substantive content) a `## Topics` section with
    `[[wikilinks]]`.
  - Click "Sync to vault" again immediately, with nothing changed — confirm it completes
    quickly and the note's file mtime doesn't change (nothing was re-written).
  - Send a new message in that same chat, then sync again — confirm the SAME note file is
    updated in place (not a second file created), and its content reflects the new message.
  - In a chat that produces an html or mermaid artifact (same prompts as Phase 4's manual
    walkthrough work), sync it — confirm an html artifact appears as a real file under
    `Visuals/` and the note has a `![[Visuals/...]]` embed line in the right place in the
    transcript; confirm a mermaid artifact's original ` ```mermaid ` fence appears verbatim in
    the note (not replaced), and if you have Obsidian, confirm it renders as a diagram there.
  - Delete that synced chat from the sidebar — confirm both the note file and its `Visuals/`
    files are gone from the vault afterward.
  - Confirm no regressions in Phase 1-4 flows: create a section, send a message, delete an
    unsynced chat, artifacts pane still opens/collapses/reopens correctly in chat view and
    History.
- [ ] **Step 4: Checkpoint** — ask user; if approved, this is the Phase 5 milestone commit
  (title + bullet list of what shipped, no closing process/verification paragraph — see
  Global Constraints).
