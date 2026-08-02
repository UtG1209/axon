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

  it('deletes a chat that has recorded artifacts without throwing a foreign key error', () => {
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
    const msg = store.addMessage(chat.id, 'assistant', '```html\n<p>hi</p>\n```')
    store.recordArtifacts(chat.id, msg.id, [
      { kind: 'html', title: 'HTML 1', content: '<p>hi</p>' }
    ])
    expect(() => store.deleteChat(chat.id)).not.toThrow()
    expect(store.listChats(s.id)).toEqual([])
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
      .all() as Array<{
      chat_id: number
      message_id: number
      kind: string
      title: string
      content: string
    }>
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
    const titles = (
      raw.prepare(`SELECT title FROM artifacts ORDER BY id ASC`).all() as Array<{ title: string }>
    ).map((r) => r.title)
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
