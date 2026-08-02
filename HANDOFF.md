# HANDOFF — read this first in any new Claude session

Written 2026-08-01 at the end of the session that designed and built Phase 1.
Updated 2026-08-01 at the end of the session that designed and built Phase 2.
Updated 2026-08-02 at the end of the session that designed and built Phase 3.
Updated 2026-08-02 at the end of the session that designed and built Phase 4.
Read `CLAUDE.md` (onboarding + hard rules) and this file before doing anything.

## Who the user is

Data scientist; frontend is Claude's job. Targets AI Engineer / Data Scientist /
NLP Engineer roles; applying to US Summer-2027 internships (international
candidate — OPT/CPT matters). Prefers terse replies: the **caveman** skill is
installed globally and should be active by default ("normal mode" disables).

## Non-negotiable user rules

1. **NEVER `git commit` unless the user explicitly approves in the moment** —
   even when a skill/workflow says to commit (subagent-driven-development's
   default of "implementer commits per task" was overridden this session:
   implementers staged only, controller diffed via `git write-tree` snapshots
   instead of commit ranges, and the single approved commit happened only at
   the very end). Staging is fine. (Phase 1's single commit `cfe405f`, Phase
   2's `efea672`, and Phase 3's `1db5c89` were all one-time explicit
   approvals, no co-author line by request every time.)
2. Mandatory workflow for every feature: brainstorm/plan → implement with
   sub-agents (user likes Opus 5 for hard tasks, Sonnet 5 for well-specified
   ones) → code-review agent per task → build-check agent (zero errors, zero
   warnings) → user tests manually. **User testing has repeatedly surfaced
   real bugs the automated review loop couldn't (session-resume-across-cwd in
   Phase 2, and in Phase 4: a delete-chat FK violation and the model not
   using the expected artifact fence format) — never treat "final review
   clean" as "done," the manual pass is load-bearing, not a formality.**
3. Superpowers process skills (brainstorming, TDD, systematic-debugging,
   verification-before-completion, subagent-driven-development) apply to all work.
4. Design bar: never Inter, no template-card repetition, every screen ships
   loading/empty/error states. Research direction via Mobbin/Awwwards/Cosmos.
5. Log every gotcha in `docs/GOTCHAS.md` before ending a session.

## Where everything is

- App code: this repo. Phase 1 committed as `cfe405f`, Phase 2 as `efea672`,
  Phase 3 as `1db5c89`. Phase 4 is fully staged (`git add`), user-verified,
  pending the same one-time commit approval as the prior three phases — do
  not assume it's in `git log` yet, check first.
- Spec (the product bible — read before touching any future phase):
  `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md`
- Phase 1 plan (executed, done):
  `docs/superpowers/plans/2026-08-01-axon-phase1-core-chat.md`
- Phase 2 design + plan (executed, done):
  `docs/superpowers/specs/2026-08-01-axon-phase2-sections-design.md`,
  `docs/superpowers/plans/2026-08-01-axon-phase2-sections.md`
- Phase 3 design + plan (executed, done):
  `docs/superpowers/specs/2026-08-01-axon-phase3-history-design.md`,
  `docs/superpowers/plans/2026-08-01-axon-phase3-history.md`
- Phase 4 design + plan (executed, done):
  `docs/superpowers/specs/2026-08-02-axon-phase4-artifacts-design.md`,
  `docs/superpowers/plans/2026-08-02-axon-phase4-artifacts.md`
- Execution ledgers: `.superpowers/sdd/2026-08-01-axon-phase1-core-chat/progress.md`,
  `.superpowers/sdd/2026-08-01-axon-phase2-sections/progress.md` (records 1
  Critical + 5 Important final-review findings, all fixed and re-verified —
  worth reading before assuming Phase 2 code is naive),
  `.superpowers/sdd/2026-08-01-axon-phase3-history/progress.md` (records 2
  Important final-review findings, both fixed and re-verified),
  `.superpowers/sdd/2026-08-02-axon-phase4-artifacts/progress.md` (the
  longest one yet — 6 tasks, a final review with 2 Important findings, a
  second fix wave from live user testing, and two same-day hotfixes; read
  it before assuming the artifacts pane is simpler than it looks).
