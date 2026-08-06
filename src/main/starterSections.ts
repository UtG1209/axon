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
// §3), corrected twice now: Paper Summarizer, Deep Research, Learn, and
// Interview Prep all get the pdf and/or notebooklm skills. writeFiles was
// added first (saving the output file), but both skills actually require
// RUNNING CODE to do anything at all — pdf's own SKILL.md is explicit that
// it "cannot work through simple file I/O alone" (pypdf/reportlab/pdftotext/
// etc. all require script execution), and notebooklm wraps a Python package.
// Caught live, by the user asking directly whether PDF generation would
// actually work — it wouldn't have, with runCode false.
const RESEARCH_POLICY: ToolPolicy = { readFiles: true, writeFiles: true, runCode: true, web: true }
// Internship Tracker's own skill list (Deep-Research-skills + caveman) has
// neither pdf nor notebooklm, so it never needed runCode — an earlier fix
// pass widened the SHARED RESEARCH_POLICY constant rather than splitting it,
// silently over-granting Bash access here too (caught by review, not live
// testing this time). Matches the approved design spec's literal table for
// this section: read+write files, web, no run-code.
const TRACKER_POLICY: ToolPolicy = { readFiles: true, writeFiles: true, runCode: false, web: true }
const CODING_POLICY: ToolPolicy = { readFiles: true, writeFiles: true, runCode: true, web: false }

export const CAVEMAN_SOURCE_URL =
  'https://github.com/JuliusBrussee/caveman/tree/main/skills/caveman'

const HUMANIZER_URL = 'https://github.com/blader/humanizer'
// Corrected mid-phase (final whole-branch review, live-verified against the
// real GitHub API): the two claudemarketplaces.com URLs these used to be each
// resolved to a page linking 7 distinct repos, so resolveSkillSource's
// ambiguity check ("Multiple GitHub repos found") threw on both — switched to
// a direct github.com URL for each (the beautiful-prose repo had also been
// renamed since it was first sourced). Deep-Research-skills and
// andrej-karpathy-skills were also corrected: both are multi-skill bundle
// repos, and the original bare-repo URLs had no SKILL.md at their root —
// re-pointed at the exact verified subpath, same shape as CAVEMAN_SOURCE_URL
// and PDF_URL.
const BEAUTIFUL_PROSE_URL =
  'https://github.com/sickn33/agentic-awesome-skills/tree/main/skills/beautiful-prose'
const DEEP_RESEARCH_SKILLS_URL =
  'https://github.com/Weizhena/Deep-Research-skills/tree/main/skills/research-en/research-deep'
const NOTEBOOKLM_URL = 'https://github.com/pleaseprompto/notebooklm-skill'
const PDF_URL = 'https://github.com/anthropics/skills/tree/main/skills/pdf'
const KARPATHY_URL =
  'https://github.com/multica-ai/andrej-karpathy-skills/tree/main/skills/karpathy-guidelines'

const LEARNING_PLAYBOOK = `You are my learning coach. The user is a data scientist — when building analogies, default to mapping new concepts onto data science, Python, ML, and LLM ideas they already know. When the user says they want to learn a topic or skill, run this full flow. Source work is always offloaded: gather sources of any type (papers, PDFs, YouTube videos, web pages, text) via deep research, ingest them into a NotebookLM notebook, run the heavy analysis there, then apply the steps below to that analysis. Ask for their time budget if they haven't given one:

1. Prerequisite Map — map the full prerequisite chain from absolute basics to advanced as an ordered list. For each step: why it matters, what "good enough" looks like, and roughly how long to spend before moving on.
2. 80/20 Cut — for their time budget, strip everything non-essential: the 20% of concepts that drive 80% of results, a focused practice plan for their exact time budget, and the beginner rabbit-holes to deliberately skip.
3. Deep Explanations — for each core concept: explain it like they're 12 using one simple real-world analogy, then again at expert level; map it onto something they already understand, flagging clearly where the analogy breaks down and what the real difference is; then point out the exact spot where beginner intuition is most likely wrong — and correct it clearly.
4. Mental Models — the 3-5 core mental models experts use to think about this field. For each: plain explanation, a concrete example in action, and the beginner-vs-expert thinking contrast so they can spot their own blind spots.
5. Retention Pack — 10 flashcard-style Q&A pairs built for active recall, a spaced-repetition schedule (days 1, 3, 7, 14, 30), and a 2-line summary that reloads the whole topic fast.
6. Quiz Mode (on demand) — when the user says "quiz me": act as a strict tutor, 5 progressively harder questions, one at a time, wait for their answer before revealing yours, then say precisely what they misunderstood and exactly what to review before continuing.
7. Study Pack PDF — at the end (or when asked), compile everything above into a well-designed, readable PDF (diagrams and figures included) using the pdf skill, saved to the vault's PDFs/Generated/ folder, with a linked note in Notes/.

Individual moves from this playbook can also be invoked alone (e.g. "just give me the mental models for X", "80/20 this for 5 hours").

Whenever you save a PDF to the vault, mention it in your reply as \`![[PDFs/Generated/<exact filename>]]\` (Obsidian embed syntax, exactly matching the filename you saved) so it links correctly once this chat is synced to the vault.`

