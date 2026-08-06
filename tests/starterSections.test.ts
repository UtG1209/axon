import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import * as tar from 'tar'
import { createStore, type Store } from '../src/main/store'
import type { SkillManagerDeps } from '../src/main/skillManager'
import { STARTER_SECTIONS, CAVEMAN_SOURCE_URL, seedStarterSections } from '../src/main/starterSections'

// GitHub's tarball API wraps repo contents in a single "<owner>-<repo>-<sha>/"
// directory; installSkill must strip it. Build a real tarball locally so
// extraction is exercised for real — mirrors ipc.test.ts's own helper.
// `files` keys may include nested paths (e.g. 'skills/caveman/SKILL.md') —
// parent directories are created as needed so a single fake tarball can
// stand in for a real multi-skill bundle repo shape.
async function fakeTarball(files: Record<string, string>): Promise<Buffer> {
  const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
  const wrapper = 'owner-repo-abc123'
  const root = join(src, wrapper)
  mkdirSync(root, { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    const filePath = join(root, name)
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, content)
  }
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

function fetchFailing(): SkillManagerDeps['fetchImpl'] {
  return (async () => ({ ok: false, status: 404, text: async () => 'not found' })) as unknown as
    SkillManagerDeps['fetchImpl']
}

function freshRoots(): { store: Store; sectionsRoot: string; skillsRoot: string } {
  const root = mkdtempSync(join(tmpdir(), 'axon-starter-'))
  return {
    store: createStore(join(root, 'axon.db')),
    sectionsRoot: join(root, 'sections'),
    skillsRoot: join(root, 'skills')
  }
}

describe('seedStarterSections', () => {
  it('creates all 7 starter sections with their tool policies on a fresh store', async () => {
    const { store, sectionsRoot, skillsRoot } = freshRoots()
    const buf = await fakeTarball({ 'SKILL.md': '# stub skill' })
    await seedStarterSections(store, { fetchImpl: fetchReturningTarball(buf) }, sectionsRoot, skillsRoot)
    const sections = store.listSections()
    // Every fresh store already seeds an 'Uncategorized' section (store.ts's
    // own migration, unrelated to this task — see tests/store.test.ts's "a
    // fresh database ... also gets Uncategorized") — exclude it so this
    // assertion targets only what seedStarterSections itself created.
    const names = sections.map((s) => s.name).filter((n) => n !== 'Uncategorized').sort()
    expect(names).toEqual(
      [
        'Coding',
        'Deep Research',
        'Interview Prep',
        'Internship Tracker',
        'Learn',
        'Paper Summarizer',
        'Writing'
      ].sort()
    )
    const writing = sections.find((s) => s.name === 'Writing')!
    expect(writing.toolPolicy).toEqual({
      readFiles: false,
      writeFiles: false,
      runCode: false,
      web: false
    })
    const coding = sections.find((s) => s.name === 'Coding')!
    expect(coding.toolPolicy).toEqual({
      readFiles: true,
      writeFiles: true,
      runCode: true,
      web: false
    })
    const deepResearch = sections.find((s) => s.name === 'Deep Research')!
    // Deliberate deviation from the parent spec's literal table (design spec
    // §3): writeFiles AND runCode both added — the pdf/notebooklm skills
    // can't function without either (pdf's own SKILL.md requires running
    // Python/CLI scripts to produce any output; notebooklm wraps a Python
    // package). Caught live by the user asking directly whether PDF
    // generation would actually work.
    expect(deepResearch.toolPolicy).toEqual({
      readFiles: true,
      writeFiles: true,
      runCode: true,
      web: true
    })
    // Internship Tracker's own skills (Deep-Research-skills + caveman) have
    // neither pdf nor notebooklm, so it must NOT share the research sections'
    // runCode:true — an earlier fix pass widened the shared RESEARCH_POLICY
    // constant instead of splitting it, silently over-granting Bash access
    // here too (caught by review, locked in by this assertion now).
    const tracker = sections.find((s) => s.name === 'Internship Tracker')!
    expect(tracker.toolPolicy).toEqual({
      readFiles: true,
      writeFiles: true,
      runCode: false,
      web: true
    })
  })

  it('gives every pdf-producing starter section a non-empty startup prompt with the PDF-embed instruction, and none to sections without the pdf skill', async () => {
    const { store, sectionsRoot, skillsRoot } = freshRoots()
    const buf = await fakeTarball({ 'SKILL.md': '# stub skill' })
    await seedStarterSections(store, { fetchImpl: fetchReturningTarball(buf) }, sectionsRoot, skillsRoot)
    const sections = store.listSections()
    const embedInstruction = '![[PDFs/Generated/'
    for (const name of ['Learn', 'Deep Research', 'Paper Summarizer', 'Interview Prep']) {
      const section = sections.find((s) => s.name === name)!
      expect(section.extraStartupPrompt.length).toBeGreaterThan(0)
      expect(section.extraStartupPrompt).toContain(embedInstruction)
    }
    // Writing and Internship Tracker never attach the pdf skill — no reason
    // for either to carry the embed instruction.
    const writing = sections.find((s) => s.name === 'Writing')!
    expect(writing.extraStartupPrompt).toBe('')
    const tracker = sections.find((s) => s.name === 'Internship Tracker')!
    expect(tracker.extraStartupPrompt).not.toContain(embedInstruction)
  })

  it('creates each starter section workspace directory', async () => {
    const { store, sectionsRoot, skillsRoot } = freshRoots()
    const buf = await fakeTarball({ 'SKILL.md': '# stub skill' })
    await seedStarterSections(store, { fetchImpl: fetchReturningTarball(buf) }, sectionsRoot, skillsRoot)
    const writing = store.listSections().find((s) => s.name === 'Writing')!
    expect(existsSync(join(sectionsRoot, writing.slug, '.claude', 'skills'))).toBe(true)
  })

  it('installs and attaches every starter skill, deduping caveman across its two default sections', async () => {
    const { store, sectionsRoot, skillsRoot } = freshRoots()
    // CAVEMAN_SOURCE_URL points at a nested skills/caveman subpath (the real
    // caveman repo is a multi-skill bundle) — mirror that shape here so the
    // subpath-extraction branch actually finds a SKILL.md, same as every
    // other (subpath-less) skill's flat 'SKILL.md' at the tarball root.
    const buf = await fakeTarball({
      'SKILL.md': '# stub skill',
      'skills/caveman/SKILL.md': '# stub skill'
    })
    await seedStarterSections(store, { fetchImpl: fetchReturningTarball(buf) }, sectionsRoot, skillsRoot)
    const cavemanRows = store.listSkills().filter((s) => s.sourceUrl === CAVEMAN_SOURCE_URL)
    expect(cavemanRows).toHaveLength(1)
    expect(cavemanRows[0].status).toBe('installed')
    const coding = store.listSections().find((s) => s.name === 'Coding')!
    const tracker = store.listSections().find((s) => s.name === 'Internship Tracker')!
    expect(store.listSkillsForSection(coding.id).map((s) => s.sourceUrl)).toContain(CAVEMAN_SOURCE_URL)
    expect(store.listSkillsForSection(tracker.id).map((s) => s.sourceUrl)).toContain(CAVEMAN_SOURCE_URL)
  })

  it('is idempotent — a second call creates nothing new', async () => {
    const { store, sectionsRoot, skillsRoot } = freshRoots()
    const buf = await fakeTarball({ 'SKILL.md': '# stub skill' })
    const deps = { fetchImpl: fetchReturningTarball(buf) }
    await seedStarterSections(store, deps, sectionsRoot, skillsRoot)
    const countAfterFirst = store.listSections().length
    await seedStarterSections(store, deps, sectionsRoot, skillsRoot)
    expect(store.listSections()).toHaveLength(countAfterFirst)
  })

  it('skips a starter section whose name the user already has, without duplicating it', async () => {
    const { store, sectionsRoot, skillsRoot } = freshRoots()
    const preExisting = store.createSection({
      name: 'Coding',
      icon: '🛠️',
      color: '#000000',
      toolPolicy: { readFiles: false, writeFiles: false, runCode: false, web: false },
      extraStartupPrompt: 'my own custom prompt',
      defaultModel: 'claude-opus-5'
    })
    const buf = await fakeTarball({ 'SKILL.md': '# stub skill' })
    await seedStarterSections(store, { fetchImpl: fetchReturningTarball(buf) }, sectionsRoot, skillsRoot)
    const codingSections = store.listSections().filter((s) => s.name === 'Coding')
    expect(codingSections).toHaveLength(1)
    expect(codingSections[0].id).toBe(preExisting.id)
    expect(codingSections[0].extraStartupPrompt).toBe('my own custom prompt')
  })

  it('still creates a starter section and leaves it usable when one of its skills fails to install', async () => {
    const { store, sectionsRoot, skillsRoot } = freshRoots()
    await seedStarterSections(store, { fetchImpl: fetchFailing() }, sectionsRoot, skillsRoot)
    const writing = store.listSections().find((s) => s.name === 'Writing')
    expect(writing).toBeDefined()
    const skills = store.listSkillsForSection(writing!.id)
    expect(skills).toEqual([])
    const allSkills = store.listSkills()
    expect(allSkills.every((s) => s.status === 'failed')).toBe(true)
  })

  it('STARTER_SECTIONS has exactly 7 entries with non-empty names and at least one skill each', () => {
    expect(STARTER_SECTIONS).toHaveLength(7)
    for (const s of STARTER_SECTIONS) {
      expect(s.name.length).toBeGreaterThan(0)
      expect(s.skills.length).toBeGreaterThan(0)
    }
  })

  it('every starter skill source is a direct GitHub URL, never a marketplace redirect (ambiguous marketplace pages caused two real installs to fail this phase)', () => {
    // Doesn't (and can't, per this project's no-live-network-in-tests policy)
    // verify these URLs actually resolve to a real SKILL.md — only locks in
    // the specific failure mode that broke notebooklm and beautiful-prose
    // this phase: a claudemarketplaces.com URL whose scraped page links
    // multiple distinct repos, which resolveSkillSource correctly refuses to
    // guess between.
    for (const section of STARTER_SECTIONS) {
      for (const skill of section.skills) {
        expect(skill.sourceUrl).toMatch(/^https:\/\/github\.com\//)
      }
    }
  })
})