- Gotchas: `docs/GOTCHAS.md` — Phase 2 added two load-bearing ones (SDK
  session resume is scoped to `cwd`, `fs.symlink('', ...)` doesn't throw on
  macOS); Phase 3 added two more (`ipcRenderer.invoke` rejects on a
  main-process throw — a design spec claimed otherwise and was wrong;
  `MessageList` has no built-in empty state, every consumer must provide its
  own); Phase 4 added three more (foreign keys are enforced by this
  better-sqlite3 build — deleting a parent row needs its children deleted
  first, or it throws; a model given no format guidance will invent its own
  artifact-wrapper syntax instead of using fenced code blocks; React 18
  StrictMode double-invokes `setState` updater functions, so any side effect
  that must run exactly once belongs in a plain callback, never inside one).
- `dashboard/` = full copy of the user's AI Dashboard app (its `.env` is
  git-ignored; original repo still at `~/cursor/AI Dashboard`). Long-term: the
  dashboard becomes a **section** inside Axon (likely webview embed + Axon
  managing its Express backend).
- **`.gitignore` incident (fixed, worth knowing about):** partway through the
  Phase 3 session, a `/docs/*` line the user had added while editing the file
  themselves turned out to have silently blocked `git add` on new docs since
  sometime during Phase 2 — the Phase 2 design/plan docs had been written and
  staged but never actually landed in a commit (lost from `git log` entirely,
  though the files existed on disk). Recovered by removing the line (user
  confirmed) and re-staging both phases' docs. If a doc you expect to find in
  `git log` isn't there, check `.gitignore` before assuming it was never
  written.

## State of the app

Phases 1-4 done and user-verified end-to-end.

- **Phase 2**: sections (schema + migration), per-section tool policy
  enforced and confirmed live (a "Run code" section actually executed `pwd`,
  scoped to its own workspace dir — chat-only is now just the all-flags-off
  policy, not a hardcoded special case), skill installer (download → validate
  → symlink, retry, crash recovery, cross-section install sharing), sections
  rail + nested-chat-list sidebar, delete-chat, Section Builder modal.
- **Phase 3**: History screen (every chat across every section, grouped,
  searchable, read-only preview, jump back in) reachable from a sidebar link;
  "+ Add context" in the composer (pre-first-message only, like the model
  picker) — picks a past chat, formats its transcript, inserts it into the
  draft as plain editable text (no hidden system-prompt injection — fully
  visible and editable before send, confirmed to survive the retry-on-failure
  path intact).
