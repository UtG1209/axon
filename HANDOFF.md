# HANDOFF — read this first in any new Claude session

Written 2026-08-01 at the end of the session that designed and built Phase 1.
Updated 2026-08-01 at the end of the session that designed and built Phase 2.
Updated 2026-08-02 at the end of the session that designed and built Phase 3.
Updated 2026-08-02 at the end of the session that designed and built Phase 4.
Updated 2026-08-02 at the end of the session that designed and built Phase 5.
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
   Phase 5 additionally showed the *final whole-branch* review itself catches
   things per-task review structurally cannot: an unguarded `ensureVault`
   startup crash was only visible once every task's diff was read together.
3. Superpowers process skills (brainstorming, TDD, systematic-debugging,
   verification-before-completion, subagent-driven-development) apply to all work.
4. Design bar: never Inter, no template-card repetition, every screen ships
   loading/empty/error states. Research direction via Mobbin/Awwwards/Cosmos.
5. Log every gotcha in `docs/GOTCHAS.md` before ending a session.

## Where everything is

- App code: this repo. Phase 1 committed as `cfe405f`, Phase 2 as `efea672`,
  Phase 3 as `1db5c89`, Phase 4 as `f179b84` (bare message "Phase 4" — the
  user's own accidental commit, already pushed to `origin/main` by the time
  it was noticed, left as-is rather than rewriting pushed history). Phase 5
  is fully staged (`git add`), pending the same one-time commit approval —
  do not assume it's in `git log` yet, check first. **Going forward, Axon
  commit messages are title + one-sentence summary + bullet list of what
  shipped, with NO closing "Built via subagent-driven-development.../
  Verified..." paragraph** — the user explicitly asked for that trailing
  paragraph (present in the `efea672`/`1db5c89` commits) to stop.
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
- Phase 5 design + plan (executed, done):
  `docs/superpowers/specs/2026-08-02-axon-phase5-vault-design.md`,
  `docs/superpowers/plans/2026-08-02-axon-phase5-vault.md`. **Read this
  design spec knowing its stated default (`~/AssistantVault`) was
  overridden post-hoc — see the vault-path note below before trusting §2's
  literal path.**
- Execution ledgers: `.superpowers/sdd/2026-08-01-axon-phase1-core-chat/progress.md`,
  `.superpowers/sdd/2026-08-01-axon-phase2-sections/progress.md` (records 1
  Critical + 5 Important final-review findings, all fixed and re-verified —
  worth reading before assuming Phase 2 code is naive),
  `.superpowers/sdd/2026-08-01-axon-phase3-history/progress.md` (records 2
  Important final-review findings, both fixed and re-verified),
  `.superpowers/sdd/2026-08-02-axon-phase4-artifacts/progress.md` (6 tasks, a
  final review with 2 Important findings, a second fix wave from live user
  testing, and two same-day hotfixes — read it before assuming the artifacts
  pane is simpler than it looks),
  `.superpowers/sdd/2026-08-02-axon-phase5-vault/progress.md` (5 tasks, every
  single one needed a fix round — an inherited plan bug in Task 1, a flaky
  test in Task 2, a verified-sound disclosed deviation in Task 4, a missing
  `.catch()` in Task 5 — plus a final-review finding an unguarded `ensureVault`
  startup crash. Also records a plan-document formatting bug — a missing
  closing code fence — that had to be fixed mid-execution before Task 3's
  brief would even extract).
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
  that must run exactly once belongs in a plain callback, never inside one);
  Phase 5 added two more (a loose filename prefix match can delete a
  different chat's files if their slugs share a prefix from collision
  suffixing — match the full expected filename grammar, not just a prefix;
  SQLite's `datetime('now')` has only 1-second resolution, which breaks
  strict `>` timestamp-inequality comparisons when two calls land close
  together).
- **Vault path override (2026-08-02, post-Phase-5-completion):** the design
  spec's default (`~/AssistantVault`, home directory) was changed at the
  user's explicit request to `<repo-root>/AssistantVault` — inside this
  project folder, for easy inspection while testing without Obsidian
  installed. `src/main/index.ts` now computes `vaultPath` via
  `app.getAppPath()` (the directory containing `package.json` — stable
  during `npm run dev` regardless of launch-time cwd), not
  `app.getPath('home')`. `/AssistantVault/` was added to `.gitignore` — it
  will contain the user's real personal chat data the moment vault sync is
  used, and must never be committed. **This is a dev-time convenience, not
  a permanent decision** — `app.getAppPath()` resolves inside a packaged
  app's bundle/asar once Axon is ever built for distribution (no phase does
  this yet), so revisit this path choice before packaging is ever
  attempted; it was never re-litigated against the design spec's original
  home-directory default, just overridden by direct request.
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

