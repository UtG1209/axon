import Database from 'better-sqlite3'

export interface ToolPolicy {
  readFiles: boolean
  writeFiles: boolean
  runCode: boolean
  web: boolean
}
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
  vaultSyncedAt: string | null
  vaultNotePath: string | null
}
export interface Message {
  id: number
  chatId: number
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

export interface Store {
  createSection(input: {
    name: string
    icon: string
    color: string
    toolPolicy: ToolPolicy
    extraStartupPrompt: string
    defaultModel: string
  }): Section
  listSections(): Section[]
  getSection(id: number): Section | null
  updateSection(id: number, patch: Partial<Omit<Section, 'id' | 'slug' | 'createdAt'>>): void
  deleteSection(id: number): void

  createSkill(input: {
    name: string
    sourceUrl: string
    localPath: string
    slugHint: string
  }): Skill
  getSkill(id: number): Skill | null
  markSkillInstalled(id: number, localPath: string): void
  markSkillFailed(id: number, reason: string): void
  markStuckInstallsFailed(): void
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
  getChat(id: number): Chat | null
  setChatVaultSync(chatId: number, notePath: string): void
  listChatsNeedingVaultSync(): Chat[]
  rebuildVaultFts(rows: { path: string; title: string; body: string; tags: string[] }[]): void
  searchVaultFts(queryText: string): { path: string; title: string }[]
  close(): void
}

export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'x'
  )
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

  // Phase 4's artifacts table was write-only and confirmed unused by two
  // phases in a row (Phase 4 itself re-derives artifacts from message
  // content for rendering; Phase 5's vault export does the same) — dropped
  // rather than carried forward as dead schema. Idempotent via IF EXISTS,
  // no PRAGMA table_info guard needed (that pattern is only for ALTER
  // TABLE ADD COLUMN, which has no IF NOT EXISTS equivalent in SQLite).
  db.exec(`DROP TABLE IF EXISTS artifacts`)

  // --- migration: chats.section_id + Uncategorized backfill (idempotent) -----
  const chatCols = db.prepare(`PRAGMA table_info(chats)`).all() as { name: string }[]
  if (!chatCols.some((c) => c.name === 'section_id')) {
    db.exec(`ALTER TABLE chats ADD COLUMN section_id INTEGER REFERENCES sections(id)`)
  }
  const UNCATEGORIZED_SLUG = 'uncategorized'
  let uncategorizedId = (
    db.prepare(`SELECT id FROM sections WHERE slug = ?`).get(UNCATEGORIZED_SLUG) as
      { id: number } | undefined
  )?.id
  if (uncategorizedId === undefined) {
    const fallbackModel =
      (
        db.prepare(`SELECT model FROM chats ORDER BY updated_at DESC LIMIT 1`).get() as
          { model: string } | undefined
      )?.model ?? 'claude-sonnet-5'
    uncategorizedId = db
      .prepare(
        `INSERT INTO sections (slug, name, icon, color, tool_policy, extra_startup_prompt, default_model, sort_order) VALUES (?,?,?,?,?,?,?,?)`
      )
      .run(UNCATEGORIZED_SLUG, 'Uncategorized', '', '#6C6C6C', '{}', '', fallbackModel, 0)
      .lastInsertRowid as number
  }
  db.prepare(`UPDATE chats SET section_id = ?, session_id = NULL WHERE section_id IS NULL`).run(
    uncategorizedId
  )
  // ---------------------------------------------------------------------------

  // --- migration: reclaim "installed" skill rows with no local_path (idempotent) ---
  // Pre-fix code could leave status='installed' with local_path='' (markSkillInstalled
  // didn't always persist it). skill:install's dedup-by-sourceUrl only matches
  // status='installed', so such a row would be silently reused forever and any
  // skill:attach against it would hit linkSkillIntoSection's throw-on-empty-path
  // guard with no way to recover. Demote it to 'failed' so it's retryable through
  // the normal UI flow and excluded from the dedup check. Safe to run on every
  // createStore call: a no-op once no such rows remain.
  db.prepare(
    `UPDATE skills SET status = 'failed', fail_reason = ? WHERE status = 'installed' AND (local_path = '' OR local_path IS NULL)`
  ).run('Reinstall required (missing local path)')
  // ---------------------------------------------------------------------------

  // --- migration: chats.vault_synced_at / vault_note_path (idempotent) -------
  const chatColsForVault = db.prepare(`PRAGMA table_info(chats)`).all() as { name: string }[]
  if (!chatColsForVault.some((c) => c.name === 'vault_synced_at')) {
    db.exec(`ALTER TABLE chats ADD COLUMN vault_synced_at TEXT`)
  }
  if (!chatColsForVault.some((c) => c.name === 'vault_note_path')) {
    db.exec(`ALTER TABLE chats ADD COLUMN vault_note_path TEXT`)
  }
  // ---------------------------------------------------------------------------

  // --- migration: vault_fts (idempotent — FTS5 virtual tables have no ALTER
  // concept, but CREATE VIRTUAL TABLE IF NOT EXISTS is itself idempotent) ---
  db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS vault_fts USING fts5(path UNINDEXED, title, body, tags)`)
  // ---------------------------------------------------------------------------

  interface SectionRow {
    id: number
    slug: string
    name: string
    icon: string
    color: string
    tool_policy: string
    extra_startup_prompt: string
    default_model: string
    sort_order: number
    created_at: string
  }
  interface SkillRow {
    id: number
    slug: string
    name: string
    source_url: string
    local_path: string
    status: 'installing' | 'installed' | 'failed'
    fail_reason: string | null
    installed_at: string
  }
  interface ChatRow {
    id: number
    section_id: number
    title: string
    model: string
    session_id: string | null
    created_at: string
    updated_at: string
    vault_synced_at: string | null
    vault_note_path: string | null
  }
  interface MessageRow {
    id: number
    chat_id: number
    role: 'user' | 'assistant'
    content: string
    created_at: string
  }

  const parsePolicy = (json: string): ToolPolicy => {
    const p = JSON.parse(json || '{}') as Partial<ToolPolicy>
    return {
      readFiles: !!p.readFiles,
      writeFiles: !!p.writeFiles,
      runCode: !!p.runCode,
      web: !!p.web
    }
  }
  const rowToSection = (r: SectionRow): Section => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    icon: r.icon,
    color: r.color,
    toolPolicy: parsePolicy(r.tool_policy),
    extraStartupPrompt: r.extra_startup_prompt,
    defaultModel: r.default_model,
    sortOrder: r.sort_order,
    createdAt: r.created_at
  })
  const rowToSkill = (r: SkillRow): Skill => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    sourceUrl: r.source_url,
    localPath: r.local_path,
    status: r.status,
    failReason: r.fail_reason,
    installedAt: r.installed_at
  })
  const rowToChat = (r: ChatRow): Chat => ({
    id: r.id,
    sectionId: r.section_id,
    title: r.title,
    model: r.model,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    vaultSyncedAt: r.vault_synced_at,
    vaultNotePath: r.vault_note_path
  })
  const rowToMsg = (r: MessageRow): Message => ({
    id: r.id,
    chatId: r.chat_id,
    role: r.role,
    content: r.content,
    createdAt: r.created_at
  })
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
      const maxOrder = (
        db.prepare(`SELECT MAX(sort_order) as m FROM sections`).get() as { m: number | null }
      ).m
      const id = db
        .prepare(
          `INSERT INTO sections (slug,name,icon,color,tool_policy,extra_startup_prompt,default_model,sort_order) VALUES (?,?,?,?,?,?,?,?)`
        )
        .run(
          slug,
          input.name,
          input.icon,
          input.color,
          JSON.stringify(input.toolPolicy),
          input.extraStartupPrompt,
          input.defaultModel,
          (maxOrder ?? -1) + 1
        ).lastInsertRowid as number
      return rowToSection(db.prepare(`SELECT * FROM sections WHERE id = ?`).get(id) as SectionRow)
    },
    listSections() {
      return (
        db.prepare(`SELECT * FROM sections ORDER BY sort_order ASC`).all() as SectionRow[]
      ).map(rowToSection)
    },
    getSection(id) {
      const r = db.prepare(`SELECT * FROM sections WHERE id = ?`).get(id) as SectionRow | undefined
      return r ? rowToSection(r) : null
    },
    updateSection(id, patch) {
      const current = db.prepare(`SELECT * FROM sections WHERE id = ?`).get(id) as
        SectionRow | undefined
      if (!current) return
      const next = { ...rowToSection(current), ...patch }
      db.prepare(
        `UPDATE sections SET name=?, icon=?, color=?, tool_policy=?, extra_startup_prompt=?, default_model=?, sort_order=? WHERE id=?`
      ).run(
        next.name,
        next.icon,
        next.color,
        JSON.stringify(next.toolPolicy),
        next.extraStartupPrompt,
        next.defaultModel,
        next.sortOrder,
        id
      )
    },
    deleteSection(id) {
      db.prepare(`DELETE FROM section_skills WHERE section_id = ?`).run(id)
      db.prepare(`DELETE FROM sections WHERE id = ?`).run(id)
    },

    createSkill(input) {
      const slug = uniqueSlug('skills', input.slugHint)
      const id = db
        .prepare(
          `INSERT INTO skills (slug, name, source_url, local_path, status) VALUES (?,?,?,?, 'installing')`
        )
        .run(slug, input.name, input.sourceUrl, input.localPath).lastInsertRowid as number
      return rowToSkill(db.prepare(`SELECT * FROM skills WHERE id = ?`).get(id) as SkillRow)
    },
    getSkill(id) {
      const r = db.prepare(`SELECT * FROM skills WHERE id = ?`).get(id) as SkillRow | undefined
      return r ? rowToSkill(r) : null
    },
    markSkillInstalled(id, localPath) {
      db.prepare(
        `UPDATE skills SET status = 'installed', local_path = ?, fail_reason = NULL WHERE id = ?`
      ).run(localPath, id)
    },
    markSkillFailed(id, reason) {
      db.prepare(`UPDATE skills SET status = 'failed', fail_reason = ? WHERE id = ?`).run(
        reason,
        id
      )
    },
    markStuckInstallsFailed() {
      db.prepare(
        `UPDATE skills SET status = 'failed', fail_reason = ? WHERE status = 'installing'`
      ).run('Interrupted (app restarted during install)')
    },
    listSkills() {
      return (
        db.prepare(`SELECT * FROM skills ORDER BY installed_at DESC`).all() as SkillRow[]
      ).map(rowToSkill)
    },
    listSkillsForSection(sectionId) {
      return (
        db
          .prepare(
            `SELECT skills.* FROM skills JOIN section_skills ON section_skills.skill_id = skills.id WHERE section_skills.section_id = ?`
          )
          .all(sectionId) as SkillRow[]
      ).map(rowToSkill)
    },
    attachSkillToSection(sectionId, skillId) {
      db.prepare(`INSERT OR IGNORE INTO section_skills (section_id, skill_id) VALUES (?, ?)`).run(
        sectionId,
        skillId
      )
    },
    detachSkillFromSection(sectionId, skillId) {
      db.prepare(`DELETE FROM section_skills WHERE section_id = ? AND skill_id = ?`).run(
        sectionId,
        skillId
      )
    },

    createChat(model, sectionId) {
      const id = db
        .prepare(`INSERT INTO chats (model, section_id) VALUES (?, ?)`)
        .run(model, sectionId).lastInsertRowid as number
      return rowToChat(db.prepare(`SELECT * FROM chats WHERE id = ?`).get(id) as ChatRow)
    },
    listChats(sectionId) {
      const rows =
        sectionId === undefined
          ? db.prepare(`SELECT * FROM chats ORDER BY updated_at DESC`).all()
          : db
              .prepare(`SELECT * FROM chats WHERE section_id = ? ORDER BY updated_at DESC`)
              .all(sectionId)
      return (rows as ChatRow[]).map(rowToChat)
    },
    deleteChat(chatId) {
      db.prepare(`DELETE FROM messages WHERE chat_id = ?`).run(chatId)
      db.prepare(`DELETE FROM chats WHERE id = ?`).run(chatId)
    },
    getMessages(chatId) {
      return (
        db
          .prepare(`SELECT * FROM messages WHERE chat_id = ? ORDER BY id ASC`)
          .all(chatId) as MessageRow[]
      ).map(rowToMsg)
    },
    addMessage(chatId, role, content) {
      const id = db
        .prepare(`INSERT INTO messages (chat_id, role, content) VALUES (?,?,?)`)
        .run(chatId, role, content).lastInsertRowid as number
      touch.run(chatId)
      return rowToMsg(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as MessageRow)
    },
    updateMessageContent(id, content) {
      db.prepare(`UPDATE messages SET content = ? WHERE id = ?`).run(content, id)
    },
    getChat(id) {
      const r = db.prepare(`SELECT * FROM chats WHERE id = ?`).get(id) as ChatRow | undefined
      return r ? rowToChat(r) : null
    },
    setChatVaultSync(chatId, notePath) {
      db.prepare(
        `UPDATE chats SET vault_synced_at = datetime('now'), vault_note_path = ? WHERE id = ?`
      ).run(notePath, chatId)
    },
    listChatsNeedingVaultSync() {
      return (
        db
          .prepare(
            `SELECT * FROM chats WHERE vault_synced_at IS NULL OR updated_at > vault_synced_at ORDER BY updated_at ASC`
          )
          .all() as ChatRow[]
      ).map(rowToChat)
    },
    rebuildVaultFts(rows) {
      const clear = db.prepare(`DELETE FROM vault_fts`)
      const insert = db.prepare(
        `INSERT INTO vault_fts (path, title, body, tags) VALUES (?,?,?,?)`
      )
      // A transaction so a rebuild is atomic — a reader mid-search never sees
      // a half-cleared index (better-sqlite3's .transaction() wraps this in
      // BEGIN/COMMIT, same as every other multi-statement write in this file
      // would if it needed one; this is the first such case).
      const tx = db.transaction(
        (rows: { path: string; title: string; body: string; tags: string[] }[]) => {
          clear.run()
          for (const r of rows) insert.run(r.path, r.title, r.body, r.tags.join(' '))
        }
      )
      tx(rows)
    },
    searchVaultFts(queryText) {
      try {
        return db
          .prepare(`SELECT path, title FROM vault_fts WHERE vault_fts MATCH ? ORDER BY rank`)
          .all(queryText) as { path: string; title: string }[]
      } catch {
        // FTS5 MATCH syntax errors (e.g. an unescaped/unterminated quote the
        // user typed) are treated as "no matches" rather than crashing the
        // search box (design spec §9).
        return []
      }
    },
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
    close() {
      db.close()
    }
  }
}