- **Phase 4**: chat messages render real markdown (react-markdown +
  remark-gfm + rehype-highlight — bold/lists/headings/highlighted code,
  deliberately no `rehype-raw`, so literal inline HTML in a message still
  stays escaped). A fenced ` ```html `/` ```svg `/` ```mermaid ` block
  renders as a clickable chip that opens a second "Artifacts" pane in chat
  view: html/svg render in a sandboxed `<iframe>` (`sandbox="allow-scripts"`
  only, no `allow-same-origin`, strict inline CSP blocking all network
  access — confirmed live that an artifact referencing an external URL
  actually fails to load, not just coded to); mermaid renders directly to
  SVG (`securityLevel: 'strict'`, no sandbox needed — its parser never
  executes the diagram text as code). The pane auto-opens the first time an
  artifact appears mid-stream, has a tab strip (titles like "HTML 1",
  "Diagram 2", sequential per chat), and a header "Artifacts (N)" toggle to
  reopen it once collapsed — clicking a chip also reopens the pane and jumps
  to that specific artifact. `HistoryScreen` reuses the same pane. Artifacts
  persist to a new `artifacts` table (write-only from the app's own
  perspective — nothing reads it back; it exists for Phase 5's future vault
  export). `agent.ts`'s system prompt now always tells the model to use
  fenced blocks for artifacts (see Gotchas — without this, the model
  sometimes invents its own wrapper syntax that Axon can't parse).
- 76 tests, clean typecheck/lint/build.

**Known gaps, deliberately deferred (not bugs, scope decisions):**
- No section editing after creation (name/icon/color/tool-policy/model/skills
  are all fixed at creation). Only mitigation: a failed skill install can be
  retried from within the builder before the section is finalized. Needs its
  own small plan whenever it's wanted.
- No UI to browse/reuse an already-installed skill by name — you always paste
  a URL; the backend dedupes by URL so re-pasting the same URL into a second
  section reuses the existing install (no re-download), but there's no picker.
- Deleting a section (backend + IPC exist, no UI) would silently drop its
  chats out of History's grouping — `groupChatsBySection` only shows chats
  whose section still exists. Latent until a delete-section UI ships; note it
  in that phase's design rather than rediscovering it.
- A `Continue this chat` jump from History into a different section shows a
  one-frame flash of the previously-active section's chat list before the
  new section's list loads (same underlying pattern already existed for plain
  sidebar section switches in Phase 2; History just makes it more visible).
  Cosmetic, not incorrect.
- No live-executing React/JSX artifacts (v1 supports html/svg/mermaid only —
  a `jsx`/`react`-tagged fence falls through to an ordinary syntax-highlighted
  code block, not a blank pane). Would need bundling a JS transpiler into the
  sandboxed frame for a use case no current section actually needs yet.
- `extractArtifacts`'s fence-counting regex is slightly stricter than the
  markdown renderer's own fence-language detection (see
  `src/renderer/src/lib/extractArtifacts.ts`'s comment on `FENCE_RE`) — a
  fence with trailing text on the info-string line (e.g. `` ```html foo ``)
  would render a clickable chip but not be counted, producing a title
  mismatch. Mitigated by the system-prompt instruction; no concrete failure
  observed, not actively fixed.
- Pre-Phase-4 chats never get retroactive `artifacts` rows (forward-only, no
  backfill migration) — an old fenced block still renders fine (it's just an
  ordinary fence to the new markdown renderer), it just never got a live pane
  when it was originally sent, and its `artifacts` table rows don't exist for
  Phase 5's future export to find.

## What's next: Phase 5 — Vault

Spec §11 phase list, next up: create an Obsidian vault (default
`~/AssistantVault`, `.obsidian` config so it opens directly), sync chats as
wikilinked markdown notes (`Notes/<Section>/<chat-title>.md`, frontmatter +
readable transcript, an end-of-chat model pass extracts topics/papers/concepts
into `[[wikilinks]]`), and export artifacts/PDFs into `Visuals/`/`PDFs/`
(spec §7). This is the first phase to actually consume the `artifacts` table
Phase 4 built write-only — read `store.ts`'s `recordArtifacts` and the
Phase 4 design spec §5 before assuming a read path needs inventing from
scratch; it doesn't have one yet (`listArtifactsForChat` was deliberately
cut during Phase 4 planning since nothing needed it then — Phase 5 is where
that decision gets revisited). Also: Phase 4's `artifacts` rows only exist
forward from Phase 4's ship date — no backfill for older chats' fenced
blocks, worth deciding whether that's in scope to fix here or stays deferred.

Process: same as Phases 1-4 — brainstorm/design → writing-plans →
subagent-driven execution (Opus 5 = integration/design-heavy tasks, Sonnet 5
= well-specified tasks, task review + final whole-branch review, no commits
until explicit approval at the end). **The user has said "subagent driven
always" three times now (Phase 2, 3, 4) and finds being asked again
irritating — do not ask, just execute subagent-driven-development once a
plan is written.**

**Process notes for whoever runs Phase 5, refined three times now (Phase 2 → 3 → 4):**
- subagent-driven-development is adapted to respect the no-commit rule:
  implementers stage only (`git add`), the controller diffs via `git
  write-tree` snapshots instead of commit ranges, and the single approved
  commit happens only at the very end (see any phase's ledger for the
  exact mechanism). Reuse this, don't re-derive it.
