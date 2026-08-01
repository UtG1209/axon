# Axon Phase 2 — Sections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sections — named bundles of skills + a tool policy + a default model. The sidebar becomes sections-first (rail + nested per-section chat list), a Section Builder creates them (name/icon/color/tool-policy/skills/default model), skills install from GitHub or claudemarketplaces.com URLs and load into the section's own SDK session, and the chat-only lockdown from Phase 1 becomes a per-section computed tool policy. Delete-chat ships alongside since it touches the same sidebar component.

**Architecture:** Extends Phase 1's store/agent/ipc trio with three new pieces: a pure `toolPolicy` module (policy flags → SDK tool names), a `skillManager` module (URL → downloaded, validated, symlinked skill), and `sections`/`skills`/`section_skills` tables. `agent.ts`'s four-layer lockdown becomes parameterized per section instead of hardcoded chat-only. Each section gets a real workspace directory (`userData/sections/<slug>/`) that is always the SDK session's `cwd`, so `settingSources: ['project']` can stay on unconditionally without the Phase 1 landmine (a stray `.claude/settings.json` reachable from `process.cwd()`).

**Tech Stack:** Same as Phase 1 (Electron + electron-vite, TypeScript, React 18, Tailwind CSS, better-sqlite3, @anthropic-ai/claude-agent-sdk, Vitest), plus the `tar` package for tarball extraction.

## Global Constraints

- Project root: `~/cursor/axon`. This is Phase 2 of the existing app — no new scaffold.
- **No git commits without the user's explicit approval** (standing user rule). At every commit checkpoint: stop, ask the user, commit only on "yes".
- Design spec for this phase: `docs/superpowers/specs/2026-08-01-axon-phase2-sections-design.md`. Parent product spec: `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§3–6, §11).
- Phase 1 code being extended: `src/main/store.ts`, `src/main/agent.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/main/index.ts`, `src/renderer/src/App.tsx`, `src/renderer/src/components/ChatSidebar.tsx`, `src/renderer/src/components/ChatView.tsx`, `src/renderer/src/lib/api.ts`. Read each file as it currently stands before touching it — this plan's diffs assume the real Phase 1 code (with its `inFlight` guard, `safeSend` wrapper, and ref-based streaming state in `ChatView.tsx`), not a simplified sketch.
- SDK facts confirmed against `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts` while writing this plan (cite these instead of re-deriving them):
  - `tools?: string[] | { type: 'preset'; preset: 'claude_code' }` — a `string[]` is an explicit allow-list of built-in tool names; `[]` disables all built-in tools. This confirms the per-section allow-list approach works as designed; no fallback needed.
  - `canUseTool: (toolName: string, input: Record<string, unknown>, options: {...}) => Promise<PermissionResult | null>`, where `PermissionResult` is `{ behavior: 'allow'; updatedInput?: ...; ... } | { behavior: 'deny'; message: string; ... }`.
  - `skills?: 'all' | string[]` — a dedicated option to filter which discovered skills are enabled for the session, independent of `settingSources`. Used as a fifth, explicit scoping layer alongside the section workspace's `.claude/skills` symlinks.
  - `settingSources?: SettingSource[]` where `SettingSource = 'user' | 'project' | 'local'`. Sections always pass `['project']` with `cwd` set to the section's own workspace dir (never the app's own directory), so no other project's `.claude/settings.json` is ever in scope.
  - `systemPrompt?: string | string[] | { type: 'preset'; preset: 'claude_code'; append?: string; excludeDynamicSections?: boolean }` — a section's optional `extraStartupPrompt` is sent as `{ type: 'preset', preset: 'claude_code', append: extraStartupPrompt }` so it adds to the default system prompt instead of replacing it.
- Models in picker (exact IDs, unchanged from Phase 1): Opus = `claude-opus-5`, Sonnet = `claude-sonnet-5`, Haiku = `claude-haiku-4-5-20251001`.
- Design quality bar (parent spec §12, same as Phase 1): no Inter, no template-card look, every new screen/state ships loading, empty, and error states. Reuse Phase 1's existing tokens in `theme.css` / `tailwind.config.js` (`surface`, `panel`, `line`, `primary`, `muted`, `accent`, `danger`; `font-display` / `font-body`; `2xs`–`2xl` type scale) — this phase does not introduce new tokens.
- No automated tests for renderer components in this phase either (matches Phase 1 precedent and design doc §8: UI is verified manually). All new main-process modules (`store.ts`, `toolPolicy.ts`, `agent.ts`, `skillManager.ts`, `ipc.ts`) get Vitest coverage with no live network calls.
- All main-process modules stay Electron-free and dependency-injected (Phase 1 hard rule, unchanged).

## File Structure

```
axon/
├── package.json                    add: tar
├── src/
│   ├── main/
│   │   ├── store.ts                MODIFY: sections/skills/section_skills, chats.section_id, migration
│   │   ├── toolPolicy.ts           CREATE: ToolPolicy -> {tools, disallowedTools}
│   │   ├── skillManager.ts         CREATE: URL resolve, tarball install, workspace symlinks
│   │   ├── agent.ts                MODIFY: parameterized four-layer lockdown
│   │   ├── ipc.ts                  MODIFY: section/skill/chat-delete channels, policy-aware chat:send
│   │   └── index.ts                MODIFY: sectionsRoot/skillsRoot wiring, workspace bootstrap
│   ├── preload/index.ts            MODIFY: new bridge methods
│   └── renderer/src/
│       ├── lib/api.ts              MODIFY: Section/Skill/ToolPolicy types
│       ├── App.tsx                 MODIFY: owns sections + active section
│       └── components/
│           ├── ChatSidebar.tsx     MODIFY: sections rail + nested chat list + delete chat
│           ├── ChatView.tsx        MODIFY: section-scoped model default + chat creation
│           └── SectionBuilder.tsx  CREATE: new-section modal
└── tests/
    ├── store.test.ts               MODIFY
    ├── toolPolicy.test.ts          CREATE
    ├── skillManager.test.ts        CREATE
    ├── agent.test.ts               MODIFY
    └── ipc.test.ts                 MODIFY
```

---

### Task 1: Store — sections, skills, migration, section-scoped chats, delete-chat

**Files:**
- Modify: `src/main/store.ts`
- Test: `tests/store.test.ts`

**Interfaces:**
- Produces (used by every later task):

```ts
export interface ToolPolicy { readFiles: boolean; writeFiles: boolean; runCode: boolean; web: boolean }
export interface Section {
  id: number; slug: string; name: string; icon: string; color: string
  toolPolicy: ToolPolicy; extraStartupPrompt: string; defaultModel: string
  sortOrder: number; createdAt: string
}
export interface Skill {
  id: number; slug: string; name: string; sourceUrl: string; localPath: string
  status: 'installing' | 'installed' | 'failed'; failReason: string | null; installedAt: string
}
export interface Chat { id: number; sectionId: number; title: string; model: string; createdAt: string; updatedAt: string }

// Store gains:
createSection(input: { name: string; icon: string; color: string; toolPolicy: ToolPolicy; extraStartupPrompt: string; defaultModel: string }): Section
listSections(): Section[]                          // sort_order ascending
getSection(id: number): Section | null
updateSection(id: number, patch: Partial<Omit<Section, 'id' | 'slug' | 'createdAt'>>): void
deleteSection(id: number): void

createSkill(input: { name: string; sourceUrl: string; localPath: string; slugHint: string }): Skill  // status starts 'installing'
getSkill(id: number): Skill | null
markSkillInstalled(id: number): void
markSkillFailed(id: number, reason: string): void
listSkills(): Skill[]
listSkillsForSection(sectionId: number): Skill[]
attachSkillToSection(sectionId: number, skillId: number): void
detachSkillFromSection(sectionId: number, skillId: number): void

// Store's chat methods change shape:
createChat(model: string, sectionId: number): Chat
listChats(sectionId?: number): Chat[]              // all chats when omitted, else scoped
deleteChat(chatId: number): void
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/store.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { createStore, type Store } from '../src/main/store'

let store: Store
beforeEach(() => { store = createStore(':memory:') })
afterEach(() => store.close())