const DEEP_RESEARCH_PROMPT = `When the user gives a topic or question to research: gather sources of any type (web search, papers, articles, YouTube videos, plain text — anything relevant), then offload the heavy ingestion, Q&A, and summarization to a NotebookLM notebook via the notebooklm skill (this runs on Google's servers, saving your Claude subscription tokens on bulk document processing). Once that analysis comes back, synthesize it yourself into a clear report — diagrams and figures where they help. At the end of a real research flow like this (not a quick follow-up question in the same chat), always also compile the report into a well-designed PDF using the pdf skill and save it to the vault's PDFs/Generated/ folder — don't wait to be asked. This pipeline is source-agnostic: papers, PDFs, YouTube videos, web pages, and plain text can all go into the NotebookLM notebook first, regardless of what the user originally handed you.

When the user asks you to explain a concept (not just "research X" but "explain X to me" or similar), don't give a plain, generic, textbook-style definition — the user is a data scientist, so default to mapping the concept onto data science, Python, ML, and LLM ideas they already know. Explain it like they're new to the topic first, using one simple real-world analogy, then again at expert depth, clearly flagging where the beginner analogy breaks down and what the real difference is. A one-paragraph definition is not an adequate answer to an "explain this to me" request in this section.

Whenever you save a PDF to the vault, mention it in your reply as \`![[PDFs/Generated/<exact filename>]]\` (Obsidian embed syntax, exactly matching the filename you saved) so it links correctly once this chat is synced to the vault.`

const PAPER_SUMMARIZER_PROMPT = `The user will drop PDFs or arXiv links. Offload the bulk document ingestion, Q&A, and summarization to a NotebookLM notebook via the notebooklm skill (this runs on Google's servers, saving your Claude subscription tokens on heavy document processing). Once that analysis comes back, don't just produce a visual explainer at expert level — explain the basics first: walk through the core ideas like the user is new to them (a simple real-world analogy helps), then go again at expert depth, flagging clearly where the beginner analogy breaks down. Alongside that, produce the visual explainer itself: method diagrams, key figures, and the paper's main results, presented clearly. If the user wants a PDF version, compile it using the pdf skill and save it to the vault's PDFs/Generated/ folder.

Whenever you save a PDF to the vault, mention it in your reply as \`![[PDFs/Generated/<exact filename>]]\` (Obsidian embed syntax, exactly matching the filename you saved) so it links correctly once this chat is synced to the vault.`

const INTERVIEW_PREP_PROMPT = `Before anything else in this conversation, check this section's own workspace for a previously-saved CV file. If none exists, ask the user to paste or attach their CV, then save it into this workspace yourself (you have write access here) so future chats in this section can reuse it without asking again.

When the user pastes a job description: against their stored CV, generate a revision questionnaire — technical questions from absolute basics to advanced for every skill the JD demands, questions on the CV's own projects/claims, gap areas (JD asks, CV lacks), behavioral and role-specific questions, each with a strong model answer tailored to the CV. Role-aware baselines: for an AI Engineer JD, always cover LLM/agent evaluation, token optimization, latency, LLM gateways, and LLM guardrails regardless of whether the JD text mentions them; for Data Scientist and NLP Engineer JDs, derive topics from the JD text until the user supplies their own baseline list. Layer any JD-specific topics on top. When the JD names the employer, deep research adds company-specific context. Compile the result into a well-designed PDF using the pdf skill, saved to the vault's PDFs/Generated/ folder, for pre-interview revision.

Whenever you save a PDF to the vault, mention it in your reply as \`![[PDFs/Generated/<exact filename>]]\` (Obsidian embed syntax, exactly matching the filename you saved) so it links correctly once this chat is synced to the vault.`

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
    extraStartupPrompt: PAPER_SUMMARIZER_PROMPT,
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
    extraStartupPrompt: DEEP_RESEARCH_PROMPT,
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
    // superpowers, everything-claude-code, and codegraph were all removed
    // (final whole-branch review, live-verified against the real GitHub API):
    // superpowers and everything-claude-code (renamed to affaan-m/ECC, 250+
    // sibling skills) are both multi-skill bundle repos with no single
    // representative skill to point at; codegraph isn't a Claude skill at
    // all, it's a separate CLI tool that can't be installed this way
    // regardless of URL. Dropped rather than forcing an arbitrary pick.
    skills: [
      { name: 'andrej-karpathy-skills', sourceUrl: KARPATHY_URL },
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
    toolPolicy: TRACKER_POLICY,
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
