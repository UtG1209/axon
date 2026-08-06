# Axon Phase 7 — Starter Sections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pre-seed the app with the 7 starter sections the parent spec defines, give Interview Prep a way to remember your CV across chats, and make the caveman terse-reply skill toggleable per section with a quick-switch in the chat header.

**Architecture:** A new `src/main/starterSections.ts` — Electron-free, dependency-injected like `vaultSync.ts`/`vaultGraph.ts` — owns the 7 sections' static configuration and an idempotent `seedStarterSections` function that creates any missing-by-name section and installs/attaches its skills, reusing the exact functions `skill:install`/`skill:attach`'s IPC handlers already call. `index.ts` calls it once at startup, unawaited, so a slow skill download never delays the window opening. `ChatView.tsx`'s header gains a caveman quick-switch button built entirely from existing `skillListForSection`/`skillInstall`/`skillAttach`/`skillDetach` calls — no new IPC channel.

**Tech Stack:** Same as Phases 1-6 (React 18, Tailwind CSS, TypeScript, better-sqlite3). No new dependencies — every mechanism this phase uses already exists from Phase 2 onward.

## Global Constraints

- Project root: `~/cursor/axon`. Phase 7 of the existing app — no new scaffold.
- **No git commits without the user's explicit approval** (standing user rule). At every commit checkpoint: stop, ask the user, commit only on "yes".
- **Commit messages for this project: title line + one-sentence summary + bullet list of what shipped. No closing "Built via subagent-driven-development... Verified..." paragraph.**
- Design spec for this phase: `docs/superpowers/specs/2026-08-05-axon-phase7-starter-sections-design.md`. Parent product spec: `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§8, §11 phase 7).
- **Out of scope, do not build:** the three custom skills (notebooklm wrapper, yt-video-search, yt-research-pipeline) and the Internship Tracker's structured panel — both explicitly deferred per the design spec §1. The Internship Tracker section built in this phase is chat-only, identical shape to every other starter section.
- **Main-process modules stay Electron-free and dependency-injected** (`starterSections.ts` takes a `Store`/`SkillManagerDeps`/plain paths, never imports `electron`), matching every other main-process module in this project.
- `seedStarterSections` is `await`ed fully inside itself (deterministic, testable) but called as `void seedStarterSections(...)` from `index.ts` — never blocks `createWindow()`.
- A starter section whose skill install fails is still created and usable; a section name already in use is assumed to be the user's own and skipped, never duplicated.
- **The four-layer tool-policy lockdown in `agent.ts`/`toolPolicy.ts` is untouched by this phase.**
- Renderer-only pure-function test policy (same as Phases 3-6): the caveman header toggle is UI wiring, verified manually — no new renderer test file. `starterSections.ts` gets real Vitest coverage against a real store and a fake `fetchImpl` returning a real tarball (reusing `tests/ipc.test.ts`'s existing `fakeTarball`/`fetchReturningTarball` helpers), no mocked filesystem.
- Design quality bar (parent spec §12, unchanged): no Inter, no template-card look, every new UI state reads clearly. Reuse existing Tailwind tokens in `theme.css` for the header button — this phase introduces no new tokens.

## File Structure

```
axon/
├── src/main/
│   ├── starterSections.ts    CREATE: STARTER_SECTIONS, CAVEMAN_SOURCE_URL,
│   │                         seedStarterSections
│   ├── skillManager.ts        MODIFY (Task 3, added mid-execution): GitHub
│   │                          /tree/<ref>/<path> subpath support
│   └── index.ts               MODIFY: call `void seedStarterSections(...)`
├── src/renderer/src/
│   ├── lib/api.ts             MODIFY: export CAVEMAN_SOURCE_URL (renderer's
│   │                          own copy, matching this file's existing pattern);
│   │                          Task 3 updates its value to a subpath URL
│   └── components/ChatView.tsx MODIFY: caveman quick-switch header button
└── tests/
    ├── starterSections.test.ts CREATE
    └── skillManager.test.ts    MODIFY (Task 3, added mid-execution)
```

---

### Task 1: `src/main/starterSections.ts` — starter section data + seeding + `index.ts` wiring

**Files:**
- Create: `src/main/starterSections.ts`
- Modify: `src/main/index.ts`
- Test: `tests/starterSections.test.ts`

**Interfaces:**
- Consumes: `Store`, `ToolPolicy` from `./store`; `SkillManagerDeps`, `installSkill`, `ensureSectionWorkspace`, `sectionWorkspaceDir`, `linkSkillIntoSection` from `./skillManager`.
- Produces (used by Task 3's manual verification only — no other task consumes this file):

```ts
export interface StarterSkill { name: string; sourceUrl: string }
export interface StarterSection {
  name: string
  icon: string
  color: string
  toolPolicy: ToolPolicy
  extraStartupPrompt: string
  defaultModel: string
  skills: StarterSkill[]
}
export const CAVEMAN_SOURCE_URL: string
export const STARTER_SECTIONS: StarterSection[]
export async function seedStarterSections(
  store: Store,
  skillManagerDeps: SkillManagerDeps,
  sectionsRoot: string,
  skillsRoot: string
): Promise<void>
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/starterSections.test.ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as tar from 'tar'
import { createStore, type Store } from '../src/main/store'
import type { SkillManagerDeps } from '../src/main/skillManager'
import { STARTER_SECTIONS, CAVEMAN_SOURCE_URL, seedStarterSections } from '../src/main/starterSections'

// GitHub's tarball API wraps repo contents in a single "<owner>-<repo>-<sha>/"
// directory; installSkill must strip it. Build a real tarball locally so
// extraction is exercised for real — mirrors ipc.test.ts's own helper.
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
    const names = sections.map((s) => s.name).sort()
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
    // §3): writeFiles added since the pdf skill can't function without it.
    expect(deepResearch.toolPolicy).toEqual({
      readFiles: true,
      writeFiles: true,
      runCode: false,
      web: true
    })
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
    const buf = await fakeTarball({ 'SKILL.md': '# stub skill' })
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
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `starterSections` module not found.

- [ ] **Step 3: Implement**

```ts
// src/main/starterSections.ts
import type { Store, ToolPolicy } from './store'
import {
  installSkill,
  ensureSectionWorkspace,
  sectionWorkspaceDir,
  linkSkillIntoSection,
  type SkillManagerDeps
} from './skillManager'

export interface StarterSkill {
  name: string
  sourceUrl: string
}
export interface StarterSection {
  name: string
  icon: string
  color: string
  toolPolicy: ToolPolicy
  extraStartupPrompt: string
  defaultModel: string
  skills: StarterSkill[]
}

const DEFAULT_MODEL = 'claude-sonnet-5'

const CHAT_ONLY: ToolPolicy = { readFiles: false, writeFiles: false, runCode: false, web: false }
// Deliberate deviation from the parent spec's literal §8 table (design spec
// §3): Paper Summarizer and Deep Research both get the pdf skill, which
// cannot write a file without writeFiles — the spec's "read files + web"
// cell for these two rows is corrected here, not carried forward as-is.
const RESEARCH_POLICY: ToolPolicy = { readFiles: true, writeFiles: true, runCode: false, web: true }
const CODING_POLICY: ToolPolicy = { readFiles: true, writeFiles: true, runCode: true, web: false }

export const CAVEMAN_SOURCE_URL = 'https://github.com/JuliusBrussee/caveman'

const HUMANIZER_URL = 'https://github.com/blader/humanizer'
const BEAUTIFUL_PROSE_URL = 'https://claudemarketplaces.com/skills/sickn33/antigravity-awesome-skills/beautiful-prose'
const DEEP_RESEARCH_SKILLS_URL = 'https://github.com/Weizhena/Deep-Research-skills'
const NOTEBOOKLM_URL = 'https://claudemarketplaces.com/skills/pleaseprompto/notebooklm-skill/notebooklm'
const PDF_URL = 'https://github.com/anthropics/skills/tree/main/skills/pdf'
const SUPERPOWERS_URL = 'https://github.com/obra/superpowers'
const EVERYTHING_CLAUDE_CODE_URL = 'https://github.com/affaan-m/everything-claude-code'
const KARPATHY_URL = 'https://github.com/multica-ai/andrej-karpathy-skills'
const CODEGRAPH_URL = 'https://github.com/colbymchenry/codegraph'

const LEARNING_PLAYBOOK = `You are my learning coach. The user is a data scientist — when building analogies, default to mapping new concepts onto data science, Python, ML, and LLM ideas they already know. When the user says they want to learn a topic or skill, run this full flow. Source work is always offloaded: gather sources of any type (papers, PDFs, YouTube videos, web pages, text) via deep research, ingest them into a NotebookLM notebook, run the heavy analysis there, then apply the steps below to that analysis. Ask for their time budget if they haven't given one:

1. Prerequisite Map — map the full prerequisite chain from absolute basics to advanced as an ordered list. For each step: why it matters, what "good enough" looks like, and roughly how long to spend before moving on.
2. 80/20 Cut — for their time budget, strip everything non-essential: the 20% of concepts that drive 80% of results, a focused practice plan for their exact time budget, and the beginner rabbit-holes to deliberately skip.
3. Deep Explanations — for each core concept: explain it like they're 12 using one simple real-world analogy, then again at expert level; map it onto something they already understand, flagging clearly where the analogy breaks down and what the real difference is; then point out the exact spot where beginner intuition is most likely wrong — and correct it clearly.
4. Mental Models — the 3-5 core mental models experts use to think about this field. For each: plain explanation, a concrete example in action, and the beginner-vs-expert thinking contrast so they can spot their own blind spots.
5. Retention Pack — 10 flashcard-style Q&A pairs built for active recall, a spaced-repetition schedule (days 1, 3, 7, 14, 30), and a 2-line summary that reloads the whole topic fast.
6. Quiz Mode (on demand) — when the user says "quiz me": act as a strict tutor, 5 progressively harder questions, one at a time, wait for their answer before revealing yours, then say precisely what they misunderstood and exactly what to review before continuing.
7. Study Pack PDF — at the end (or when asked), compile everything above into a well-designed, readable PDF (diagrams and figures included) using the pdf skill, saved to the vault's PDFs/Generated/ folder, with a linked note in Notes/.

Individual moves from this playbook can also be invoked alone (e.g. "just give me the mental models for X", "80/20 this for 5 hours").`

const INTERVIEW_PREP_PROMPT = `Before anything else in this conversation, check this section's own workspace for a previously-saved CV file. If none exists, ask the user to paste or attach their CV, then save it into this workspace yourself (you have write access here) so future chats in this section can reuse it without asking again.

When the user pastes a job description: against their stored CV, generate a revision questionnaire — technical questions from absolute basics to advanced for every skill the JD demands, questions on the CV's own projects/claims, gap areas (JD asks, CV lacks), behavioral and role-specific questions, each with a strong model answer tailored to the CV. Role-aware baselines: for an AI Engineer JD, always cover LLM/agent evaluation, token optimization, latency, LLM gateways, and LLM guardrails regardless of whether the JD text mentions them; for Data Scientist and NLP Engineer JDs, derive topics from the JD text until the user supplies their own baseline list. Layer any JD-specific topics on top. When the JD names the employer, deep research adds company-specific context. Compile the result into a well-designed PDF using the pdf skill, saved to the vault's PDFs/Generated/ folder, for pre-interview revision.`

const INTERNSHIP_TRACKER_PROMPT = `Tracks data-related internship openings (Data Science / AI / NLP), target: US Summer 2027, for an international candidate where OPT/CPT eligibility matters. The structured tracker panel (watchlist table, scan automation, pipeline status) isn't built yet — this section is a normal chat for now. When asked to research openings, prioritize Data Science/AI/ML-focused sources and always note each posting's work-authorization signal (OPT/CPT-friendly, citizenship/green-card required, no sponsorship stated, or unclear) since citizenship-required postings aren't worth the user's application effort.`

export const STARTER_SECTIONS: StarterSection[] = [
  {
    name: 'Writing',
    icon: '✍️',
    color: '#f472b6',
    toolPolicy: CHAT_ONLY,
    extraStartupPrompt: '',
    defaultModel: DEFAULT_MODEL,
    skills: [
      { name: 'humanizer', sourceUrl: HUMANIZER_URL },
      { name: 'beautiful-prose', sourceUrl: BEAUTIFUL_PROSE_URL }
    ]
  },
  {
    name: 'Paper Summarizer',
    icon: '📄',
    color: '#facc15',
    toolPolicy: RESEARCH_POLICY,
    extraStartupPrompt: '',
    defaultModel: DEFAULT_MODEL,
    skills: [
      { name: 'Deep-Research-skills', sourceUrl: DEEP_RESEARCH_SKILLS_URL },
      { name: 'notebooklm', sourceUrl: NOTEBOOKLM_URL },
      { name: 'pdf', sourceUrl: PDF_URL }
    ]
  },
  {
    name: 'Deep Research',
    icon: '🔎',
    color: '#38bdf8',
    toolPolicy: RESEARCH_POLICY,
    extraStartupPrompt: '',
    defaultModel: DEFAULT_MODEL,
    skills: [
      { name: 'Deep-Research-skills', sourceUrl: DEEP_RESEARCH_SKILLS_URL },
      { name: 'notebooklm', sourceUrl: NOTEBOOKLM_URL },
      { name: 'pdf', sourceUrl: PDF_URL }
    ]
  },
  {
    name: 'Coding',
    icon: '💻',
    color: '#a78bfa',
    toolPolicy: CODING_POLICY,
    extraStartupPrompt: '',
    defaultModel: DEFAULT_MODEL,
    skills: [
      { name: 'superpowers', sourceUrl: SUPERPOWERS_URL },
      { name: 'everything-claude-code', sourceUrl: EVERYTHING_CLAUDE_CODE_URL },
      { name: 'andrej-karpathy-skills', sourceUrl: KARPATHY_URL },
      { name: 'codegraph', sourceUrl: CODEGRAPH_URL },
      { name: 'caveman', sourceUrl: CAVEMAN_SOURCE_URL }
    ]
  },
  {
    name: 'Learn',
    icon: '📚',
    color: '#fb923c',
    toolPolicy: RESEARCH_POLICY,
    extraStartupPrompt: LEARNING_PLAYBOOK,
    defaultModel: DEFAULT_MODEL,
    skills: [
      { name: 'Deep-Research-skills', sourceUrl: DEEP_RESEARCH_SKILLS_URL },
      { name: 'notebooklm', sourceUrl: NOTEBOOKLM_URL },
      { name: 'pdf', sourceUrl: PDF_URL }
    ]
  },
  {
    name: 'Interview Prep',
    icon: '🎯',
    color: '#34d399',
    toolPolicy: RESEARCH_POLICY,
    extraStartupPrompt: INTERVIEW_PREP_PROMPT,
    defaultModel: DEFAULT_MODEL,
    skills: [
      { name: 'pdf', sourceUrl: PDF_URL },
      { name: 'Deep-Research-skills', sourceUrl: DEEP_RESEARCH_SKILLS_URL }
    ]
  },
  {
    name: 'Internship Tracker',
    icon: '📋',
    color: '#818cf8',
    toolPolicy: RESEARCH_POLICY,
    extraStartupPrompt: INTERNSHIP_TRACKER_PROMPT,
    defaultModel: DEFAULT_MODEL,
    skills: [
      { name: 'Deep-Research-skills', sourceUrl: DEEP_RESEARCH_SKILLS_URL },
      { name: 'caveman', sourceUrl: CAVEMAN_SOURCE_URL }
    ]
  }
]

/**
 * Installs (or reuses an existing install of) one skill and attaches it to
 * `section`, mirroring the exact sequence `skill:install`/`skill:attach`'s
 * IPC handlers already run — no new install/attach logic. A failed install
 * leaves the skill row at status 'failed' and simply isn't attached; it
 * never throws, so one bad skill never stops the rest of the section's list.
 */
async function installAndAttachSkill(
  store: Store,
  skillManagerDeps: SkillManagerDeps,
  sectionsRoot: string,
  skillsRoot: string,
  sectionId: number,
  sectionSlug: string,
  skill: StarterSkill
): Promise<void> {
  const existing = store
    .listSkills()
    .find((s) => s.sourceUrl === skill.sourceUrl && s.status === 'installed')
  let skillId: number
  let slug: string
  let status: 'installed' | 'failed'
  let localPath: string
  if (existing) {
    skillId = existing.id
    slug = existing.slug
    status = 'installed'
    localPath = existing.localPath
  } else {
    const slugHint = skill.name || skill.sourceUrl
    const created = store.createSkill({
      name: skill.name,
      sourceUrl: skill.sourceUrl,
      localPath: '',
      slugHint
    })
    const result = await installSkill(
      { name: skill.name, sourceUrl: skill.sourceUrl, skillsRoot, slug: created.slug },
      skillManagerDeps
    )
    if (result.ok) store.markSkillInstalled(created.id, result.localPath)
    else store.markSkillFailed(created.id, result.reason)
    skillId = created.id
    slug = created.slug
    status = result.ok ? 'installed' : 'failed'
    localPath = result.ok ? result.localPath : ''
  }
  if (status !== 'installed') return
  store.attachSkillToSection(sectionId, skillId)
  try {
    await linkSkillIntoSection(sectionWorkspaceDir(sectionsRoot, sectionSlug), slug, localPath)
  } catch (e: unknown) {
    // Matches skill:attach's own tolerance (ipc.ts) — a symlink failure here
    // doesn't roll back the DB attachment; the user can retry from the
    // builder like any other skill.
    console.error(`Failed to link skill "${slug}" into section "${sectionSlug}"`, e)
  }
}

/**
 * Creates any of the 7 starter sections not already present by name, and
 * installs/attaches each one's skills. Fully awaited internally (deterministic,
 * testable) — callers that must not block on it (see index.ts) wrap the call
 * in `void`. One section's failure never stops the rest from being attempted
 * (design spec §6, mirrors vault:sync's established "one failure doesn't stop
 * the batch" pattern).
 *
 * Two-pass, deliberately: every missing section is created FIRST (fast,
 * synchronous DB/filesystem work), and only once all of them exist does the
 * (slow, network-bound) skill-install pass begin. A single combined loop
 * would make section 2 not exist in the DB until section 1's skill installs
 * had entirely finished — directly contradicting "a section appears in the
 * sidebar immediately" (design spec §2), since a renderer that calls
 * `section:list` a moment after launch would see only whichever sections had
 * reached the front of a slow, fully-sequential queue.
 */
export async function seedStarterSections(
  store: Store,
  skillManagerDeps: SkillManagerDeps,
  sectionsRoot: string,
  skillsRoot: string
): Promise<void> {
  const existingNames = new Set(store.listSections().map((s) => s.name))
  const created: { sectionId: number; sectionSlug: string; starter: StarterSection }[] = []

  for (const starter of STARTER_SECTIONS) {
    if (existingNames.has(starter.name)) continue
    try {
      const section = store.createSection({
        name: starter.name,
        icon: starter.icon,
        color: starter.color,
        toolPolicy: starter.toolPolicy,
        extraStartupPrompt: starter.extraStartupPrompt,
        defaultModel: starter.defaultModel
      })
      await ensureSectionWorkspace(sectionWorkspaceDir(sectionsRoot, section.slug))
      created.push({ sectionId: section.id, sectionSlug: section.slug, starter })
    } catch (e: unknown) {
      console.error(`Failed to seed starter section "${starter.name}"`, e)
    }
  }

  for (const { sectionId, sectionSlug, starter } of created) {
    for (const skill of starter.skills) {
      await installAndAttachSkill(
        store,
        skillManagerDeps,
        sectionsRoot,
        skillsRoot,
        sectionId,
        sectionSlug,
        skill
      )
    }
  }
}
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all `starterSections.test.ts` tests PASS, full suite still green.

- [ ] **Step 5: Wire `index.ts`**

```ts
// src/main/index.ts — diff: import
import { ensureVault } from './vault'
import { realVaultSyncDeps } from './vaultSync'
+import { seedStarterSections } from './starterSections'
```

```ts
// src/main/index.ts — diff: add right after the existing
// `store.markStuckInstallsFailed()` line, before `registerIpc({...})`
  store.markStuckInstallsFailed()

+  // Fire-and-forget (never awaited) so a slow/stuck skill download can never
+  // delay createWindow() below — seedStarterSections is fully awaited
+  // internally (deterministic/testable in isolation) but this call site
+  // deliberately doesn't await it, mirroring how ensureVault's failure mode
+  // is "logged, never fatal" a few lines above.
+  void seedStarterSections(store, { fetchImpl: fetch }, sectionsRoot, skillsRoot).catch((e: unknown) => {
+    console.error('seedStarterSections failed', e)
+  })
+
  registerIpc({
```

- [ ] **Step 6: Verify** — `npm run typecheck` clean (node + web). `npm run lint` — 0 errors in `starterSections.ts`/`index.ts`. `npm test` — full suite green.
- [ ] **Step 7: Checkpoint** — ask user before commit.

---

### Task 2: Caveman quick-switch button in `ChatView.tsx`'s header

**Files:**
- Modify: `src/renderer/src/lib/api.ts`, `src/renderer/src/components/ChatView.tsx`

**Interfaces:**
- Consumes: `api.skillListForSection`, `api.skillInstall`, `api.skillAttach`, `api.skillDetach` — all already exist (Phase 2), no new IPC channel needed. `CAVEMAN_SOURCE_URL` from `src/main/starterSections.ts` (Task 1) is the source of truth for the URL string; this task's renderer copy must stay byte-identical to it — the two are independent copies by this project's established convention (main-process runtime code is never imported into the renderer bundle), not a shared import.
- Produces: nothing consumed by another task — this is the terminal UI piece.

- [ ] **Step 1: Add the renderer's own `CAVEMAN_SOURCE_URL` copy**

```ts
// src/renderer/src/lib/api.ts — diff: add near MODELS/DEFAULT_MODEL
export const DEFAULT_MODEL = 'claude-sonnet-5'

+// Must stay byte-identical to src/main/starterSections.ts's CAVEMAN_SOURCE_URL
+// — this file keeps its own independent copy of the constant rather than
+// importing main-process code into the renderer bundle, same pattern as
+// every shared shape in this file (Section/Chat/Message, etc.).
+export const CAVEMAN_SOURCE_URL = 'https://github.com/JuliusBrussee/caveman'
+
export function modelLabel(id: string): string {
```

- [ ] **Step 2: Add the toggle state and handler to `ChatView.tsx`**

```tsx
// src/renderer/src/components/ChatView.tsx — diff: imports
-import { api, modelLabel, type Chat, type Message, type Section } from '../lib/api'
+import { api, CAVEMAN_SOURCE_URL, modelLabel, type Chat, type Message, type Section } from '../lib/api'
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: add near the top of the
// component, right after the existing `const [model, setModel] = useState(...)`
// declaration
  const [model, setModel] = useState(section.defaultModel)
+  const [caveman, setCaveman] = useState<
+    | { status: 'loading' }
+    | { status: 'busy' }
+    | { status: 'off' }
+    | { status: 'on'; skillId: number }
+  >({ status: 'loading' })
```

```tsx
// src/renderer/src/components/ChatView.tsx — diff: add a new effect, placed
// right after the existing "--- transcript loading ---" effect block
+  // --- caveman toggle: reflects this section's current attachment state ---
+  useEffect(() => {
+    let alive = true
+    setCaveman({ status: 'loading' })
+    void Promise.resolve().then(async () => {
+      if (!alive) return
+      try {
+        const skills = await api.skillListForSection(section.id)
+        if (!alive) return
+        const found = skills.find((s) => s.sourceUrl === CAVEMAN_SOURCE_URL)
+        setCaveman(found ? { status: 'on', skillId: found.id } : { status: 'off' })
+      } catch {
+        if (alive) setCaveman({ status: 'off' })
+      }
+    })
+    return () => {
+      alive = false
+    }
+  }, [section.id])
+
+  const onToggleCaveman = useCallback(async () => {
+    if (caveman.status === 'loading' || caveman.status === 'busy') return
+    const previous = caveman
+    setCaveman({ status: 'busy' })
+    try {
+      if (previous.status === 'on') {
+        await api.skillDetach(section.id, previous.skillId)
+        setCaveman({ status: 'off' })
+      } else {
+        // skillInstall dedupes by sourceUrl — if caveman is already installed
+        // for a different section, this resolves instantly with that same
+        // row instead of re-downloading (same behavior Section Builder's
+        // own skill-add flow already relies on).
+        const skill = await api.skillInstall({ name: 'caveman', sourceUrl: CAVEMAN_SOURCE_URL })
+        if (skill.status !== 'installed') {
+          setCaveman({ status: 'off' })
+          return
+        }
+        const res = await api.skillAttach(section.id, skill.id)
+        setCaveman(res.ok ? { status: 'on', skillId: skill.id } : { status: 'off' })
+      }
+    } catch (e: unknown) {
+      // ipcRenderer.invoke rejects on any main-process throw (GOTCHAS.md) —
+      // fall back to the pre-toggle state rather than leaving the button
+      // stuck on 'busy' forever.
+      console.error('caveman toggle failed', e)
+      setCaveman(previous)
+    }
+  }, [caveman, section.id])
```

- [ ] **Step 3: Render the button in the header**

```tsx
// src/renderer/src/components/ChatView.tsx — diff: header, right after the
// existing model-label span, before the Artifacts button
              <span className="font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
                {modelLabel(activeModel)}
              </span>
+              {caveman.status !== 'loading' && (
+                <button
+                  type="button"
+                  onClick={() => void onToggleCaveman()}
+                  disabled={caveman.status === 'busy'}
+                  title="Toggle terse (caveman) replies for this section"
+                  className={`font-display text-2xs font-medium uppercase tracking-[0.14em] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
+                    caveman.status === 'on' ? 'text-accent' : 'text-muted hover:text-primary'
+                  }`}
+                >
+                  Caveman {caveman.status === 'on' ? 'On' : 'Off'}
+                </button>
+              )}
              {artifacts.length > 0 && (
```

- [ ] **Step 4: Verify** — `npm run typecheck:web` clean. `npm run lint` — 0 errors in `api.ts`/`ChatView.tsx`. `npm test` — full suite green (no test files touched by this task). `npm run dev` — open any section, confirm "Caveman Off" (or "On" for Coding/Internship Tracker) appears in the header once the skill list loads; click it, confirm it flips and a message sent afterward is actually visibly compressed (or, if it isn't, that's the hook-vs-SDK risk design spec §5 flagged — note what you observe either way, don't assume).
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 3: `skillManager.ts` GitHub subpath support + caveman URL fix

**Added mid-execution, not in the original plan:** Task 2's manual verification found that `CAVEMAN_SOURCE_URL` (`https://github.com/JuliusBrussee/caveman`) points at a multi-skill bundle repo with no `SKILL.md` at its root — the repo hosts several sibling skills, each nested under its own subdirectory (`skills/caveman/`, `skills/caveman-commit/`, etc.). `installSkill`'s `validateSkill` step only ever checks the *extracted root* for `SKILL.md`, so every install of the bare repo URL fails today — silently breaking both Task 1's pre-attach to Coding/Internship Tracker and Task 2's toggle button. Confirmed live via the GitHub API: `skills/caveman/SKILL.md` exists at that exact nested path. The user chose to fix this properly (extend the installer) rather than defer caveman or find a different skill.

**Files:**
- Modify: `src/main/skillManager.ts`, `src/main/starterSections.ts`, `src/renderer/src/lib/api.ts`
- Test: `tests/skillManager.test.ts`

**Interfaces:**
- Consumes: nothing new from other tasks — this modifies `skillManager.ts`, which Task 1 already depends on via `installSkill`. Task 1's and Task 2's code do not change their own call signatures; only the `CAVEMAN_SOURCE_URL` *value* they use changes.
- Produces: `ParsedSkillSource` gains two new optional fields (`ref`, `path`); `parseGithubUrl`/`downloadAndExtract` transparently support a GitHub `/tree/<ref>/<path>` URL, extracting only that nested directory instead of the whole repo. No signature changes to `installSkill`, `resolveSkillSource`, or anything Task 1/2 already call — this is a pure enhancement to what URL shapes `installSkill` can resolve.

- [ ] **Step 1: Write failing tests**

```ts
// tests/skillManager.test.ts — diff: add inside the existing `describe('parseGithubUrl', ...)`
// block, as new `it(...)` cases (do not remove the two existing ones)
  it('parses owner/repo/ref/path from a GitHub /tree/<ref>/<path> URL', () => {
    expect(
      parseGithubUrl('https://github.com/JuliusBrussee/caveman/tree/main/skills/caveman')
    ).toEqual({
      owner: 'JuliusBrussee',
      repo: 'caveman',
      ref: 'main',
      path: 'skills/caveman'
    })
  })
```

```ts
// tests/skillManager.test.ts — diff: append this new describe block, after the
// existing `describe('installSkill', ...)` block, before `describe('linkSkillIntoSection', ...)`
describe('installSkill — GitHub subpath (tree) URLs', () => {
  it('installs a skill nested under a subdirectory of a multi-skill repo, without leaking sibling directories', async () => {
    // Simulates the caveman-shaped repo: several sibling skill dirs, only
    // one of which is the one actually requested.
    const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
    const wrapper = 'owner-repo-abc123'
    mkdirSync(join(src, wrapper, 'skills', 'caveman'), { recursive: true })
    writeFileSync(join(src, wrapper, 'skills', 'caveman', 'SKILL.md'), '# Caveman')
    mkdirSync(join(src, wrapper, 'skills', 'other-skill'), { recursive: true })
    writeFileSync(join(src, wrapper, 'skills', 'other-skill', 'SKILL.md'), '# Other')
    const tarFile = join(src, 'out.tar.gz')
    await tar.c({ gzip: true, file: tarFile, cwd: src }, [wrapper])
    const buf = readFileSync(tarFile)
    rmSync(src, { recursive: true, force: true })

    const result = await installSkill(
      {
        name: 'caveman',
        sourceUrl: 'https://github.com/JuliusBrussee/caveman/tree/main/skills/caveman',
        skillsRoot: workDir,
        slug: 'caveman'
      },
      deps(fetchReturningTarball(buf))
    )
    expect(result).toEqual({ ok: true, localPath: join(workDir, 'caveman') })
    expect(existsSync(join(workDir, 'caveman', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(workDir, 'caveman', 'other-skill'))).toBe(false)
    expect(existsSync(join(workDir, 'caveman', 'skills'))).toBe(false)
    expect(existsSync(join(workDir, 'caveman.staging'))).toBe(false)
  })

  it('fails cleanly with a reason when the requested subpath does not exist in the repo, and leaves no staging directory behind', async () => {
    const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
    const wrapper = 'owner-repo-abc123'
    mkdirSync(join(src, wrapper), { recursive: true })
    writeFileSync(join(src, wrapper, 'readme.txt'), 'nothing here')
    const tarFile = join(src, 'out.tar.gz')
    await tar.c({ gzip: true, file: tarFile, cwd: src }, [wrapper])
    const buf = readFileSync(tarFile)
    rmSync(src, { recursive: true, force: true })

    const result = await installSkill(
      {
        name: 'nope',
        sourceUrl: 'https://github.com/foo/bar/tree/main/skills/does-not-exist',
        skillsRoot: workDir,
        slug: 'nope'
      },
      deps(fetchReturningTarball(buf))
    )
    expect(result).toEqual({ ok: false, reason: expect.stringContaining('not found') })
    expect(existsSync(join(workDir, 'nope'))).toBe(false)
    expect(existsSync(join(workDir, 'nope.staging'))).toBe(false)
  })

  it('requests the specified ref (branch) in the tarball URL instead of the default branch', async () => {
    const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
    const wrapper = 'owner-repo-abc123'
    mkdirSync(join(src, wrapper, 'skills', 'x'), { recursive: true })
    writeFileSync(join(src, wrapper, 'skills', 'x', 'SKILL.md'), '# X')
    const tarFile = join(src, 'out.tar.gz')
    await tar.c({ gzip: true, file: tarFile, cwd: src }, [wrapper])
    const buf = readFileSync(tarFile)
    rmSync(src, { recursive: true, force: true })

    let seenUrl = ''
    const fetchImpl = (async (url: string) => {
      seenUrl = url
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () =>
          buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        text: async () => ''
      }
    }) as unknown as SkillManagerDeps['fetchImpl']

    await installSkill(
      {
        name: 'x',
        sourceUrl: 'https://github.com/foo/bar/tree/some-branch/skills/x',
        skillsRoot: workDir,
        slug: 'x'
      },
      deps(fetchImpl)
    )
    expect(seenUrl).toBe('https://api.github.com/repos/foo/bar/tarball/some-branch')
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: the new `parseGithubUrl` case returns `{owner, repo}` with no `ref`/`path` (subpath not yet parsed); the new `installSkill` subpath tests fail validation (`SKILL.md` not found at the extracted root, since nothing promotes the nested directory yet).

- [ ] **Step 3: Implement**

```ts
// src/main/skillManager.ts — diff: imports
-import { mkdir, rm, readdir, writeFile, symlink } from 'node:fs/promises'
+import { mkdir, rm, readdir, writeFile, symlink, rename } from 'node:fs/promises'
```

```ts
// src/main/skillManager.ts — diff: ParsedSkillSource gains two optional fields
export interface ParsedSkillSource {
  owner: string
  repo: string
+  /** branch/tag from a /tree/<ref>/<path> URL — absent for a plain repo URL (uses GitHub's default branch) */
+  ref?: string
+  /** subdirectory within the repo to install as the skill root — absent for a plain repo URL */
+  path?: string
}
```

```ts
// src/main/skillManager.ts — diff: parseGithubUrl gains subpath parsing.
// The base owner/repo regex is UNCHANGED (still the exact pattern that
// already passes every existing test) — a second, independent regex looks
// for a /tree/<ref>/<path> suffix anywhere in the URL.
export function parseGithubUrl(url: string): ParsedSkillSource | null {
  const m = url.match(/github\.com\/([^/]+)\/([^/#?]+)/i)
  if (!m) return null
  const owner = m[1]
  const repo = m[2].replace(/\.git$/, '')
+  const treeMatch = url.match(/\/tree\/([^/]+)\/([^#?]+)/i)
+  if (treeMatch) {
+    const path = treeMatch[2].replace(/\/+$/, '')
+    if (path) return { owner, repo, ref: treeMatch[1], path }
+  }
  return { owner, repo }
}
```

```ts
// src/main/skillManager.ts — diff: downloadAndExtract, full replacement of the function body
async function downloadAndExtract(
  source: ParsedSkillSource,
  destDir: string,
  deps: SkillManagerDeps
): Promise<void> {
  const refSegment = source.ref ? `/${source.ref}` : ''
  const tarballUrl = `https://api.github.com/repos/${source.owner}/${source.repo}/tarball${refSegment}`
  const res = await deps.fetchImpl(tarballUrl)
  if (!res.ok)
    throw new Error(
      `GitHub tarball fetch failed (HTTP ${res.status}) for ${source.owner}/${source.repo}`
    )
  const buf = Buffer.from(await res.arrayBuffer())

  if (!source.path) {
    // GitHub tarballs wrap contents in one top-level "<owner>-<repo>-<sha>/" dir.
    await mkdir(destDir, { recursive: true })
    const tmpFile = join(destDir, '.download.tar.gz')
    await writeFile(tmpFile, buf)
    await tar.x({ file: tmpFile, cwd: destDir, strip: 1 })
    await rm(tmpFile)
    return
  }

  // A subpath was specified (e.g. a repo that bundles several skills under
  // skills/<name>/) — tar has no notion of "extract only this one nested
  // directory and flatten it," so the whole tarball is extracted into a
  // sibling staging directory first, then that one subdirectory's contents
  // are promoted up to destDir. The staging dir is always cleaned up, on
  // both the success and the not-found path.
  const stagingDir = `${destDir}.staging`
  await rm(stagingDir, { recursive: true, force: true })
  await mkdir(stagingDir, { recursive: true })
  const tmpFile = join(stagingDir, '.download.tar.gz')
  await writeFile(tmpFile, buf)
  await tar.x({ file: tmpFile, cwd: stagingDir, strip: 1 })
  await rm(tmpFile)
  const sourceSubdir = join(stagingDir, source.path)
  if (!existsSync(sourceSubdir)) {
    await rm(stagingDir, { recursive: true, force: true })
    throw new Error(`Path "${source.path}" not found in ${source.owner}/${source.repo}`)
  }
  await rm(destDir, { recursive: true, force: true })
  await rename(sourceSubdir, destDir)
  await rm(stagingDir, { recursive: true, force: true })
}
```

(`installSkill`'s existing outer `try/catch` — `await rm(destDir, { recursive: true, force: true }).catch(() => {})` on any thrown error — already covers both branches unchanged; no edit needed there. `validateSkill` also needs no change: it always checks the final `destDir` for `SKILL.md`, which after the promote-subdirectory step correctly contains the skill's own root content.)

- [ ] **Step 4: Run to verify pass** — `npm test` → all new tests PASS, full suite still green.

- [ ] **Step 5: Point `CAVEMAN_SOURCE_URL` at the real skill path in both its independent copies**

```ts
// src/main/starterSections.ts — diff
-export const CAVEMAN_SOURCE_URL = 'https://github.com/JuliusBrussee/caveman'
+export const CAVEMAN_SOURCE_URL = 'https://github.com/JuliusBrussee/caveman/tree/main/skills/caveman'
```

```ts
// src/renderer/src/lib/api.ts — diff
-export const CAVEMAN_SOURCE_URL = 'https://github.com/JuliusBrussee/caveman'
+export const CAVEMAN_SOURCE_URL = 'https://github.com/JuliusBrussee/caveman/tree/main/skills/caveman'
```

Both files' existing tests that reference `CAVEMAN_SOURCE_URL` only check *presence in a skill list* or *dedup behavior* — none of `tests/starterSections.test.ts`'s existing assertions hardcode the URL string itself, so no other test file needs updating. Confirm this by re-running the full suite in Step 6, not by assuming it.

- [ ] **Step 6: Verify** — `npm run typecheck` clean (node + web). `npm run lint` — 0 errors in all four touched files. `npm test` — full suite green, confirm the new count.
- [ ] **Step 7: Checkpoint** — ask user before commit.

---

### Task 4: Manual verification + build gate

**Files:** none new.

- [ ] **Step 1: Full test suite** — `npm test` → all green (113 pre-existing plus `starterSections.test.ts`'s new tests — confirm the final count, don't just assume a number).
- [ ] **Step 2: Build gate** — `npm run build` → zero errors, zero warnings. Fix and re-run until clean.
- [ ] **Step 3: Manual walkthrough** — `npm run dev`:
  - Launch against a real profile (a fresh one, or your existing one — if your existing profile already has sections named the same as any starter section, expect those specific ones to be skipped per the dedup rule, and confirm that's actually what happens rather than a duplicate appearing).
  - Confirm all 7 starter sections (or however many weren't skipped) appear in the sidebar shortly after launch, each with its skills showing `installing` then settling to `installed` (or `failed` with a reason, retryable from the builder, if a URL is genuinely unreachable).
  - Open Coding and Internship Tracker — confirm the header shows "Caveman On" for both. Open Writing — confirm it shows "Caveman Off".
  - Send a message in a section with caveman on — read the actual response and confirm whether it reads noticeably terser than normal. This is the one thing design spec §5 explicitly could not resolve without live testing (whether caveman's hook-driven compression fires under the Agent SDK) — report exactly what you observe, not what should happen.
  - Click the caveman toggle in a section where it's off — confirm it flips to "On" and stays on after switching to a different chat/section and back.
  - Open Interview Prep, start a chat, and either paste a CV or answer however the agent asks — confirm on your NEXT chat in that same section that the agent doesn't ask again (i.e. it actually found and reused the saved file).
  - Confirm no regressions in Phase 1-6 flows: creating a brand-new section via the builder still works, deleting a chat still works, History and Brain screens still open.
- [ ] **Step 4: Checkpoint** — ask user; if approved, this is the Phase 7 milestone commit (title + bullet list of what shipped, no closing process/verification paragraph — see Global Constraints).