describe('sections', () => {
  it('creates a section with a slug derived from its name, defaults, and increasing sort order', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const a = store.createSection({ name: 'Deep Research', icon: '🔎', color: '#5eead4', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const b = store.createSection({ name: 'Coding', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-opus-5' })
    expect(a.slug).toBe('deep-research')
    expect(b.sortOrder).toBeGreaterThan(a.sortOrder)
    expect(store.listSections().map((s) => s.id)).toEqual([a.id, b.id])
  })

  it('dedupes slugs for two sections with the same name', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const a = store.createSection({ name: 'Learn', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const b = store.createSection({ name: 'Learn', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    expect(a.slug).toBe('learn')
    expect(b.slug).toBe('learn-2')
  })

  it('updates and deletes a section', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const s = store.createSection({ name: 'Writing', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    store.updateSection(s.id, { toolPolicy: { ...policy, web: true }, name: 'Writing', icon: '', color: '#000', extraStartupPrompt: 'Be concise.', defaultModel: 'claude-sonnet-5', sortOrder: s.sortOrder })
    expect(store.getSection(s.id)!.toolPolicy.web).toBe(true)
    expect(store.getSection(s.id)!.extraStartupPrompt).toBe('Be concise.')
    store.deleteSection(s.id)
    expect(store.getSection(s.id)).toBeNull()
  })
})

describe('skills', () => {
  it('creates a skill as installing, then transitions to installed or failed', () => {
    const s = store.createSkill({ name: 'notebooklm', sourceUrl: 'https://github.com/a/b', localPath: '/tmp/skills/b', slugHint: 'b' })
    expect(s.status).toBe('installing')
    store.markSkillInstalled(s.id)
    expect(store.getSkill(s.id)!.status).toBe('installed')

    const f = store.createSkill({ name: 'broken', sourceUrl: 'https://github.com/a/c', localPath: '/tmp/skills/c', slugHint: 'c' })
    store.markSkillFailed(f.id, 'No SKILL.md found')
    expect(store.getSkill(f.id)).toEqual(expect.objectContaining({ status: 'failed', failReason: 'No SKILL.md found' }))
  })

  it('attaches and detaches skills from a section, scoping listSkillsForSection', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = store.createSection({ name: 'Coding', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const skill = store.createSkill({ name: 'superpowers', sourceUrl: 'https://github.com/a/superpowers', localPath: '/tmp/skills/superpowers', slugHint: 'superpowers' })
    store.markSkillInstalled(skill.id)
    expect(store.listSkillsForSection(section.id)).toEqual([])
    store.attachSkillToSection(section.id, skill.id)
    expect(store.listSkillsForSection(section.id).map((s) => s.id)).toEqual([skill.id])
    store.detachSkillFromSection(section.id, skill.id)
    expect(store.listSkillsForSection(section.id)).toEqual([])
  })
})

describe('section-scoped chats', () => {
  it('creates and lists chats scoped to a section', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const s1 = store.createSection({ name: 'A', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const s2 = store.createSection({ name: 'B', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const c1 = store.createChat('claude-sonnet-5', s1.id)
    store.createChat('claude-sonnet-5', s2.id)
    expect(store.listChats(s1.id).map((c) => c.id)).toEqual([c1.id])
    expect(store.listChats()).toHaveLength(2)
  })

  it('deletes a chat and its messages', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const s = store.createSection({ name: 'A', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const chat = store.createChat('claude-sonnet-5', s.id)
    store.addMessage(chat.id, 'user', 'hi')
    store.deleteChat(chat.id)
    expect(store.listChats(s.id)).toEqual([])
    expect(store.getMessages(chat.id)).toEqual([])
  })
})

describe('migration from a pre-Phase-2 database', () => {
  it('adds section_id, creates an Uncategorized section seeded from the newest chat model, and backfills legacy chats', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'axon.db')
    const legacy = new Database(file)
    legacy.exec(`
      CREATE TABLE chats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL DEFAULT 'New chat',
        model TEXT NOT NULL,
        session_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chat_id INTEGER NOT NULL REFERENCES chats(id),
        role TEXT NOT NULL CHECK (role IN ('user','assistant')),
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `)
    const legacyChatId = legacy.prepare(`INSERT INTO chats (model) VALUES ('claude-haiku-4-5-20251001')`).run().lastInsertRowid as number
    legacy.close()

    const migrated = createStore(file)
    const sections = migrated.listSections()
    expect(sections).toHaveLength(1)
    expect(sections[0].name).toBe('Uncategorized')
    expect(sections[0].defaultModel).toBe('claude-haiku-4-5-20251001')

    const chats = migrated.listChats()
    expect(chats).toHaveLength(1)
    expect(chats[0].id).toBe(legacyChatId)
    expect(chats[0].sectionId).toBe(sections[0].id)
    migrated.close()
  })

  it('is idempotent — reopening an already-migrated db does not duplicate Uncategorized', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'axon.db')
    createStore(file).close()
    const reopened = createStore(file)
    expect(reopened.listSections().filter((s) => s.slug === 'uncategorized')).toHaveLength(1)
    reopened.close()
  })

  it('a fresh database (no prior chats table) also gets Uncategorized, defaulting to sonnet', () => {
    const fresh = createStore(':memory:')
    expect(fresh.listSections()[0]).toEqual(expect.objectContaining({ name: 'Uncategorized', defaultModel: 'claude-sonnet-5' }))
    fresh.close()
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `createSection` etc. not found, `createChat`/`listChats` signature mismatches.

- [ ] **Step 3: Implement**

```ts
// src/main/store.ts
import Database from 'better-sqlite3'

export interface ToolPolicy { readFiles: boolean; writeFiles: boolean; runCode: boolean; web: boolean }
export interface Section {
  id: number; slug: string; name: string; icon: string; color: string
  toolPolicy: ToolPolicy; extraStartupPrompt: string; defaultModel: string
  sortOrder: number; createdAt: string
}
export interface Skill {
  id: number; slug: string; name: string; sourceUrl: string; localPath: string
  status: 'installing' | 'installed' | 'failed'; failReason: string | null; installedAt: string
}
export interface Chat { id: number; sectionId: number; title: string; model: string; createdAt: string; updatedAt: string }
export interface Message { id: number; chatId: number; role: 'user' | 'assistant'; content: string; createdAt: string }

export interface Store {
  createSection(input: { name: string; icon: string; color: string; toolPolicy: ToolPolicy; extraStartupPrompt: string; defaultModel: string }): Section
  listSections(): Section[]
  getSection(id: number): Section | null
  updateSection(id: number, patch: Partial<Omit<Section, 'id' | 'slug' | 'createdAt'>>): void
  deleteSection(id: number): void

  createSkill(input: { name: string; sourceUrl: string; localPath: string; slugHint: string }): Skill
  getSkill(id: number): Skill | null
  markSkillInstalled(id: number): void
  markSkillFailed(id: number, reason: string): void
  listSkills(): Skill[]
  listSkillsForSection(sectionId: number): Skill[]
  attachSkillToSection(sectionId: number, skillId: number): void
  detachSkillFromSection(sectionId: number, skillId: number): void

  createChat(model: string, sectionId: number): Chat
  listChats(sectionId?: number): Chat[]
  deleteChat(chatId: number): void
  getMessages(chatId: number): Message[]
  addMessage(chatId: number, role: 'user' | 'assistant', content: string): Message
  updateMessageContent(id: number, content: string): void
  setChatTitle(chatId: number, title: string): void
  setChatSessionId(chatId: number, sessionId: string): void
  getChatSessionId(chatId: number): string | null
  close(): void
}

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'x'
}

export function createStore(dbPath: string): Store {
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#6C6C6C',
      tool_policy TEXT NOT NULL DEFAULT '{}',
      extra_startup_prompt TEXT NOT NULL DEFAULT '',
      default_model TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      local_path TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('installing','installed','failed')),
      fail_reason TEXT,
      installed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS section_skills (
      section_id INTEGER NOT NULL REFERENCES sections(id),
      skill_id INTEGER NOT NULL REFERENCES skills(id),
      PRIMARY KEY (section_id, skill_id)
    );
    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT 'New chat',
      model TEXT NOT NULL,
      session_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL REFERENCES chats(id),
      role TEXT NOT NULL CHECK (role IN ('user','assistant')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)

  // --- migration: chats.section_id + Uncategorized backfill (idempotent) -----
  const chatCols = db.prepare(`PRAGMA table_info(chats)`).all() as { name: string }[]
  if (!chatCols.some((c) => c.name === 'section_id')) {
    db.exec(`ALTER TABLE chats ADD COLUMN section_id INTEGER REFERENCES sections(id)`)
  }
  const UNCATEGORIZED_SLUG = 'uncategorized'
  let uncategorizedId = (db.prepare(`SELECT id FROM sections WHERE slug = ?`).get(UNCATEGORIZED_SLUG) as { id: number } | undefined)?.id
  if (uncategorizedId === undefined) {
    const fallbackModel =
      (db.prepare(`SELECT model FROM chats ORDER BY updated_at DESC LIMIT 1`).get() as { model: string } | undefined)?.model ??
      'claude-sonnet-5'
    uncategorizedId = db
      .prepare(
        `INSERT INTO sections (slug, name, icon, color, tool_policy, extra_startup_prompt, default_model, sort_order) VALUES (?,?,?,?,?,?,?,?)`
      )
      .run(UNCATEGORIZED_SLUG, 'Uncategorized', '', '#6C6C6C', '{}', '', fallbackModel, 0).lastInsertRowid as number
  }
  db.prepare(`UPDATE chats SET section_id = ? WHERE section_id IS NULL`).run(uncategorizedId)
  // ---------------------------------------------------------------------------

  interface SectionRow { id: number; slug: string; name: string; icon: string; color: string; tool_policy: string; extra_startup_prompt: string; default_model: string; sort_order: number; created_at: string }
  interface SkillRow { id: number; slug: string; name: string; source_url: string; local_path: string; status: 'installing' | 'installed' | 'failed'; fail_reason: string | null; installed_at: string }
  interface ChatRow { id: number; section_id: number; title: string; model: string; session_id: string | null; created_at: string; updated_at: string }
  interface MessageRow { id: number; chat_id: number; role: 'user' | 'assistant'; content: string; created_at: string }

  const parsePolicy = (json: string): ToolPolicy => {
    const p = JSON.parse(json || '{}') as Partial<ToolPolicy>
    return { readFiles: !!p.readFiles, writeFiles: !!p.writeFiles, runCode: !!p.runCode, web: !!p.web }
  }
  const rowToSection = (r: SectionRow): Section => ({
    id: r.id, slug: r.slug, name: r.name, icon: r.icon, color: r.color,
    toolPolicy: parsePolicy(r.tool_policy), extraStartupPrompt: r.extra_startup_prompt,
    defaultModel: r.default_model, sortOrder: r.sort_order, createdAt: r.created_at
  })
  const rowToSkill = (r: SkillRow): Skill => ({
    id: r.id, slug: r.slug, name: r.name, sourceUrl: r.source_url, localPath: r.local_path,
    status: r.status, failReason: r.fail_reason, installedAt: r.installed_at
  })
  const rowToChat = (r: ChatRow): Chat => ({ id: r.id, sectionId: r.section_id, title: r.title, model: r.model, createdAt: r.created_at, updatedAt: r.updated_at })
  const rowToMsg = (r: MessageRow): Message => ({ id: r.id, chatId: r.chat_id, role: r.role, content: r.content, createdAt: r.created_at })
  const touch = db.prepare(`UPDATE chats SET updated_at = datetime('now') WHERE id = ?`)

  function uniqueSlug(table: 'sections' | 'skills', name: string): string {
    const base = slugify(name)
    let slug = base
    let n = 2
    while (db.prepare(`SELECT 1 FROM ${table} WHERE slug = ?`).get(slug)) slug = `${base}-${n++}`
    return slug
  }

  return {
    createSection(input) {
      const slug = uniqueSlug('sections', input.name)
      const maxOrder = (db.prepare(`SELECT MAX(sort_order) as m FROM sections`).get() as { m: number | null }).m
      const id = db
        .prepare(`INSERT INTO sections (slug,name,icon,color,tool_policy,extra_startup_prompt,default_model,sort_order) VALUES (?,?,?,?,?,?,?,?)`)
        .run(slug, input.name, input.icon, input.color, JSON.stringify(input.toolPolicy), input.extraStartupPrompt, input.defaultModel, (maxOrder ?? -1) + 1).lastInsertRowid as number
      return rowToSection(db.prepare(`SELECT * FROM sections WHERE id = ?`).get(id) as SectionRow)
    },
    listSections() {
      return (db.prepare(`SELECT * FROM sections ORDER BY sort_order ASC`).all() as SectionRow[]).map(rowToSection)
    },
    getSection(id) {
      const r = db.prepare(`SELECT * FROM sections WHERE id = ?`).get(id) as SectionRow | undefined
      return r ? rowToSection(r) : null
    },
    updateSection(id, patch) {
      const current = db.prepare(`SELECT * FROM sections WHERE id = ?`).get(id) as SectionRow | undefined
      if (!current) return
      const next = { ...rowToSection(current), ...patch }
      db.prepare(`UPDATE sections SET name=?, icon=?, color=?, tool_policy=?, extra_startup_prompt=?, default_model=?, sort_order=? WHERE id=?`)
        .run(next.name, next.icon, next.color, JSON.stringify(next.toolPolicy), next.extraStartupPrompt, next.defaultModel, next.sortOrder, id)
    },
    deleteSection(id) {
      db.prepare(`DELETE FROM section_skills WHERE section_id = ?`).run(id)
      db.prepare(`DELETE FROM sections WHERE id = ?`).run(id)
    },

    createSkill(input) {
      const slug = uniqueSlug('skills', input.slugHint)
      const id = db.prepare(`INSERT INTO skills (slug, name, source_url, local_path, status) VALUES (?,?,?,?, 'installing')`)
        .run(slug, input.name, input.sourceUrl, input.localPath).lastInsertRowid as number
      return rowToSkill(db.prepare(`SELECT * FROM skills WHERE id = ?`).get(id) as SkillRow)
    },
    getSkill(id) {
      const r = db.prepare(`SELECT * FROM skills WHERE id = ?`).get(id) as SkillRow | undefined
      return r ? rowToSkill(r) : null
    },
    markSkillInstalled(id) {
      db.prepare(`UPDATE skills SET status = 'installed', fail_reason = NULL WHERE id = ?`).run(id)
    },
    markSkillFailed(id, reason) {
      db.prepare(`UPDATE skills SET status = 'failed', fail_reason = ? WHERE id = ?`).run(reason, id)
    },
    listSkills() {
      return (db.prepare(`SELECT * FROM skills ORDER BY installed_at DESC`).all() as SkillRow[]).map(rowToSkill)
    },
    listSkillsForSection(sectionId) {
      return (
        db
          .prepare(`SELECT skills.* FROM skills JOIN section_skills ON section_skills.skill_id = skills.id WHERE section_skills.section_id = ?`)
          .all(sectionId) as SkillRow[]
      ).map(rowToSkill)
    },
    attachSkillToSection(sectionId, skillId) {
      db.prepare(`INSERT OR IGNORE INTO section_skills (section_id, skill_id) VALUES (?, ?)`).run(sectionId, skillId)
    },
    detachSkillFromSection(sectionId, skillId) {
      db.prepare(`DELETE FROM section_skills WHERE section_id = ? AND skill_id = ?`).run(sectionId, skillId)
    },

    createChat(model, sectionId) {
      const id = db.prepare(`INSERT INTO chats (model, section_id) VALUES (?, ?)`).run(model, sectionId).lastInsertRowid as number
      return rowToChat(db.prepare(`SELECT * FROM chats WHERE id = ?`).get(id) as ChatRow)
    },
    listChats(sectionId) {
      const rows =
        sectionId === undefined
          ? db.prepare(`SELECT * FROM chats ORDER BY updated_at DESC`).all()
          : db.prepare(`SELECT * FROM chats WHERE section_id = ? ORDER BY updated_at DESC`).all(sectionId)
      return (rows as ChatRow[]).map(rowToChat)
    },
    deleteChat(chatId) {
      db.prepare(`DELETE FROM messages WHERE chat_id = ?`).run(chatId)
      db.prepare(`DELETE FROM chats WHERE id = ?`).run(chatId)
    },
    getMessages(chatId) {
      return (db.prepare(`SELECT * FROM messages WHERE chat_id = ? ORDER BY id ASC`).all(chatId) as MessageRow[]).map(rowToMsg)
    },
    addMessage(chatId, role, content) {
      const id = db.prepare(`INSERT INTO messages (chat_id, role, content) VALUES (?,?,?)`).run(chatId, role, content).lastInsertRowid as number
      touch.run(chatId)
      return rowToMsg(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as MessageRow)
    },
    updateMessageContent(id, content) {
      db.prepare(`UPDATE messages SET content = ? WHERE id = ?`).run(content, id)
    },
    setChatTitle(chatId, title) {
      db.prepare(`UPDATE chats SET title = ? WHERE id = ?`).run(title, chatId)
      touch.run(chatId)
    },
    setChatSessionId(chatId, sessionId) {
      db.prepare(`UPDATE chats SET session_id = ? WHERE id = ?`).run(sessionId, chatId)
    },
    getChatSessionId(chatId) {
      const r = db.prepare(`SELECT session_id FROM chats WHERE id = ?`).get(chatId) as { session_id: string | null } | undefined
      return r?.session_id ?? null
    },
    close() { db.close() }
  }
}
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all store tests PASS.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 2: Tool-policy computation (pure function)

**Files:**
- Create: `src/main/toolPolicy.ts`
- Test: `tests/toolPolicy.test.ts`

**Interfaces:**
- Consumes: `ToolPolicy` (Task 1).
- Produces (used by Task 5's `ipc.ts`):

```ts
export interface ComputedToolAccess { tools: string[]; disallowedTools: string[] }
export function computeToolAccess(policy: ToolPolicy): ComputedToolAccess
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/toolPolicy.test.ts
import { describe, it, expect } from 'vitest'
import { computeToolAccess } from '../src/main/toolPolicy'

describe('computeToolAccess', () => {
  it('all flags off allows nothing — matches Phase 1\'s chat-only lockdown', () => {
    const { tools, disallowedTools } = computeToolAccess({ readFiles: false, writeFiles: false, runCode: false, web: false })
    expect(tools).toEqual([])
    expect(disallowedTools.sort()).toEqual(['Bash', 'Edit', 'Glob', 'Grep', 'Read', 'WebFetch', 'WebSearch', 'Write'].sort())
  })

  it('writeFiles implies the read tools too', () => {
    const { tools } = computeToolAccess({ readFiles: false, writeFiles: true, runCode: false, web: false })
    expect(tools.sort()).toEqual(['Edit', 'Glob', 'Grep', 'Read', 'Write'].sort())
  })

  it('flags are independent and additive, and tools/disallowedTools partition the full set', () => {
    const { tools, disallowedTools } = computeToolAccess({ readFiles: false, writeFiles: false, runCode: true, web: true })
    expect(tools.sort()).toEqual(['Bash', 'WebFetch', 'WebSearch'].sort())
    expect(disallowedTools).not.toContain('Bash')
    expect(disallowedTools).toContain('Read')
    expect([...tools, ...disallowedTools].sort()).toEqual(['Bash', 'Edit', 'Glob', 'Grep', 'Read', 'WebFetch', 'WebSearch', 'Write'].sort())
  })
})
```

- [ ] **Step 2: Run to verify fail** — FAIL: module not found.

- [ ] **Step 3: Implement**

```ts
// src/main/toolPolicy.ts
export interface ToolPolicy { readFiles: boolean; writeFiles: boolean; runCode: boolean; web: boolean }
export interface ComputedToolAccess { tools: string[]; disallowedTools: string[] }

// Kept in sync with the built-in tool names agent.ts's Phase 1 lockdown already
// enumerated (see DISALLOWED_TOOLS history in git blame). A tool the SDK adds
// later is denied by default until a policy flag explicitly names it.
const ALL_TOOLS = ['Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch'] as const

const POLICY_TOOLS: Record<keyof ToolPolicy, string[]> = {
  readFiles: ['Read', 'Glob', 'Grep'],
  writeFiles: ['Write', 'Edit', 'Read', 'Glob', 'Grep'],
  runCode: ['Bash'],
  web: ['WebFetch', 'WebSearch']
}

export function computeToolAccess(policy: ToolPolicy): ComputedToolAccess {
  const allowed = new Set<string>()
  for (const flag of Object.keys(POLICY_TOOLS) as (keyof ToolPolicy)[]) {
    if (policy[flag]) for (const t of POLICY_TOOLS[flag]) allowed.add(t)
  }
  return {
    tools: ALL_TOOLS.filter((t) => allowed.has(t)),
    disallowedTools: ALL_TOOLS.filter((t) => !allowed.has(t))
  }
}
```

- [ ] **Step 4: Run to verify pass** — all `toolPolicy` tests PASS.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 3: Agent — parameterize the four-layer lockdown per section

**Files:**
- Modify: `src/main/agent.ts`
- Test: `tests/agent.test.ts`

**Interfaces:**
- Consumes: `tools`/`disallowedTools` from Task 2's `computeToolAccess`; `cwd`, `skills`, `extraStartupPrompt` resolved by Task 5's `ipc.ts` from a `Section`.
- Produces (used by Task 5):

```ts
export interface RunQueryArgs {
  prompt: string; model: string; token: string; resume?: string
  cwd: string                  // section workspace dir — never process.cwd()
  tools: string[]               // allow-list from computeToolAccess; [] = chat-only
  disallowedTools: string[]
  skills: string[]              // skill slugs to enable; [] = none
  extraStartupPrompt: string    // '' = no addition to the default system prompt
}
export interface Agent { sendMessage(a: RunQueryArgs, h: TurnHandlers): Promise<void> }
export function createAgent(deps: AgentDeps): Agent
export function realDeps(): AgentDeps
```

`createAgent`'s internals are unchanged from Phase 1 — it forwards `args` to `deps.runQuery(args)` wholesale, so widening the argument shape needs no logic change there, only the type. Only `realDeps` (the real SDK adapter) changes.

- [ ] **Step 1: Write failing tests**

```ts
// tests/agent.test.ts
import { describe, it, expect } from 'vitest'
import { createAgent, type RunQueryArgs, type SdkEvent } from '../src/main/agent'

const baseArgs: RunQueryArgs = {
  prompt: 'hi', model: 'claude-sonnet-5', token: 't',
  cwd: '/tmp/axon-section', tools: [], disallowedTools: ['Read'], skills: [], extraStartupPrompt: ''
}

function fakeDeps(events: SdkEvent[], fail = false) {
  return {
    async *runQuery() {
      if (fail) throw new Error('spawn failed')
      for (const e of events) yield e
    }
  }
}

describe('agent', () => {
  it('streams deltas then reports done with session id', async () => {
    const agent = createAgent(fakeDeps([
      { type: 'system', subtype: 'init', session_id: 'sess-9' },
      { type: 'text_delta', text: 'Hel' },
      { type: 'text_delta', text: 'lo' },
      { type: 'result', is_error: false, result: 'Hello' }
    ]))
    const deltas: string[] = []
    let done: { text: string; sid: string } | null = null
    await agent.sendMessage(baseArgs, {
      onDelta: (t) => deltas.push(t),
      onDone: (text, sid) => { done = { text, sid } },
      onError: () => { throw new Error('should not error') }
    })
    expect(deltas).toEqual(['Hel', 'lo'])
    expect(done).toEqual({ text: 'Hello', sid: 'sess-9' })
  })

  it('reports SDK result errors via onError', async () => {
    const agent = createAgent(fakeDeps([
      { type: 'system', subtype: 'init', session_id: 's' },
      { type: 'result', is_error: true, result: 'usage limit reached' }
    ]))
    let err = ''
    await agent.sendMessage(baseArgs, { onDelta: () => {}, onDone: () => { throw new Error('no') }, onError: (m) => { err = m } })
    expect(err).toContain('usage limit')
  })

  it('reports thrown exceptions via onError', async () => {
    const agent = createAgent(fakeDeps([], true))
    let err = ''
    await agent.sendMessage(baseArgs, { onDelta: () => {}, onDone: () => {}, onError: (m) => { err = m } })
    expect(err).toContain('spawn failed')
  })

  it('forwards the computed policy, cwd, skills, and startup prompt to runQuery untouched', async () => {
    let seen: RunQueryArgs | null = null
    const agent = createAgent({
      async *runQuery(o) { seen = o; yield { type: 'result', is_error: false, result: 'ok' } }
    })
    await agent.sendMessage(
      { ...baseArgs, tools: ['Read', 'Glob'], skills: ['paper-summarizer'], extraStartupPrompt: 'Be terse.' },
      { onDelta: () => {}, onDone: () => {}, onError: () => { throw new Error('no') } }
    )
    expect(seen!.tools).toEqual(['Read', 'Glob'])
    expect(seen!.skills).toEqual(['paper-summarizer'])
    expect(seen!.cwd).toBe('/tmp/axon-section')
    expect(seen!.extraStartupPrompt).toBe('Be terse.')
  })
})
```

- [ ] **Step 2: Run to verify fail** — FAIL: `RunQueryArgs` not exported / signature mismatch.

- [ ] **Step 3: Implement**

```ts
// src/main/agent.ts
import { tmpdir } from 'node:os'

export interface TurnHandlers { onDelta(t: string): void; onDone(full: string, sessionId: string): void; onError(m: string): void }
export type SdkEvent =
  | { type: 'system'; subtype: 'init'; session_id: string }
  | { type: 'text_delta'; text: string }
  | { type: 'result'; is_error: boolean; result: string }

export interface RunQueryArgs {
  prompt: string; model: string; token: string; resume?: string
  cwd: string
  tools: string[]
  disallowedTools: string[]
  skills: string[]
  extraStartupPrompt: string
}
export interface AgentDeps { runQuery(o: RunQueryArgs): AsyncIterable<SdkEvent> }
export interface Agent { sendMessage(a: RunQueryArgs, h: TurnHandlers): Promise<void> }

export function createAgent(deps: AgentDeps): Agent {
  return {
    async sendMessage(args, h) {
      let sessionId = args.resume ?? ''
      let full = ''
      try {
        for await (const ev of deps.runQuery(args)) {
          if (ev.type === 'system' && ev.subtype === 'init') sessionId = ev.session_id
          else if (ev.type === 'text_delta') { full += ev.text; h.onDelta(ev.text) }
          else if (ev.type === 'result') {
            if (ev.is_error) return h.onError(ev.result)
            return h.onDone(full.length ? full : ev.result, sessionId)
          }
        }
        if (full.length) h.onDone(full, sessionId)
        else h.onError('stream ended unexpectedly')
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e)
        h.onError(msg)
      }
    }
  }
}

// Per-section tool policy, defence in depth (four independent layers), computed
// by toolPolicy.computeToolAccess from the section's readFiles/writeFiles/runCode/
// web flags and passed in via `tools`/`disallowedTools`:
//   1. `tools`             — explicit allow-list. `[]` disables every built-in
//                             tool (confirmed against the SDK's sdk.d.ts: `tools?:
//                             string[] | { type: 'preset', ... }`, "[] (empty
//                             array) - Disable all built-in tools").
//   2. `settingSources: ['project']` — always on (never `[]`) so `cwd`'s
//                             `.claude/skills` loads (GOTCHAS.md Phase 2 landmine).
//                             Safe because `cwd` is always a controlled per-section
//                             workspace this app creates, never the app's own dir.
//   3. `disallowedTools`    — belt-and-braces deny-list: the complement of `tools`.
//   4. `canUseTool`         — backstop; denies any tool not in the allow-list, so
//                             a permission prompt can never hang.
// `allowedTools: []` stays deliberately empty: bare entries there auto-approve a
// tool *before* `canUseTool` is consulted, which would bypass the backstop.
// `skills` is a fifth, independent scoping layer: even if a section's workspace
// ever contained an unexpected skill directory, only the slugs in `skills` are
// enabled for this session.
export function realDeps(): AgentDeps {
  return {
    async *runQuery({ prompt, model, token, resume, cwd, tools, disallowedTools, skills, extraStartupPrompt }) {
      const { query } = await import('@anthropic-ai/claude-agent-sdk')
      const env = { ...process.env }
      delete env.ANTHROPIC_API_KEY
      delete env.ANTHROPIC_AUTH_TOKEN
      delete env.CLAUDE_API_KEY
      env.CLAUDE_CODE_OAUTH_TOKEN = token
      const allowed = new Set(tools)
      const stream = query({
        prompt,
        options: {
          model,
          resume,
          includePartialMessages: true,
          cwd: cwd || tmpdir(),
          settingSources: ['project'],
          skills: skills.length ? skills : [],
          tools,
          allowedTools: [],
          disallowedTools,
          systemPrompt: extraStartupPrompt
            ? { type: 'preset', preset: 'claude_code', append: extraStartupPrompt }
            : undefined,
          canUseTool: async (toolName, input) =>
            allowed.has(toolName)
              ? { behavior: 'allow', updatedInput: input }
              : { behavior: 'deny', message: `Axon: "${toolName}" is not enabled for this section.` },
          env
        }
      })
      for await (const msg of stream) {
        if (msg.type === 'system' && msg.subtype === 'init') {
          yield { type: 'system', subtype: 'init', session_id: msg.session_id }
        } else if (msg.type === 'stream_event') {
          const ev = msg.event
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
            yield { type: 'text_delta', text: ev.delta.text }
          }
        } else if (msg.type === 'result') {
          const isError = msg.is_error === true || msg.subtype !== 'success'
          let text = ''
          if (msg.subtype === 'success') text = msg.result
          else if (msg.errors.length) text = msg.errors.join('\n')
          if (!text && isError) text = msg.subtype
          yield { type: 'result', is_error: isError, result: text }
        }
      }
    }
  }
}
```

**Note for implementer:** as in Phase 1, `realDeps` is exercised manually in Task 9 (needs a real token); unit tests cover `createAgent` only. If the live SDK's `stream_event`/`result` shapes differ from what's assumed here, fix the adapter inside `realDeps` — the `RunQueryArgs`/`SdkEvent` contracts and their tests stay unchanged.

- [ ] **Step 4: Run to verify pass** — all agent tests PASS.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 4: Skill manager — URL resolution, tarball install, workspace symlinks

**Files:**
- Create: `src/main/skillManager.ts`
- Test: `tests/skillManager.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks (standalone module).
- Produces (used by Task 5's `ipc.ts`):

```ts
export interface SkillManagerDeps { fetchImpl: typeof fetch }
export interface ParsedSkillSource { owner: string; repo: string }
export function parseGithubUrl(url: string): ParsedSkillSource | null
export function resolveSkillSource(url: string, deps: SkillManagerDeps): Promise<ParsedSkillSource>
export type InstallSkillResult = { ok: true; localPath: string } | { ok: false; reason: string }
export function installSkill(input: { name: string; sourceUrl: string; skillsRoot: string; slug: string }, deps: SkillManagerDeps): Promise<InstallSkillResult>
export function sectionWorkspaceDir(sectionsRoot: string, sectionSlug: string): string
export function ensureSectionWorkspace(sectionDir: string): Promise<void>
export function linkSkillIntoSection(sectionDir: string, skillSlug: string, skillLocalPath: string): Promise<void>
export function unlinkSkillFromSection(sectionDir: string, skillSlug: string): Promise<void>
```

- [ ] **Step 1: Add the `tar` dependency**

```bash
npm install tar
```

`tar@^7` ships its own TypeScript types (`dist/commonjs/index.d.ts`) — no `@types/tar` needed.

- [ ] **Step 2: Write failing tests**

```ts
// tests/skillManager.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as tar from 'tar'
import { parseGithubUrl, resolveSkillSource, installSkill, type SkillManagerDeps } from '../src/main/skillManager'

let workDir: string
beforeEach(() => { workDir = mkdtempSync(join(tmpdir(), 'axon-skill-')) })
afterEach(() => rmSync(workDir, { recursive: true, force: true }))

function deps(fetchImpl: SkillManagerDeps['fetchImpl']): SkillManagerDeps {
  return { fetchImpl }
}

// GitHub's tarball API wraps repo contents in a single "<owner>-<repo>-<sha>/"
// directory, which installSkill must strip. Build a real one locally so
// extraction is exercised for real — only the network fetch is mocked.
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

describe('parseGithubUrl', () => {
  it('parses owner/repo and strips a trailing .git', () => {
    expect(parseGithubUrl('https://github.com/anthropics/skills.git')).toEqual({ owner: 'anthropics', repo: 'skills' })
  })
  it('returns null for non-GitHub URLs', () => {
    expect(parseGithubUrl('https://example.com/anthropics/skills')).toBeNull()
  })
})

describe('resolveSkillSource', () => {
  it('resolves a direct GitHub URL without making any fetch', async () => {
    const source = await resolveSkillSource('https://github.com/foo/bar', deps(async () => { throw new Error('should not fetch') }))
    expect(source).toEqual({ owner: 'foo', repo: 'bar' })
  })

  it('resolves a claudemarketplaces.com URL by extracting the GitHub link from the page', async () => {
    const fetchImpl = (async () => ({
      ok: true, status: 200,
      text: async () => `<a href="https://github.com/anthropics/notebooklm-skill">repo</a>`,
      arrayBuffer: async () => new ArrayBuffer(0)
    })) as unknown as SkillManagerDeps['fetchImpl']
    const source = await resolveSkillSource('https://claudemarketplaces.com/skills/anthropics/notebooklm-skill', deps(fetchImpl))
    expect(source).toEqual({ owner: 'anthropics', repo: 'notebooklm-skill' })
  })

  it('throws for an unrecognized URL', async () => {
    await expect(resolveSkillSource('https://example.com/x', deps(async () => { throw new Error('no') }))).rejects.toThrow('Unrecognized')
  })
})

describe('installSkill', () => {
  it('downloads, extracts (stripping the wrapper dir), and validates a real skill', async () => {
    const tarball = await fakeTarball({ 'SKILL.md': '# Test Skill', 'lib.js': 'module.exports = {}' })
    const result = await installSkill(
      { name: 'Test Skill', sourceUrl: 'https://github.com/foo/bar', skillsRoot: workDir, slug: 'bar' },
      deps(fetchReturningTarball(tarball))
    )
    expect(result).toEqual({ ok: true, localPath: join(workDir, 'bar') })
    expect(existsSync(join(workDir, 'bar', 'SKILL.md'))).toBe(true)
  })

  it('fails cleanly with a reason when SKILL.md is missing, and removes the partial dir', async () => {
    const tarball = await fakeTarball({ 'readme.txt': 'no skill here' })
    const result = await installSkill(
      { name: 'Bad Skill', sourceUrl: 'https://github.com/foo/baz', skillsRoot: workDir, slug: 'baz' },
      deps(fetchReturningTarball(tarball))
    )
    expect(result).toEqual({ ok: false, reason: expect.stringContaining('SKILL.md') })
    expect(existsSync(join(workDir, 'baz'))).toBe(false)
  })

  it('fails cleanly with a reason on an HTTP error', async () => {
    const fetchImpl = (async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0), text: async () => '' })) as unknown as SkillManagerDeps['fetchImpl']
    const result = await installSkill(
      { name: 'Missing', sourceUrl: 'https://github.com/foo/missing', skillsRoot: workDir, slug: 'missing' },
      deps(fetchImpl)
    )
    expect(result.ok).toBe(false)
  })
})
```

- [ ] **Step 3: Run to verify fail** — FAIL: module not found.

- [ ] **Step 4: Implement**

```ts
// src/main/skillManager.ts
import { mkdir, rm, readdir, writeFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import * as tar from 'tar'

export interface SkillManagerDeps { fetchImpl: typeof fetch }
export interface ParsedSkillSource { owner: string; repo: string }

export function parseGithubUrl(url: string): ParsedSkillSource | null {
  const m = url.match(/github\.com\/([^/]+)\/([^/#?]+)/i)
  if (!m) return null
  return { owner: m[1], repo: m[2].replace(/\.git$/, '') }
}

export async function resolveSkillSource(url: string, deps: SkillManagerDeps): Promise<ParsedSkillSource> {
  const direct = parseGithubUrl(url)
  if (direct) return direct
  if (!/claudemarketplaces\.com/i.test(url)) throw new Error(`Unrecognized skill URL: ${url}`)
  const res = await deps.fetchImpl(url)
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`)
  const html = await res.text()
  const match = html.match(/https:\/\/github\.com\/[^\s"'<>]+/i)
  if (!match) throw new Error(`No GitHub repo link found on ${url}`)
  const resolved = parseGithubUrl(match[0])
  if (!resolved) throw new Error(`Could not parse GitHub repo from ${match[0]}`)
  return resolved
}

async function downloadAndExtract(source: ParsedSkillSource, destDir: string, deps: SkillManagerDeps): Promise<void> {
  const tarballUrl = `https://api.github.com/repos/${source.owner}/${source.repo}/tarball`
  const res = await deps.fetchImpl(tarballUrl)
  if (!res.ok) throw new Error(`GitHub tarball fetch failed (HTTP ${res.status}) for ${source.owner}/${source.repo}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await mkdir(destDir, { recursive: true })
  const tmpFile = join(destDir, '.download.tar.gz')
  await writeFile(tmpFile, buf)
  // GitHub tarballs wrap contents in one top-level "<owner>-<repo>-<sha>/" dir.
  await tar.x({ file: tmpFile, cwd: destDir, strip: 1 })
  await rm(tmpFile)
}

async function validateSkill(destDir: string): Promise<void> {
  const entries = await readdir(destDir)
  if (!entries.includes('SKILL.md')) throw new Error('No SKILL.md found at the repository root')
}

export type InstallSkillResult = { ok: true; localPath: string } | { ok: false; reason: string }

export async function installSkill(
  input: { name: string; sourceUrl: string; skillsRoot: string; slug: string },
  deps: SkillManagerDeps
): Promise<InstallSkillResult> {
  const destDir = join(input.skillsRoot, input.slug)
  try {
    const source = await resolveSkillSource(input.sourceUrl, deps)
    await downloadAndExtract(source, destDir, deps)
    await validateSkill(destDir)
    return { ok: true, localPath: destDir }
  } catch (e: unknown) {
    await rm(destDir, { recursive: true, force: true }).catch(() => {})
    const reason = e instanceof Error ? e.message : String(e)
    return { ok: false, reason }
  }
}

export function sectionWorkspaceDir(sectionsRoot: string, sectionSlug: string): string {
  return join(sectionsRoot, sectionSlug)
}

export async function ensureSectionWorkspace(sectionDir: string): Promise<void> {
  await mkdir(join(sectionDir, '.claude', 'skills'), { recursive: true })
}

export async function linkSkillIntoSection(sectionDir: string, skillSlug: string, skillLocalPath: string): Promise<void> {
  const linkPath = join(sectionDir, '.claude', 'skills', skillSlug)
  await rm(linkPath, { force: true })
  await symlink(skillLocalPath, linkPath, 'dir')
}

export async function unlinkSkillFromSection(sectionDir: string, skillSlug: string): Promise<void> {
  await rm(join(sectionDir, '.claude', 'skills', skillSlug), { force: true })
}
```

- [ ] **Step 5: Run to verify pass** — all `skillManager` tests PASS.
- [ ] **Step 6: Checkpoint** — ask user before commit.

---

### Task 5: IPC layer — sections, skills, section-scoped chats, delete-chat

**Files:**
- Modify: `src/main/ipc.ts`, `src/preload/index.ts`
- Test: `tests/ipc.test.ts`

**Interfaces:**
- Consumes: `Store` (Task 1), `computeToolAccess` (Task 2), `Agent`/`RunQueryArgs` (Task 3), `installSkill`/`sectionWorkspaceDir`/`ensureSectionWorkspace`/`linkSkillIntoSection`/`unlinkSkillFromSection`/`SkillManagerDeps` (Task 4).
- Produces: new channels alongside Phase 1's:

```
'section:create' (input)              -> Section
'section:list'                        -> Section[]
'section:update' (id, patch)          -> { ok: true }
'section:delete' (id)                 -> { ok: true }
'skill:install' ({ name, sourceUrl }) -> Skill
'skill:listForSection' (sectionId)    -> Skill[]
'skill:attach' ({ sectionId, skillId }) -> { ok: boolean; error?: string }
'skill:detach' ({ sectionId, skillId }) -> { ok: true }
'chat:create' ({ model, sectionId })  -> Chat            (was: (model))
'chat:list'   (sectionId?)            -> Chat[]           (was: no args)
'chat:delete' (chatId)                -> { ok: boolean; error?: string }
```

`chat:send` is unchanged as a channel, but its handler now resolves the chat's section, computes tool access, and passes `cwd`/`tools`/`disallowedTools`/`skills`/`extraStartupPrompt` to `agent.sendMessage` instead of nothing.

- [ ] **Step 1: Write failing tests**

```ts
// tests/ipc.test.ts (additions — keep the existing auth:status / chat:send / error-path
// tests from Phase 1, updating every chat:create / chat:send call site to the new
// section-scoped signatures)
import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, mkdirSync, existsSync, readlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore, type Store } from '../src/main/store'
import { createAgent, type RunQueryArgs } from '../src/main/agent'
import { createAuth } from '../src/main/auth'
import { registerIpc, type IpcMainLike, type WebContentsLike } from '../src/main/ipc'
import type { SkillManagerDeps } from '../src/main/skillManager'

const fakeSS = {
  encryptString: (s: string) => Buffer.from(Buffer.from(s).toString('base64')),
  decryptString: (b: Buffer) => Buffer.from(b.toString(), 'base64').toString(),
  isEncryptionAvailable: () => true
}

function harness(events: unknown[], fetchImpl?: SkillManagerDeps['fetchImpl']) {
  const handlers = new Map<string, (...a: unknown[]) => unknown>()
  const sent: Array<{ ch: string; payload: unknown }> = []
  const ipcMain: IpcMainLike = { handle: (ch, fn) => handlers.set(ch, fn as never) }
  const wc: WebContentsLike = { send: (ch, payload) => sent.push({ ch, payload }) }
  const store: Store = createStore(':memory:')
  const auth = createAuth(join(mkdtempSync(join(tmpdir(), 'axon-')), 't.bin'), fakeSS)
  auth.saveToken('sk-test')
  let seenRunQueryArgs: RunQueryArgs | null = null
  const agent = createAgent({
    async *runQuery(o) {
      seenRunQueryArgs = o
      for (const e of events as never[]) yield e
    }
  })
  const root = mkdtempSync(join(tmpdir(), 'axon-root-'))
  registerIpc({
    ipcMain, getWebContents: () => wc, store, auth, agent,
    encryptionAvailable: () => true,
    sectionsRoot: join(root, 'sections'),
    skillsRoot: join(root, 'skills'),
    skillManagerDeps: { fetchImpl: fetchImpl ?? (async () => { throw new Error('no network in tests') }) }
  })
  const invoke = (ch: string, ...a: unknown[]) => handlers.get(ch)!({}, ...a)
  return { invoke, sent, store, root, getSeenRunQueryArgs: () => seenRunQueryArgs }
}

describe('ipc — sections', () => {
  it('section:create makes a section row and its workspace dir', async () => {
    const { invoke, root } = harness([])
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = await invoke('section:create', { name: 'Coding', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    expect(existsSync(join(root, 'sections', 'coding', '.claude', 'skills'))).toBe(true)
    expect((await invoke('section:list')) as unknown[]).toEqual(expect.arrayContaining([expect.objectContaining({ id: section.id })]))
  })
})

describe('ipc — chat:create / chat:list are section-scoped', () => {
  it('creates a chat under a section and lists it back scoped', async () => {
    const { invoke } = harness([])
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = await invoke('section:create', { name: 'Learn', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    const scoped = await invoke('chat:list', section.id)
    expect(scoped.map((c: { id: number }) => c.id)).toEqual([chat.id])
  })
})

describe('ipc — chat:delete', () => {
  it('removes the chat', async () => {
    const { invoke } = harness([])
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = await invoke('section:create', { name: 'Learn', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    const res = await invoke('chat:delete', chat.id)
    expect(res.ok).toBe(true)
    expect((await invoke('chat:list', section.id))).toEqual([])
  })
})

describe('ipc — chat:send resolves the section\'s tool policy, cwd, and skills', () => {
  it('a runCode section passes Bash through to the agent, scoped to its own workspace', async () => {
    const { invoke, root, getSeenRunQueryArgs } = harness([
      { type: 'system', subtype: 'init', session_id: 's1' },
      { type: 'result', is_error: false, result: 'ok' }
    ])
    const policy = { readFiles: false, writeFiles: false, runCode: true, web: false }
    const section = await invoke('section:create', { name: 'Coding', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: 'Be terse.', defaultModel: 'claude-sonnet-5' })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('chat:send', { chatId: chat.id, text: 'run ls' })
    const seen = getSeenRunQueryArgs()!
    expect(seen.tools).toEqual(['Bash'])
    expect(seen.cwd).toBe(join(root, 'sections', 'coding'))
    expect(seen.extraStartupPrompt).toBe('Be terse.')
  })
})

describe('ipc — skill install + attach symlinks into the section workspace', () => {
  it('attach creates a symlink pointing at the shared skill install', async () => {
    // A minimal successful fetchImpl is exercised in skillManager.test.ts; here we
    // only need attach's filesystem effect, so install a skill directly via the
    // store the way a successful skill:install handler would have left it.
    const { invoke, store, root } = harness([])
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = await invoke('section:create', { name: 'Coding', icon: '', color: '#000', toolPolicy: policy, extraStartupPrompt: '', defaultModel: 'claude-sonnet-5' })
    const skillLocalPath = join(root, 'skills', 'superpowers')
    const skill = store.createSkill({ name: 'superpowers', sourceUrl: 'https://github.com/a/superpowers', localPath: skillLocalPath, slugHint: 'superpowers' })
    store.markSkillInstalled(skill.id)
    mkdirSync(skillLocalPath, { recursive: true })

    const res = await invoke('skill:attach', { sectionId: section.id, skillId: skill.id })
    expect(res.ok).toBe(true)
    const linkPath = join(root, 'sections', 'coding', '.claude', 'skills', 'superpowers')
    expect(readlinkSync(linkPath)).toBe(skillLocalPath)
  })
})
```

- [ ] **Step 2: Run to verify fail** — FAIL: new channels / `registerIpc` deps not found.

- [ ] **Step 3: Implement `ipc.ts`**

```ts
// src/main/ipc.ts
import { rm } from 'node:fs/promises'
import type { Store, ToolPolicy } from './store'
import type { Auth } from './auth'
import type { Agent } from './agent'
import { computeToolAccess } from './toolPolicy'
import {
  installSkill,
  sectionWorkspaceDir,
  ensureSectionWorkspace,
  linkSkillIntoSection,
  unlinkSkillFromSection,
  type SkillManagerDeps
} from './skillManager'

export interface IpcMainLike {
  handle<Args extends unknown[]>(channel: string, fn: (event: unknown, ...args: Args) => unknown): void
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
}): void {
  const { ipcMain, getWebContents, store, auth, agent, encryptionAvailable, sectionsRoot, skillsRoot, skillManagerDeps } = deps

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
      const message = e instanceof Error ? e.message : String(e)
      return { ok: false, error: message }
    }
  })
  ipcMain.handle('auth:clear', () => {
    auth.clearToken()
    return { ok: true }
  })

  ipcMain.handle('section:create', async (_e, input: { name: string; icon: string; color: string; toolPolicy: ToolPolicy; extraStartupPrompt: string; defaultModel: string }) => {
    const section = store.createSection(input)
    await ensureSectionWorkspace(sectionWorkspaceDir(sectionsRoot, section.slug))
    return section
  })
  ipcMain.handle('section:list', () => store.listSections())
  ipcMain.handle('section:update', (_e, id: number, patch: Parameters<Store['updateSection']>[1]) => {
    store.updateSection(id, patch)
    return { ok: true }
  })
  ipcMain.handle('section:delete', async (_e, id: number) => {
    const section = store.getSection(id)
    store.deleteSection(id)
    if (section) await rm(sectionWorkspaceDir(sectionsRoot, section.slug), { recursive: true, force: true })
    return { ok: true }
  })

  ipcMain.handle('skill:install', async (_e, { name, sourceUrl }: { name: string; sourceUrl: string }) => {
    const slugHint = name || sourceUrl
    // localPath is deterministic ahead of the download (skillsRoot/<slug>), so it
    // can be recorded at creation instead of needing a later "set path" step.
    const created = store.createSkill({ name, sourceUrl, localPath: '', slugHint })
    const result = await installSkill({ name, sourceUrl, skillsRoot, slug: created.slug }, skillManagerDeps)
    if (result.ok) store.markSkillInstalled(created.id)
    else store.markSkillFailed(created.id, result.reason)
    return store.getSkill(created.id)
  })
  ipcMain.handle('skill:listForSection', (_e, sectionId: number) => store.listSkillsForSection(sectionId))
  ipcMain.handle('skill:attach', async (_e, { sectionId, skillId }: { sectionId: number; skillId: number }) => {
    const section = store.getSection(sectionId)
    const skill = store.getSkill(skillId)
    if (!section || !skill || skill.status !== 'installed') return { ok: false, error: 'not-installable' }
    store.attachSkillToSection(sectionId, skillId)
    await linkSkillIntoSection(sectionWorkspaceDir(sectionsRoot, section.slug), skill.slug, skill.localPath)
    return { ok: true }
  })
  ipcMain.handle('skill:detach', async (_e, { sectionId, skillId }: { sectionId: number; skillId: number }) => {
    const section = store.getSection(sectionId)
    const skill = store.getSkill(skillId)
    store.detachSkillFromSection(sectionId, skillId)
    if (section && skill) await unlinkSkillFromSection(sectionWorkspaceDir(sectionsRoot, section.slug), skill.slug)
    return { ok: true }
  })

  ipcMain.handle('chat:create', (_e, { model, sectionId }: { model: string; sectionId: number }) => store.createChat(model, sectionId))
  ipcMain.handle('chat:list', (_e, sectionId?: number) => store.listChats(sectionId))
  ipcMain.handle('chat:messages', (_e, chatId: number) => store.getMessages(chatId))
  ipcMain.handle('chat:delete', (_e, chatId: number) => {
    if (inFlight.has(chatId)) return { ok: false, error: 'busy' }
    store.deleteChat(chatId)
    return { ok: true }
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
    const skills = store.listSkillsForSection(section.id).filter((s) => s.status === 'installed').map((s) => s.slug)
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
            extraStartupPrompt: section.extraStartupPrompt
          },
          {
            onDelta: (t) => {
              acc += t
              store.updateMessageContent(assistant.id, acc)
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
          const message = e instanceof Error ? e.message : String(e)
          safeSend('chat:error', { chatId, message })
          finish({ ok: false, error: message })
        })
    })
  })
}
```

- [ ] **Step 4: Implement the preload bridge**

```ts
// src/preload/index.ts
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

interface ToolPolicyInput { readFiles: boolean; writeFiles: boolean; runCode: boolean; web: boolean }
interface SectionInput { name: string; icon: string; color: string; toolPolicy: ToolPolicyInput; extraStartupPrompt: string; defaultModel: string }

const api = {
  authStatus: () => ipcRenderer.invoke('auth:status'),
  authSave: (token: string) => ipcRenderer.invoke('auth:save', token),
  authClear: () => ipcRenderer.invoke('auth:clear'),

  sectionCreate: (input: SectionInput) => ipcRenderer.invoke('section:create', input),
  sectionList: () => ipcRenderer.invoke('section:list'),
  sectionUpdate: (id: number, patch: Partial<SectionInput & { sortOrder: number }>) => ipcRenderer.invoke('section:update', id, patch),
  sectionDelete: (id: number) => ipcRenderer.invoke('section:delete', id),

  skillInstall: (input: { name: string; sourceUrl: string }) => ipcRenderer.invoke('skill:install', input),
  skillListForSection: (sectionId: number) => ipcRenderer.invoke('skill:listForSection', sectionId),
  skillAttach: (sectionId: number, skillId: number) => ipcRenderer.invoke('skill:attach', { sectionId, skillId }),
  skillDetach: (sectionId: number, skillId: number) => ipcRenderer.invoke('skill:detach', { sectionId, skillId }),

  chatCreate: (model: string, sectionId: number) => ipcRenderer.invoke('chat:create', { model, sectionId }),
  chatList: (sectionId?: number) => ipcRenderer.invoke('chat:list', sectionId),
  chatMessages: (chatId: number) => ipcRenderer.invoke('chat:messages', chatId),
  chatDelete: (chatId: number) => ipcRenderer.invoke('chat:delete', chatId),
  chatSend: (args: { chatId: number; text: string }) => ipcRenderer.invoke('chat:send', args),

  onDelta: (fn: (p: { chatId: number; messageId: number; text: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; messageId: number; text: string }): void => fn(p)
    ipcRenderer.on('chat:delta', l)
    return () => ipcRenderer.removeListener('chat:delta', l)
  },
  onDone: (fn: (p: { chatId: number; messageId: number; content: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; messageId: number; content: string }): void => fn(p)
    ipcRenderer.on('chat:done', l)
    return () => ipcRenderer.removeListener('chat:done', l)
  },
  onError: (fn: (p: { chatId: number; message: string }) => void): (() => void) => {
    const l = (_: IpcRendererEvent, p: { chatId: number; message: string }): void => fn(p)
    ipcRenderer.on('chat:error', l)
    return () => ipcRenderer.removeListener('chat:error', l)
  }
}
contextBridge.exposeInMainWorld('axon', api)
export type AxonApi = typeof api
```

`src/preload/index.d.ts` needs no change — it already re-exports `AxonApi` inferred from `api`.

- [ ] **Step 5: Run to verify pass** — `npm test` → all `ipc` tests PASS (preload stays untested; it's a thin bridge, per Phase 1 precedent).
- [ ] **Step 6: Checkpoint** — ask user before commit.

---

### Task 6: Main process wiring — sectionsRoot/skillsRoot, workspace bootstrap

**Files:**
- Modify: `src/main/index.ts`

**Interfaces:**
- Consumes: `registerIpc`'s widened deps (Task 5), `ensureSectionWorkspace`/`sectionWorkspaceDir` (Task 4).

- [ ] **Step 1: Implement**

```ts
// src/main/index.ts
import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { createStore } from './store'
import { createAuth } from './auth'
import { createAgent, realDeps } from './agent'
import { registerIpc } from './ipc'
import { ensureSectionWorkspace, sectionWorkspaceDir } from './skillManager'

let win: BrowserWindow | null = null

function createWindow(): void {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'Axon',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (e) => e.preventDefault())

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.electron')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const dataDir = app.getPath('userData')
  const store = createStore(join(dataDir, 'axon.db'))
  const auth = createAuth(join(dataDir, 'token.bin'), safeStorage)
  const agent = createAgent(realDeps())
  const sectionsRoot = join(dataDir, 'sections')
  const skillsRoot = join(dataDir, 'skills')

  // Every section (including the migration-created Uncategorized one) needs a
  // real workspace dir before its first chat can run — the SDK session's cwd is
  // never optional now that settingSources stays on unconditionally (Task 3).
  for (const section of store.listSections()) {
    await ensureSectionWorkspace(sectionWorkspaceDir(sectionsRoot, section.slug))
  }

  registerIpc({
    ipcMain,
    getWebContents: () => win!.webContents,
    store,
    auth,
    agent,
    encryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    sectionsRoot,
    skillsRoot,
    skillManagerDeps: { fetchImpl: fetch }
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
```

- [ ] **Step 2: Verify** — `npm run dev` → window opens (renderer still Phase 1 UI; updated in Tasks 7–8). `npm test` still green. `npm run typecheck` clean.
- [ ] **Step 3: Checkpoint** — ask user before commit.

---

### Task 7: Renderer — sections rail, nested chat list, delete-chat

**Files:**
- Modify: `src/renderer/src/lib/api.ts`, `src/renderer/src/App.tsx`, `src/renderer/src/components/ChatSidebar.tsx`

**Interfaces:**
- Consumes: `window.axon`'s new methods (Task 5).
- No automated tests (renderer components are verified manually, per Global Constraints).

- [ ] **Step 1: Extend `lib/api.ts`**

```ts
// src/renderer/src/lib/api.ts — additions (keep existing Chat/Message/ModelOption/MODELS/DEFAULT_MODEL/modelLabel/relativeTime as-is, extend Chat)
export interface ToolPolicy { readFiles: boolean; writeFiles: boolean; runCode: boolean; web: boolean }
export const EMPTY_TOOL_POLICY: ToolPolicy = { readFiles: false, writeFiles: false, runCode: false, web: false }

export interface Section {
  id: number
  slug: string
  name: string
  icon: string
  color: string
  toolPolicy: ToolPolicy
  extraStartupPrompt: string
  defaultModel: string
  sortOrder: number
  createdAt: string
}

export interface Skill {
  id: number
  slug: string
  name: string
  sourceUrl: string
  localPath: string
  status: 'installing' | 'installed' | 'failed'
  failReason: string | null
  installedAt: string
}

export interface Chat {
  id: number
  sectionId: number
  title: string
  model: string
  createdAt: string
  updatedAt: string
}
```

(`Chat` replaces the Phase 1 version in place — it only gains `sectionId`.)

- [ ] **Step 2: Rewrite `App.tsx`**

```tsx
// src/renderer/src/App.tsx
import { useCallback, useEffect, useState } from 'react'
import { AuthSetup } from './components/AuthSetup'
import { ChatSidebar } from './components/ChatSidebar'
import { ChatView } from './components/ChatView'
import { SectionBuilder } from './components/SectionBuilder'
import { api, type Chat, type Section } from './lib/api'

function App(): React.JSX.Element {
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [sections, setSections] = useState<Section[]>([])
  const [sectionsLoading, setSectionsLoading] = useState(true)
  const [activeSectionId, setActiveSectionId] = useState<number | null>(null)
  const [activeChatId, setActiveChatId] = useState<number | null>(null)
  const [chats, setChats] = useState<Chat[]>([])
  const [chatsLoading, setChatsLoading] = useState(true)
  const [builderOpen, setBuilderOpen] = useState(false)

  const refreshSections = useCallback(async (): Promise<Section[]> => {
    const list = await api.sectionList()
    setSections(list)
    setSectionsLoading(false)
    return list
  }, [])

  const refreshChats = useCallback(async (sectionId: number) => {
    setChatsLoading(true)
    const list = await api.chatList(sectionId)
    setChats(list)
    setChatsLoading(false)
  }, [])

  useEffect(() => {
    let alive = true
    api.authStatus().then(async (s) => {
      if (!alive) return
      setAuthed(s.hasToken)
      if (s.hasToken) {
        const list = await refreshSections()
        if (alive && list.length > 0) setActiveSectionId(list[0].id)
      }
    })
    return () => {
      alive = false
    }
  }, [refreshSections])

  useEffect(() => {
    if (activeSectionId !== null) void refreshChats(activeSectionId)
  }, [activeSectionId, refreshChats])

  const onAuthed = useCallback(async () => {
    setAuthed(true)
    const list = await refreshSections()
    if (list.length > 0) setActiveSectionId(list[0].id)
  }, [refreshSections])

  const onSectionCreated = useCallback(
    async (section: Section) => {
      await refreshSections()
      setActiveSectionId(section.id)
      setActiveChatId(null)
      setBuilderOpen(false)
    },
    [refreshSections]
  )

  const onDeleteChat = useCallback(
    async (chatId: number) => {
      const res = await api.chatDelete(chatId)
      if (!res.ok) return
      if (activeChatId === chatId) setActiveChatId(null)
      if (activeSectionId !== null) void refreshChats(activeSectionId)
    },
    [activeChatId, activeSectionId, refreshChats]
  )

  if (authed === null) {
    return (
      <div className="grid h-screen place-items-center bg-surface">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-xl font-medium tracking-tight text-primary">Axon</span>
          <span className="axon-node-pulse h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        </div>
      </div>
    )
  }

  if (!authed) return <AuthSetup onDone={onAuthed} />

  const activeSection = sections.find((s) => s.id === activeSectionId) ?? null

  return (
    <div className="flex h-screen bg-surface font-body text-primary">
      <ChatSidebar
        sections={sections}
        sectionsLoading={sectionsLoading}
        activeSectionId={activeSectionId}
        onSelectSection={(id) => {
          setActiveSectionId(id)
          setActiveChatId(null)
        }}
        onOpenBuilder={() => setBuilderOpen(true)}
        chats={chats}
        chatsLoading={chatsLoading}
        activeChatId={activeChatId}
        onSelectChat={setActiveChatId}
        onNewChat={() => setActiveChatId(null)}
        onDeleteChat={onDeleteChat}
      />
      {activeSection ? (
        // Remounts on section switch: ChatView keeps per-chat draft/stream state in
        // refs keyed by chat id, and "new chat" drafts are keyed by 0/negative
        // placeholder ids that are only unique within one section's session.
        <ChatView
          key={activeSection.id}
          section={activeSection}
          chatId={activeChatId}
          chat={chats.find((c) => c.id === activeChatId) ?? null}
          onChatCreated={setActiveChatId}
          refreshChats={() => refreshChats(activeSection.id)}
        />
      ) : (
        <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
          {sectionsLoading ? 'Loading…' : 'Create a section to start chatting.'}
        </div>
      )}
      {builderOpen && <SectionBuilder onClose={() => setBuilderOpen(false)} onCreated={onSectionCreated} />}
    </div>
  )
}

export default App
```

- [ ] **Step 3: Rewrite `ChatSidebar.tsx`**

```tsx
// src/renderer/src/components/ChatSidebar.tsx
import { useState } from 'react'
import { type Chat, type Section, modelLabel, relativeTime } from '../lib/api'

interface Props {
  sections: Section[]
  sectionsLoading: boolean
  activeSectionId: number | null
  onSelectSection: (id: number) => void
  onOpenBuilder: () => void
  chats: Chat[]
  chatsLoading: boolean
  activeChatId: number | null
  onSelectChat: (id: number) => void
  onNewChat: () => void
  onDeleteChat: (id: number) => void
}

/**
 * Fixed 260px rail, two levels: a sections list up top, and the active
 * section's chat list beneath it (nested, not a separate History screen —
 * History doesn't ship until Phase 3).
 */
export function ChatSidebar({
  sections,
  sectionsLoading,
  activeSectionId,
  onSelectSection,
  onOpenBuilder,
  chats,
  chatsLoading,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat
}: Props): React.JSX.Element {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const composing = activeChatId === null

  return (
    <aside className="flex h-screen w-[260px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex items-baseline gap-2 px-5 pb-4 pt-6">
        <span className="font-display text-lg font-medium tracking-tight">Axon</span>
        <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
      </div>

      <nav aria-label="Sections" className="shrink-0 px-3">
        <div className="flex items-center justify-between px-2 pb-1.5">
          <h2 className="font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">Sections</h2>
          <button type="button" onClick={onOpenBuilder} aria-label="New section" className="font-display text-base leading-none text-accent hover:opacity-80">
            +
          </button>
        </div>

        {sectionsLoading ? (
          <ul className="space-y-1 px-2 pb-2" aria-hidden="true">
            {[0, 1].map((i) => (
              <li key={i} className="h-4 rounded bg-line/60" style={{ opacity: 1 - i * 0.3 }} />
            ))}
          </ul>
        ) : sections.length === 0 ? (
          <p className="px-2 pb-2 text-sm text-muted">No sections yet — create one.</p>
        ) : (
          <ul className="space-y-0.5 pb-2">
            {sections.map((s) => {
              const active = s.id === activeSectionId
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onSelectSection(s.id)}
                    aria-current={active ? 'true' : undefined}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-base transition-colors ${
                      active ? 'bg-surface text-primary' : 'text-muted hover:bg-surface/50 hover:text-primary'
                    }`}
                  >
                    <span className="w-4 shrink-0 text-center" aria-hidden="true">{s.icon || '·'}</span>
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </nav>

      <div className="border-t border-line px-3 pt-3">
        <button
          type="button"
          onClick={onNewChat}
          disabled={activeSectionId === null}
          className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-base transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            composing ? 'border-accent/25 bg-accent/[0.06] text-primary' : 'border-line text-muted hover:bg-surface/60 hover:text-primary'
          }`}
        >
          <span className="font-display text-lg leading-none text-accent" aria-hidden="true">+</span>
          New chat
        </button>
      </div>

      <nav aria-label="Chats" className="mt-3 min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {chatsLoading ? (
          <ul className="space-y-1 px-2" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-4 rounded bg-line/60" style={{ opacity: 1 - i * 0.3 }} />
            ))}
          </ul>
        ) : chats.length === 0 ? (
          <p className="px-2 pt-1 text-sm text-muted">No chats yet — start one.</p>
        ) : (
          <ul className="space-y-0.5">
            {chats.map((chat) => {
              const active = chat.id === activeChatId
              const confirming = confirmDeleteId === chat.id
              return (
                <li key={chat.id}>
                  <div className={`group relative flex w-full items-center gap-2 rounded-md py-1.5 pl-3 pr-2 transition-colors ${active ? 'bg-surface text-primary' : 'text-muted hover:bg-surface/50'}`}>
                    {active && <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-accent" aria-hidden="true" />}
                    <button
                      type="button"
                      onClick={() => onSelectChat(chat.id)}
                      aria-current={active ? 'true' : undefined}
                      title={`${chat.title} · ${modelLabel(chat.model)}`}
                      className="min-w-0 flex-1 truncate text-left text-base group-hover:text-primary"
                    >
                      {chat.title}
                    </button>
                    {confirming ? (
                      <span className="flex shrink-0 items-center gap-1.5 font-display text-2xs">
                        <button type="button" onClick={() => { setConfirmDeleteId(null); onDeleteChat(chat.id) }} className="text-danger hover:opacity-80">
                          Delete
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} className="text-muted hover:text-primary">
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <>
                        <span className="shrink-0 font-display text-2xs tabular-nums text-muted group-hover:hidden">{relativeTime(chat.updatedAt)}</span>
                        <button type="button" onClick={() => setConfirmDeleteId(chat.id)} aria-label="Delete chat" className="hidden shrink-0 text-sm text-muted hover:text-danger group-hover:block">
                          ✕
                        </button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </nav>
    </aside>
  )
}
```

- [ ] **Step 4: Verify manually** — `npm run dev`: sections list shows "No sections yet"; new section flow deferred to Task 8's builder. `npm run typecheck` clean (expect it to fail until Task 8 adds `SectionBuilder` and updates `ChatView` — run it again at the end of Task 8, not this task).
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 8: Renderer — Section Builder + `ChatView` section-awareness

**Files:**
- Create: `src/renderer/src/components/SectionBuilder.tsx`
- Modify: `src/renderer/src/components/ChatView.tsx`

**Interfaces:**
- Consumes: `Section`, `Skill`, `ToolPolicy`, `EMPTY_TOOL_POLICY` (Task 7's `lib/api.ts`); `api.sectionCreate`, `api.skillInstall`, `api.skillAttach`, `api.chatCreate` (Task 5).

- [ ] **Step 1: Create `SectionBuilder.tsx`**

```tsx
// src/renderer/src/components/SectionBuilder.tsx
import { useRef, useState } from 'react'
import { api, DEFAULT_MODEL, EMPTY_TOOL_POLICY, type Section, type ToolPolicy } from '../lib/api'
import { ModelPicker } from './ModelPicker'

interface StagedSkill {
  key: number
  name: string
  sourceUrl: string
  status: 'pending' | 'installing' | 'installed' | 'failed'
  reason?: string
}

interface Props {
  onClose: () => void
  onCreated: (section: Section) => void
}

const POLICY_FIELDS: Array<{ key: keyof ToolPolicy; label: string; hint: string }> = [
  { key: 'readFiles', label: 'Read files', hint: 'Read, Glob, Grep' },
  { key: 'writeFiles', label: 'Write files', hint: 'Write, Edit (includes read)' },
  { key: 'runCode', label: 'Run code', hint: 'Bash — same reach as Claude Code locally' },
  { key: 'web', label: 'Web', hint: 'WebFetch, WebSearch' }
]

export function SectionBuilder({ onClose, onCreated }: Props): React.JSX.Element {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('')
  const [color, setColor] = useState('#5eead4')
  const [defaultModel, setDefaultModel] = useState(DEFAULT_MODEL)
  const [toolPolicy, setToolPolicy] = useState<ToolPolicy>(EMPTY_TOOL_POLICY)
  const [extraStartupPrompt, setExtraStartupPrompt] = useState('')
  const [skillUrl, setSkillUrl] = useState('')
  const [staged, setStaged] = useState<StagedSkill[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nextKeyRef = useRef(0)

  function addSkillUrl(): void {
    const url = skillUrl.trim()
    if (!url) return
    setStaged((s) => [...s, { key: nextKeyRef.current++, name: url.split('/').filter(Boolean).pop() || url, sourceUrl: url, status: 'pending' }])
    setSkillUrl('')
  }

  function removeStaged(key: number): void {
    setStaged((s) => s.filter((row) => row.key !== key))
  }

  async function create(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || saving) return
    setSaving(true)
    setError(null)
    try {
      const section = await api.sectionCreate({
        name: trimmed,
        icon: icon.trim(),
        color,
        toolPolicy,
        extraStartupPrompt: extraStartupPrompt.trim(),
        defaultModel
      })

      for (const row of staged) {
        setStaged((s) => s.map((r) => (r.key === row.key ? { ...r, status: 'installing' } : r)))
        const skill = await api.skillInstall({ name: row.name, sourceUrl: row.sourceUrl })
        if (skill.status === 'installed') await api.skillAttach(section.id, skill.id)
        setStaged((s) => s.map((r) => (r.key === row.key ? { ...r, status: skill.status, reason: skill.failReason ?? undefined } : r)))
      }

      onCreated(section)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not create the section.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-10 grid place-items-center bg-surface/80 px-6" role="dialog" aria-modal="true">
      <form onSubmit={create} className="axon-rise max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg border border-line bg-panel p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-medium tracking-tight text-primary">New section</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-sm text-muted hover:text-primary">✕</button>
        </div>

        <label htmlFor="section-name" className="mt-5 block text-sm text-muted">Name</label>
        <input
          id="section-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Deep Research"
          className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
        />

        <div className="mt-4 flex gap-3">
          <div className="flex-1">
            <label htmlFor="section-icon" className="block text-sm text-muted">Icon</label>
            <input
              id="section-icon"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              placeholder="🔎"
              maxLength={2}
              className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
            />
          </div>
          <div>
            <label htmlFor="section-color" className="block text-sm text-muted">Color</label>
            <input id="section-color" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="mt-1.5 h-[38px] w-14 rounded-md border border-line bg-surface" />
          </div>
        </div>

        <p className="mt-4 text-sm text-muted">Default model</p>
        <div className="mt-1.5"><ModelPicker value={defaultModel} onChange={setDefaultModel} /></div>

        <p className="mt-4 text-sm text-muted">Tool policy</p>
        <div className="mt-1.5 space-y-1.5">
          {POLICY_FIELDS.map(({ key, label, hint }) => (
            <label key={key} className="flex items-center gap-2 text-sm text-primary">
              <input type="checkbox" checked={toolPolicy[key]} onChange={(e) => setToolPolicy((p) => ({ ...p, [key]: e.target.checked }))} className="h-3.5 w-3.5 accent-accent" />
              {label}
              <span className="text-2xs text-muted">{hint}</span>
            </label>
          ))}
        </div>

        <label htmlFor="section-prompt" className="mt-4 block text-sm text-muted">Extra startup prompt (optional)</label>
        <textarea
          id="section-prompt"
          rows={2}
          value={extraStartupPrompt}
          onChange={(e) => setExtraStartupPrompt(e.target.value)}
          className="mt-1.5 w-full resize-none rounded-md border border-line bg-surface px-3 py-2 text-base text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
        />

        <p className="mt-4 text-sm text-muted">Skills</p>
        <div className="mt-1.5 flex gap-2">
          <input
            value={skillUrl}
            onChange={(e) => setSkillUrl(e.target.value)}
            placeholder="github.com/owner/skill or claudemarketplaces.com/…"
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
          />
          <button type="button" onClick={addSkillUrl} className="shrink-0 rounded-md border border-line px-3 py-2 text-sm text-primary hover:bg-surface/60">Add</button>
        </div>
        {staged.length > 0 && (
          <ul className="mt-2 space-y-1">
            {staged.map((row) => (
              <li key={row.key} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-primary">{row.name}</span>
                <span className={`shrink-0 text-2xs ${row.status === 'failed' ? 'text-danger' : row.status === 'installed' ? 'text-accent' : 'text-muted'}`} title={row.reason}>
                  {row.status}
                </span>
                {row.status === 'pending' && (
                  <button type="button" onClick={() => removeStaged(row.key)} aria-label="Remove" className="shrink-0 text-sm text-muted hover:text-danger">✕</button>
                )}
              </li>
            ))}
          </ul>
        )}

        {error && <p className="mt-3 text-sm text-danger">{error}</p>}

        <button
          type="submit"
          disabled={saving || name.trim().length === 0}
          className="mt-6 flex h-10 w-full items-center justify-center gap-2 rounded-md bg-accent font-display text-base font-medium text-surface transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
        >
          {saving && <span className="axon-spin h-3.5 w-3.5 rounded-full border-2 border-surface/30 border-t-surface" aria-hidden="true" />}
          {saving ? 'Creating' : 'Create section'}
        </button>
      </form>
    </div>
  )
}
```

- [ ] **Step 2: Update `ChatView.tsx`**

Two changes only, both in the component's top section — everything else (transcript loading, stream subscriptions, send/retry logic, `appendDelta`/`settleMessage`) is untouched:

```tsx
// src/renderer/src/components/ChatView.tsx — diff
- import { api, DEFAULT_MODEL, modelLabel, type Chat, type Message } from '../lib/api'
+ import { api, modelLabel, type Chat, type Message, type Section } from '../lib/api'

interface Props {
  /** null = a chat that has not been created yet */
  chatId: number | null
  /** row for chatId once the sidebar has caught up; may lag by one refresh */
  chat: Chat | null
+ /** the section this chat view is scoped to — supplies the default model and id for chat:create */
+ section: Section
  onChatCreated: (id: number) => void
  refreshChats: () => Promise<void>
}
```

```tsx
- export function ChatView({ chatId, chat, onChatCreated, refreshChats }: Props): React.JSX.Element {
+ export function ChatView({ chatId, chat, section, onChatCreated, refreshChats }: Props): React.JSX.Element {
    const [transcript, setTranscript] = useState<{ chatId: number | null; messages: Message[] }>({
      chatId: null,
      messages: []
    })
-   const [model, setModel] = useState(DEFAULT_MODEL)
+   const [model, setModel] = useState(section.defaultModel)
```

```tsx
          let targetId: number
          if (chatId === null) {
-           const created = await api.chatCreate(model)
+           const created = await api.chatCreate(model, section.id)
            targetId = created.id as number
```

`App.tsx` (Task 7) already passes `section={activeSection}` and remounts `ChatView` on section switch (`key={activeSection.id}`), so `useState(section.defaultModel)` re-initializes correctly per section without an extra effect.

- [ ] **Step 3: Verify manually** — `npm run typecheck` clean, `npm run dev`: create a section via the builder (name only, no skills) → it becomes active and empty-state shows; type a message → chat is created under that section and streams; open the sidebar's other section (Uncategorized, from migration) → its own chat list shows, independent of the first section's; hover a chat row → delete affordance appears, click it → inline confirm → Delete removes it from the list; create a second section with "Run code" checked → send a message asking it to run a shell command → tool actually executes (proves the parameterized lockdown works, not just chat-only); create a section pasting a real skill URL (e.g. a small public GitHub repo with a `SKILL.md`) → status goes installing → installed, and the section's chat picks it up.
- [ ] **Step 4: Checkpoint** — ask user before commit.

---

### Task 9: Live end-to-end check + build gate

**Files:** none new.

- [ ] **Step 1: Full test suite** — `npm test` → all green (store, toolPolicy, agent, skillManager, ipc).
- [ ] **Step 2: Build gate** — `npm run build` → zero errors, zero warnings. Fix and re-run until clean.
- [ ] **Step 3: Real token smoke test** — using the user's real `claude setup-token` output (do NOT log it): create a chat-only section, confirm it behaves exactly like Phase 1 (no tool use possible even if asked); create a "Run code" section, ask it to run `pwd` and confirm the reported path is that section's own workspace dir under `userData/sections/<slug>/`, not the app's install directory; delete a chat and confirm it's gone after an app restart (SQLite persistence).
- [ ] **Step 4: Log gotchas** — append any SDK-shape surprises found while running Steps 1–3 to `docs/GOTCHAS.md` (there is a documented history of this SDK's `tools`/`canUseTool`/result-message shapes diverging subtly from their type signatures; treat this step as expected, not optional).
- [ ] **Step 5: Checkpoint** — ask user; if approved, this is the Phase 2 milestone commit.
