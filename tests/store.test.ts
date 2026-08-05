import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { createStore, type Store } from '../src/main/store'

let store: Store
beforeEach(() => {
  store = createStore(':memory:')
})
afterEach(() => store.close())

describe('sections', () => {
  it('creates a section with a slug derived from its name, defaults, and increasing sort order', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const a = store.createSection({
      name: 'Deep Research',
      icon: '🔎',
      color: '#5eead4',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const b = store.createSection({
      name: 'Coding',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-opus-5'
    })
    expect(a.slug).toBe('deep-research')
    expect(b.sortOrder).toBeGreaterThan(a.sortOrder)
    expect(
      store
        .listSections()
        .slice(1)
        .map((s) => s.id)
    ).toEqual([a.id, b.id])
  })

  it('dedupes slugs for two sections with the same name', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const a = store.createSection({
      name: 'Learn',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const b = store.createSection({
      name: 'Learn',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    expect(a.slug).toBe('learn')
    expect(b.slug).toBe('learn-2')
  })

  it('updates and deletes a section', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const s = store.createSection({
      name: 'Writing',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    store.updateSection(s.id, {
      toolPolicy: { ...policy, web: true },
      name: 'Writing',
      icon: '',
      color: '#000',
      extraStartupPrompt: 'Be concise.',
      defaultModel: 'claude-sonnet-5',
      sortOrder: s.sortOrder
    })
    expect(store.getSection(s.id)!.toolPolicy.web).toBe(true)
    expect(store.getSection(s.id)!.extraStartupPrompt).toBe('Be concise.')
    store.deleteSection(s.id)
    expect(store.getSection(s.id)).toBeNull()
  })
})

describe('skills', () => {
  it('creates a skill as installing, then transitions to installed or failed', () => {
    const s = store.createSkill({
      name: 'notebooklm',
      sourceUrl: 'https://github.com/a/b',
      localPath: '/tmp/skills/b',
      slugHint: 'b'
    })
    expect(s.status).toBe('installing')
    store.markSkillInstalled(s.id, '/tmp/skills/b')
    expect(store.getSkill(s.id)!.status).toBe('installed')
    expect(store.getSkill(s.id)!.localPath).toBe('/tmp/skills/b')

    const f = store.createSkill({
      name: 'broken',
      sourceUrl: 'https://github.com/a/c',
      localPath: '/tmp/skills/c',
      slugHint: 'c'
    })
    store.markSkillFailed(f.id, 'No SKILL.md found')
    expect(store.getSkill(f.id)).toEqual(
      expect.objectContaining({ status: 'failed', failReason: 'No SKILL.md found' })
    )
  })

  it('attaches and detaches skills from a section, scoping listSkillsForSection', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const section = store.createSection({
      name: 'Coding',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const skill = store.createSkill({
      name: 'superpowers',
      sourceUrl: 'https://github.com/a/superpowers',
      localPath: '/tmp/skills/superpowers',
      slugHint: 'superpowers'
    })
    store.markSkillInstalled(skill.id, '/tmp/skills/superpowers')
    expect(store.listSkillsForSection(section.id)).toEqual([])
    store.attachSkillToSection(section.id, skill.id)
    expect(store.listSkillsForSection(section.id).map((s) => s.id)).toEqual([skill.id])
    store.detachSkillFromSection(section.id, skill.id)
    expect(store.listSkillsForSection(section.id)).toEqual([])
  })

  it('markStuckInstallsFailed flips any still-"installing" skill to failed, leaving others untouched', () => {
    const stuck = store.createSkill({
      name: 'stuck',
      sourceUrl: 'https://github.com/a/stuck',
      localPath: '',
      slugHint: 'stuck'
    })
    const installed = store.createSkill({
      name: 'ok',
      sourceUrl: 'https://github.com/a/ok',
      localPath: '/tmp/skills/ok',
      slugHint: 'ok'
    })
    store.markSkillInstalled(installed.id, '/tmp/skills/ok')
    const alreadyFailed = store.createSkill({
      name: 'bad',
      sourceUrl: 'https://github.com/a/bad',
      localPath: '',
      slugHint: 'bad'
    })
    store.markSkillFailed(alreadyFailed.id, 'boom')

    store.markStuckInstallsFailed()

    expect(store.getSkill(stuck.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        failReason: 'Interrupted (app restarted during install)'
      })
    )
    expect(store.getSkill(installed.id)!.status).toBe('installed')
    expect(store.getSkill(alreadyFailed.id)!.failReason).toBe('boom')
  })
})

describe('section-scoped chats', () => {
  it('creates and lists chats scoped to a section', () => {
    const policy = { readFiles: false, writeFiles: false, runCode: false, web: false }
    const s1 = store.createSection({
      name: 'A',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const s2 = store.createSection({
      name: 'B',
      icon: '',
      color: '#000',
      toolPolicy: policy,
      extraStartupPrompt: '',
      defaultModel: 'claude-sonnet-5'
    })
    const c1 = store.createChat('claude-sonnet-5', s1.id)
    store.createChat('claude-sonnet-5', s2.id)
    expect(store.listChats(s1.id).map((c) => c.id)).toEqual([c1.id])
    expect(store.listChats()).toHaveLength(2)
  })

  it('deletes a chat and its messages', () => {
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
    store.addMessage(chat.id, 'user', 'hi')
    store.deleteChat(chat.id)
    expect(store.listChats(s.id)).toEqual([])
    expect(store.getMessages(chat.id)).toEqual([])
  })
})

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
    s.setChatVaultSync(chat.id, 'Notes/a/my-chat.md')

    // Force vault_synced_at and updated_at strictly into the past relative to
    // SQLite's second-resolution datetime('now') — without this, setChatVaultSync
    // and the addMessage below can both land on the identical second in a fast
    // test run, making updated_at > vault_synced_at false even though a real
    // new message was added. Reaches past the Store interface via a second
    // connection to the same file, same pattern this file's migration tests
    // already use.
    const raw = new Database(file)
    raw.prepare(`UPDATE chats SET vault_synced_at = datetime('now', '-1 second'), updated_at = datetime('now', '-1 second') WHERE id = ?`).run(chat.id)
    raw.close()

    expect(s.listChatsNeedingVaultSync().map((c) => c.id)).not.toContain(chat.id)
    s.addMessage(chat.id, 'user', 'a new message')
    expect(s.listChatsNeedingVaultSync().map((c) => c.id)).toContain(chat.id)
    s.close()
  })
})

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
    const legacyChatId = legacy
      .prepare(`INSERT INTO chats (model) VALUES ('claude-haiku-4-5-20251001')`)
      .run().lastInsertRowid as number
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
    expect(fresh.listSections()[0]).toEqual(
      expect.objectContaining({ name: 'Uncategorized', defaultModel: 'claude-sonnet-5' })
    )
    fresh.close()
  })

  it('demotes pre-fix "installed" skill rows with an empty local_path to failed (final-review fix 2, Issue B), leaving real installed rows untouched', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'axon.db')
    // Open once to create the schema, then reach past the Store interface to
    // simulate a pre-fix DB state: an "installed" row whose local_path was
    // never persisted (the bug markSkillInstalled used to have).
    const first = createStore(file)
    const broken = first.createSkill({
      name: 'broken',
      sourceUrl: 'https://github.com/a/broken',
      localPath: '',
      slugHint: 'broken'
    })
    const rawDb = new Database(file)
    rawDb
      .prepare(`UPDATE skills SET status = 'installed', local_path = '' WHERE id = ?`)
      .run(broken.id)
    rawDb.close()
    const normal = first.createSkill({
      name: 'ok',
      sourceUrl: 'https://github.com/a/ok',
      localPath: '/tmp/skills/ok',
      slugHint: 'ok'
    })
    first.markSkillInstalled(normal.id, '/tmp/skills/ok')
    first.close()

    // Reopening runs the migration again (idempotent, like the section_id one).
    const migrated = createStore(file)
    expect(migrated.getSkill(broken.id)).toEqual(
      expect.objectContaining({
        status: 'failed',
        failReason: 'Reinstall required (missing local path)'
      })
    )
    expect(migrated.getSkill(normal.id)).toEqual(
      expect.objectContaining({ status: 'installed', localPath: '/tmp/skills/ok' })
    )
    migrated.close()
  })

  it('clears stale session_id for legacy chats during migration (Phase 1 → Phase 2 session architecture)', () => {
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
    const legacyChatId = legacy
      .prepare(`INSERT INTO chats (model, session_id) VALUES ('claude-sonnet-5', 'sess_abc123xyz')`)
      .run().lastInsertRowid as number
    legacy.close()

    const migrated = createStore(file)
    expect(migrated.getChatSessionId(legacyChatId)).toBeNull()
    migrated.close()
  })
})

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