Phases 1-4 done and user-verified end-to-end. Phase 5 done, automated gates
clean, **pending the user's manual walkthrough** (not yet run as of this
writing — see "Known gaps" below for what that walkthrough still needs to
specifically exercise).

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
  persist to a new `artifacts` table when Phase 4 shipped — since removed by
  Phase 5, see below. `agent.ts`'s system prompt now always tells the model
  to use fenced blocks for artifacts (see Gotchas — without this, the model
  sometimes invents its own wrapper syntax that Axon can't parse).
- **Phase 5**: an Obsidian vault, auto-created on app startup at
  `<repo-root>/AssistantVault` (see the vault-path override note above — the
  design spec's default was `~/AssistantVault`, changed post-hoc). Creation
  failure is logged, never blocks the app from starting (`src/main/index.ts`
  wraps `ensureVault` in try/catch — this was a final-review-only catch, see
  the Phase 5 ledger). A "Sync to vault" button in the sidebar header (next
  to History) syncs every chat with `updated_at > vault_synced_at` (or never
  synced) — everything else is skipped, so re-clicking with nothing changed
  costs nothing. Each synced chat becomes a note at a *stable* path
  (`Notes/<section-slug>/<chat-slug>.md`, reused on every re-sync, tracked
  via new `chats.vault_note_path`/`vault_synced_at` columns): frontmatter
  (section/date/model/tags) + a readable transcript + a `## Topics` section
  as `[[wikilinks]]`, generated by a one-shot `claude-haiku-4-5-20251001`
  call (`src/main/vaultSync.ts`'s `realVaultSyncDeps`) that's fully
  independent of the four-layer tool-policy lockdown — its own minimal,
  locked-down SDK options, never touching `agent.ts`/`toolPolicy.ts`. Inside
  a message, html/svg artifacts get replaced with a real file under
  `Visuals/` plus an `![[Visuals/...]]` embed link in the note; mermaid
  artifacts are left as a literal ` ```mermaid ` fence — Obsidian renders
  that natively, so no server-side rendering was needed at all (sidesteps
  mermaid.js requiring a DOM, unavailable in the main process). Deleting a
  chat deletes its note and Visuals files too (`chat:delete`'s cleanup is
  `await`ed, not fire-and-forget — a disclosed, reviewed, and final-review-
  reaffirmed deviation from the original plan, to avoid orphaning files on
  an app-quit race). **Phase 4's `artifacts` table is gone** — `DROP TABLE
  IF EXISTS artifacts` in `store.ts`, confirmed unused by two phases running
  (both Phase 4's rendering and Phase 5's export re-derive artifacts from
  message content directly; no read path was ever built for the table).
- 97 tests, clean typecheck/lint/build.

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
  observed, not actively fixed. `vaultSync.ts`'s own separate fence-matching
  regex has the identical stricter-than-rendering quirk, for the same reason.
- Old fenced blocks from before a given phase's detection logic shipped
  never get retroactively picked up by anything backfill-shaped — this
  applies fresh to Phase 5 too: a chat's note only reflects artifacts found
  by `embedArtifactsInMessage` at sync time, which uses the same live regex
  as always: if you re-sync an old chat, its old fenced blocks DO get picked
  up correctly (unlike Phase 4's now-deleted `artifacts` table, sync-time
  extraction isn't a one-time write), so this note is narrower than Phase 4's
  original version of it — there's no longer a separate persisted-record gap
  to worry about, since nothing is written once-and-never-revisited anymore.

**Phase 5 known gaps, deliberately deferred (final-review minors, not bugs):**
- **The manual walkthrough has not been run yet as of this writing** — do
  not assume vault sync works end-to-end in the real app just because
  automated gates are clean. Task 6 of the Phase 5 plan lists exactly what
  to exercise (vault creation, sync/re-sync/no-op-sync, artifacts, delete
  cascade); the user was walked through it without Obsidian installed,
  verifying by reading files directly instead of opening a real vault.
- A sync can mark a chat "current" (writes `vault_synced_at`) for content
  that doesn't include a message sent DURING that sync's multi-second
  topic-extraction call — self-heals the moment any later message arrives
  (since `updated_at` moves forward past the already-recorded
  `vault_synced_at`), but there's a real window where the note is briefly
  stale relative to a message the user thinks already got synced.
- Note frontmatter's `date:` field is the raw UTC calendar date from
  SQLite's `datetime('now')` (`createdAt.slice(0, 10)`), while the rest of
  the app (`relativeTime`/`parseUtc` in `api.ts`) correctly converts to the
  user's local time zone for display — an evening chat can get a `date:`
  one day ahead of what Axon's own UI shows for the same chat, for any user
  west of UTC. Spec-conformant (design spec §5 asked for exactly this), not
  an implementation bug — just a spec choice worth knowing about.
- `vault:sync` has no main-process re-entrancy guard (unlike `chat:send`/
  `chat:delete`, which use the `inFlight` set) — relies entirely on the
  sidebar button's `disabled` state. Not reachable today (nothing else can
  trigger a sync), but if a second trigger point is ever added, two
  overlapping runs could hand the same note path to two different chats
  before either finishes writing.

## What's next: Phase 6 — Brain graph

Spec §11 phase list, next up: an interactive force-directed graph of the
whole vault (spec §7's "Brain graph screen") — typed/colored nodes (chat
notes, paper summaries, topics, visuals, PDFs), edges from the `[[wikilinks]]`
Phase 5's topic-extraction pass already writes into every synced note,
search-to-highlight, topic filtering. The graph is built by parsing the vault
**from disk** (markdown links + tags), with a SQLite FTS index refreshed on
file changes — per spec §7, this is a genuinely different data source than
everything built so far (every prior phase read/wrote the app's own SQLite
db directly; this phase reads markdown files Phase 5 already writes,
independent of whether Axon itself synced them or a human edited them
directly in Obsidian). Worth explicitly deciding in the Phase 6 brainstorm
whether "notes added manually in Obsidian" (mentioned in spec §7 as
something the parser should pick up) is in scope for a first version, or a
deliberate v2 deferral — nothing in Phase 1-5 has ever needed to read
arbitrary user-authored files, so this would be a new capability, not an
extension of an existing one.

Process: same as Phases 1-5 — brainstorm/design → writing-plans →
subagent-driven execution (Opus 5 = integration/design-heavy tasks, Sonnet 5
= well-specified tasks, task review + final whole-branch review, no commits
until explicit approval at the end). **The user has said "subagent driven
always" multiple times (Phases 2, 3, 4) — but also, in Phase 5, corrected a
controller for wrongly treating that as blanket permission to start
*executing* a plan the moment it's written, without being asked. These are
two different decisions: skip asking which execution mode once the user
says to proceed, but still confirm they want a freshly-written plan executed
at all before dispatching Task 1 — do not conflate the two again.**

**Process notes for whoever runs Phase 6, refined four times now (Phase 2 → 3 → 4 → 5):**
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
  on; this has now happened **three times** (Phase 3, Phase 4, and again in
  Phase 5 — this time *before any subagent had even run*, attributed by a
  harness-level system reminder to "the user or a linter" with an
  instruction not to mention it, which was not followed — see
  `docs/GOTCHAS.md`'s Phase 5 section). No root cause has ever been
  identified across all three occurrences. Treat this as a standing,
  unsolved risk, not a closed incident.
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
- **Every single task in Phase 5 needed a fix round** — a new record; no
  prior phase had a 100% fix-round rate across all its tasks. Worth
  internalizing as the actual baseline expectation for this project's plans,
  not an anomaly: an inherited plan defect (Task 1's Visuals-cleanup
  filename collision — the plan's own reference code was wrong, same
  pattern as Phase 2's `local_path` bug), a flaky plan-authored test (Task 2
  — SQLite timestamp resolution), a disclosed-and-verified-sound deviation
  where the brief's own prescribed code failed the brief's own test (Task 4
  — fire-and-forget vs. `await`ed vault cleanup), and a missing `.catch()`
  in the brief's own example code (Task 5). None were implementer errors;
  all were caught by the review loop working as designed. Plans this
  detailed are still not infallible — write the tests as carefully as the
  implementation, because the plan's own test code ships as-is more often
  than not.
- **A plan DOCUMENT itself can have a bug that blocks tooling**, independent
  of anything code-related: Phase 5's plan had a missing closing code fence
  (lost during an earlier self-review edit) that silently merged two
  Markdown code blocks into one, which broke `task-brief`'s fence-tracking
  parser for every task heading after the broken region — `task 3 not found`
  with no indication why. If a task extraction fails with a "not found"
  error despite the heading clearly being present in the file, suspect
  fence-balance before assuming the heading text itself is wrong; count
  ` ``` ` lines with `awk` up to the target heading and confirm an even
  total.

## Longer-term queue (from spec + user asks across Phase 1-5 sessions)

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
- Caveman as per-section toggle (ON: Coding, Internship Tracker; OFF: prose
  sections).