- Implementers keep running forbidden exploratory git commands mid-task
  (`git reset`, and — repeatedly, four times across Phase 2-4 — `git
  stash`/`git stash pop`) despite explicit instructions not to, usually while
  trying to diff against a "clean" baseline. Every incident so far has been
  self-disclosed and verified harmless, but don't expect a stronger warning
  to prevent the next one — the actual mitigation is structural: run
  `git add -u -- ':!.gitignore'` defensively after **every** implementer
  report, before generating that task's review diff, from Task 1 onward.
  Phase 4 also had a `.gitignore` line reappear mid-Task-1 with no
  explanation in the implementer's own report — also check `git diff
  .gitignore` (not just re-`add`) after every report, every phase, from now
  on; this has now happened twice (Phase 3, Phase 4) for no diagnosed reason.
- A design spec asserting "this call can't fail in a way the renderer needs
  to handle" is a claim, not a fact — Phase 3's final review caught exactly
  this being wrong about `ipcRenderer.invoke` (see the `GOTCHAS.md` entry).
  Sanity-check such claims in the plan against how the actual API behaves
  before treating "no error handling needed here" as settled.
- The `react-hooks/set-state-in-effect` misapplied-`eslint-disable` mistake
  recurred *three times* in Phase 4 alone (`MermaidDiagram.tsx`, then
  `HistoryScreen.tsx` reproducing the identical mistake even after Task 4's
  fix was already in the same plan's ledger, then almost a third time in the
  fix-wave-2 dispatch until explicitly warned against in the dispatch prompt
  itself). The rule: a synchronous `setState` with a genuine async boundary
  later in the same effect needs the `void Promise.resolve().then(async () =>
  {...})` wrap (see `App.tsx`); a synchronous `setState` with *no* async work
  anywhere in that effect is the one case where a disable comment is correct
  (see `MessageList.tsx`'s `firstId` effect, or Phase 4's `ArtifactsPane.tsx`
  `jumpToTitle` effect). Every dispatch prompt for a task or fix that touches
  a `useEffect` should state which of the two cases applies, explicitly, by
  name — don't rely on the implementer picking the right precedent.
- User manual testing is not a formality — it found two real Phase-4 bugs
  the entire review pipeline (6 task reviews + 1 final whole-branch review +
  1 fix-wave re-review) missed entirely: (1) `deleteChat` threw a foreign-key
  error for any chat with a recorded artifact, because the new `artifacts`
  table's FK-referencing rows were never deleted alongside their parent chat
  — caught only because the user tried to delete a real chat with a real
  artifact in it; (2) the model, given no format guidance, invented its own
  `<artifact>`-tag wrapper instead of a fenced code block, so the whole
  pane/detection pipeline silently never triggered — caught only by the user
  actually reading a real response. Neither was reachable from a diff-only
  review; both needed the running app. Budget for at least one more
  user-testing-driven fix round after "final review clean," not zero.

## Longer-term queue (from spec + user asks across Phase 1-4 sessions)

- Starter sections (Phase 7, not yet): Writing (humanizer, beautiful-prose),
  Paper Summarizer, Deep Research, Coding (superpowers, everything-claude-code,
  karpathy, codegraph), Learn (7-prompt Learning Playbook → PDF study packs,
  spec Appendix A), Interview Prep (JD+CV → questionnaire PDF; AI-Engineer
  baseline: LLM/agent evaluation, token optimization, latency, gateways,
  guardrails), Internship Tracker (~95-company watchlist, SimplifyJobs repo +
  InternDock sources, OPT/visa field). The section *mechanism* exists (Phase
  2), so these could technically be hand-created early via the builder if the
  user wants to start using them before Phase 7 formally seeds them — ask
  before doing this proactively, it's their call on sequencing.
- Custom skills to build: notebooklm (wraps teng-lin/notebooklm-py),
  yt-video-search (yt-dlp), yt-research-pipeline.
- In-app brain graph with search-to-highlight (Phase 6, after the vault
  exists — Phase 5).
- Caveman as per-section toggle (ON: Coding, Internship Tracker; OFF: prose
  sections).
