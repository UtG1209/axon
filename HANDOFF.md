# HANDOFF — read this first in any new Claude session

Written 2026-08-01 at the end of the session that designed and built Phase 1.
Updated 2026-08-01 at the end of the session that designed and built Phase 2.
Updated 2026-08-02 at the end of the session that designed and built Phase 3.
Updated 2026-08-02 at the end of the session that designed and built Phase 4.
Updated 2026-08-02 at the end of the session that designed and built Phase 5.
Updated 2026-08-05 at the end of the session that designed and built Phase 6.
Updated 2026-08-06 at the end of the session that designed and built Phase 7
and fixed a real security incident found via live use.
Updated 2026-08-08 at the end of the session that wired the SDK's real
`sandbox` option into `agent.ts` for real, OS-level Bash filesystem
confinement (Phase 9).
Updated 2026-08-09 at the end of the session that enabled the SDK's
`Skill` tool for sections with attached skills, live-verified against the
real SDK (Phase 10).
Updated 2026-08-10 at the end of the session that live-confirmed
`sandbox.network` does NOT confine `WebFetch`/`WebSearch` (Phase 11).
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
  it was noticed, left as-is rather than rewriting pushed history), Phase 5
  as `b75a950`, Phase 6 as `2875778` (bare message "phase 6" — the user's
  own commit again, same as Phase 4, left as-is). **Axon commit messages are
  title + one-sentence summary + bullet
  list of what shipped, with NO closing "Built via
  subagent-driven-development.../Verified..." paragraph** — the user
  explicitly asked for that trailing paragraph (present in the
  `efea672`/`1db5c89` commits) to stop; `b75a950` was the first commit to
  follow the new style.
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
- Phase 6 design + plan (executed, done):
  `docs/superpowers/specs/2026-08-04-axon-phase6-braingraph-design.md`,
  `docs/superpowers/plans/2026-08-04-axon-phase6-braingraph.md`.
- Phase 7 design + plan (executed, done):
  `docs/superpowers/specs/2026-08-05-axon-phase7-starter-sections-design.md`,
  `docs/superpowers/plans/2026-08-05-axon-phase7-starter-sections.md`
  (4 tasks — Task 3, GitHub subpath skill installs, was inserted mid-
  execution once a real bug made it necessary). **This phase also contains
  a security incident and its fix, which is not in the plan document at
  all** — it was found via live use after the planned work was done, fixed
  directly in `src/main/agent.ts`/`tests/agent.test.ts` across four review
  rounds, and is documented in full in `docs/GOTCHAS.md`'s Phase 7 section
  and `CLAUDE.md`'s Hard Rule 6, not in any spec/plan file.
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
  `.superpowers/sdd/2026-08-04-axon-phase6-braingraph/progress.md` (5 tasks,
  each individually approved with only Minor findings — a real change from
  Phase 5's 100% fix-round rate — but the *final whole-branch* review found
  a genuine Critical bug no per-task review could see: `react-force-graph-2d`
  silently mutates the graph data it's handed, which broke topic-cluster
  filtering and caused a per-keystroke re-layout; see "Process notes" further
  down for the actual lesson). This ledger was deleted once the Phase 6
  commit (`2875778`) landed — its record now lives in git history, matching
  every prior phase.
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
  together); Phase 6 added four more (`react-force-graph-2d` mutates the
  `graphData` you hand it in place — a real Critical bug, topic-cluster
  filtering silently broken from the first commit, caught only by the
  final whole-branch review since this project has no renderer test
  coverage for that screen; `git stash` mid-task unstaging already-approved
  files recurred a *fifth* time despite explicit warnings every phase since
  Phase 2; a wikilink-extraction regex with no closing-bracket requirement;
  no verified way to manually test this Electron app existed before this
  phase — worth `/run-skill-generator` next phase).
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

Phases 1-5 done and user-verified end-to-end, committed as `b75a950`.
Manual testing (without Obsidian installed — verified by reading vault
files directly) also surfaced and got two live fixes: the sync button's
result label was staying stuck forever instead of reverting, and mermaid
diagrams in the artifacts pane had no way to zoom in — both fixed
(`ChatSidebar.tsx` auto-resets via a timer now; `MermaidDiagram.tsx` gained
scroll/pinch zoom, 0.5x-4x, double-click to reset) and confirmed working
before the commit landed.

Phase 6 is code-complete, automated-gates-clean (113 tests, zero-warning
build), and committed as `2875778` — **pending the user's manual
walkthrough** (not yet run as of this writing, same "don't assume it works
just because gates are clean" caveat as every prior phase). The implementation went through an
unusually thorough automated verification pass of its own: three separate
Playwright-driven real-Electron-app sessions across Tasks 4, 5, and the
final-review fix round, including a genuine quantitative before/after
measurement of the fixed jitter bug (~1.3x pixel delta on keystroke
post-fix vs. ~50-80x pre-fix). One thing that automated pass did NOT
exercise live: the empty-vault state (this session's dev vault already had
synced notes) — it's been independently code-reviewed twice as
structurally correct, but nobody has actually watched it render.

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
- **Phase 6**: a "Brain" screen reachable via a new sidebar link (mutually
  exclusive with History — both live in `App.tsx`'s mode-swap). Parses the
  vault fresh from disk every time the screen opens (`src/main/
  vaultGraph.ts`, Electron-free, hand-rolled frontmatter/wikilink/embed
  extraction, never crashes on a bad file) into a node/edge graph — chat
  notes, topics from `[[wikilinks]]`, visual-artifact embeds, type-prefixed
  ids (`note:`/`topic:`/`visual:`) so a topic label can never collide with
  a chat title. A new SQLite FTS5 table (`vault_fts`, `store.ts`) is
  rebuilt on every parse and backs search-to-highlight. Rendered via the
  new `react-force-graph-2d` dependency, styled with plain hex constants
  (a disclosed exception to "tokens live in theme.css" — Canvas 2D's
  `ctx.fillStyle` can't resolve CSS custom properties). Clicking a topic
  node (or picking one from an alphabetical list) isolates its cluster;
  typing in the search box highlights matching notes and lists them in a
  side panel; either interaction opens an in-app markdown preview of any
  note (`NotePreview.tsx`, `react-markdown` — no "open in Obsidian," the
  user doesn't have it installed) via a new `brain:readNote` IPC channel
  with an independently-verified path-traversal guard. **The library
  mutates the `graphData` you hand it in place** — a real Critical bug
  (topic-cluster filtering silently isolated only the clicked topic, plus
  a per-keystroke physics re-heat) caught only by the final whole-branch
  review, fixed by memoizing a copied payload instead of passing React
  state arrays directly into the library. See Gotchas for the full story.
- **Phase 7**: 7 starter sections seeded on first launch by
  `seedStarterSections` (`src/main/starterSections.ts`, called
  fire-and-forget from `index.ts`, never blocks `createWindow()`) — Writing,
  Paper Summarizer, Deep Research, Coding, Learn, Interview Prep, Internship
  Tracker — each with its own tool policy, default model, skills (installed
  via the existing skill installer, extended this phase to support
  `github.com/owner/repo/tree/<ref>/<path>` subpath URLs for multi-skill
  repos), and orchestration `extraStartupPrompt`. CV storage: upload once,
  reused by Interview Prep's questionnaire generation. A caveman quick-
  switch toggle in `ChatView.tsx`'s header (checks/toggles attachment via
  the existing skill attach/detach IPC, no new schema). **Also, found only
  through live use after the planned work shipped: a real security
  incident** (a section read the user's actual home directory, unprompted)
  and its fix — a new path-confinement layer in `canUseTool`
  (`isToolCallAllowed`/`realpathOrNearest`, `src/main/agent.ts`), which
  took four review-and-fix rounds to actually close. Full story in
  `docs/GOTCHAS.md`'s Phase 7 section and `CLAUDE.md` Hard Rule 6 — this is
  the single most important thing to understand about this codebase's
  current security posture before extending any section that has
  `runCode`/`writeFiles` on.
- 158 tests, clean typecheck/lint/build.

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

## What's next: Phase 8 — DONE (evaluation only, nothing wired into the app)

Phase 8 was a disposable research spike, not an app-facing phase: it
evaluated the Claude Agent SDK's real OS-level `sandbox` option against
nine scenarios (filesystem confinement, network confinement, the
`dangerouslyDisableSandbox` escape hatch, coexistence with Axon's real
`canUseTool`/`isToolCallAllowed`, `pip install` under sandbox, and the
real `pdf`/`notebooklm` skills) to answer the question Phase 7 left open
in `CLAUDE.md` Hard Rule 6: can `sandbox` actually close the
`Bash`-is-unconfined gap. **Verdict: go** — no blocker found; the one
open item is the `notebooklm` skill, recorded INCONCLUSIVE (it requires
interactive human Google login, which no headless harness can drive —
an environmental limitation of the test, not a sandbox failure). Full
findings: `docs/GOTCHAS.md`'s Phase 8 section. Design + plan:
`docs/superpowers/specs/2026-08-07-axon-phase8-sandbox-eval-design.md`,
`docs/superpowers/plans/2026-08-07-axon-phase8-sandbox-eval.md`. Nothing
in `src/main/agent.ts`/`toolPolicy.ts` changed — per the plan's Global
Constraints, this phase only evaluated the option in a standalone harness
(`scripts/sandbox-eval/`, kept in the repo — see the GOTCHAS.md entry for
why); Hard Rule 6's substance (Bash is unconfined) is still accurate today.

## What's next: Phase 9 — DONE (Bash filesystem confinement wired in; `notebooklm` still needs a manual check)

Phase 9 answered candidate 1 from the list below, as it stood at the end of
Phase 8: the SDK's real OS-level `sandbox` option is now wired into
`src/main/agent.ts`'s real `query()` call via `sandbox:
computeSandboxSettings(cwd, skillsRoot, pdfOutputDir)` (new
`src/main/sandboxPolicy.ts`). Every section's `Bash` tool now gets real
OS-level filesystem confinement matching what `isToolCallAllowed` already
gave `Read`/`Write`/`Edit`/`Glob`/`Grep`: `cwd`/`pdfOutputDir` read+write,
`skillsRoot` read-only, everything else under the real home directory
denied. Live-verified against production-shaped paths actually nested
inside `homedir()` (not just synthetic temp dirs), including the
`~`-expansion, absolute-path, and `cd`+relative-path representations that
took Phase 7's `isToolCallAllowed` four review rounds to close for the
other five tools — none of them apply here, since OS/syscall-level
enforcement resolves to the real inode before any path representation
matters. Full findings: `docs/GOTCHAS.md`'s Phase 9 section. Design +
plan: `docs/superpowers/specs/2026-08-08-axon-phase9-sandbox-wiring-design.md`,
`docs/superpowers/plans/2026-08-08-axon-phase9-sandbox-wiring.md`.

**The final whole-branch review found one real hole, since fixed:**
`allowWrite: [cwd, pdfOutputDir]` gave sandboxed `Bash` write access to
`cwd/.claude/settings.json`, `cwd/CLAUDE.md`, `cwd/CLAUDE.local.md` and
`cwd/.mcp.json` — the exact self-escalation `isProtectedConfigPath` denies
the other five tools, and it matters because `settingSources: ['project']`
means the SDK loads that content before `canUseTool` runs on any later
turn. Closed with a `sandbox.filesystem.denyWrite` glob set covering all
four names at any depth under `cwd`; live-verified through the real SDK
(config writes denied including a lowercase `claude.md` variant and a
nested `sub/.claude/`, ordinary in-`cwd` writes and config *reads*
unaffected). No single task's diff contained this — same shape as Phase 5's
unguarded `ensureVault` and Phase 6's graph-mutation bug.

**One disclosed gap remains** (see `docs/GOTCHAS.md`'s Phase 9 section):
per-user `/var/folders/<xx>/<yy>/{C,T}` cache/temp directories — this
user's own app state and browser/tooling caches — stay Bash-readable
despite `denyRead: [homedir()]` (writes there are denied). The
model-planted-symlink bypass class this section previously listed as
untested has since been tested and holds (a `$HOME` symlink, a home-file
symlink, and a `.claude` symlink escape were all denied), though via a
faithful local reconstruction of the SDK's sandbox profile rather than
end-to-end through the SDK.

**Deliberately out of scope, unchanged by this phase:** `Bash`'s network
access remains completely unconfined (only filesystem was addressed, per
the design spec); ~~`WebFetch`/`WebSearch` confinement for `web: true`
sections is still untested under `sandbox`~~ **DONE (evaluated) in Phase
11 — confirmed firm NO-GO: `sandbox.network` confines neither tool** — see
"What's next: Phase 11 — DONE" above and `docs/GOTCHAS.md`'s Phase 11
section; the `Skill` tool gap and its `allowedTools`-injection trap (both
found in Phase 8) ~~remain dormant and deferred~~ **DONE in Phase 10** —
see "What's next: Phase 10 — DONE" above and `docs/GOTCHAS.md`'s Phase 10
section.

**A required manual step, not yet done by anyone:** an interactive check
that the `notebooklm` skill — attached to Paper Summarizer, Deep Research,
and Learn, all now sandboxed — still works through its Google-login flow
under the new confinement. This needs the user to actually exercise one of
those sections with `notebooklm` in the real running app. The code and
every automated check are done; this phase's confinement should not be
treated as fully trusted for those three sections until that manual check
happens.

## What's next: Phase 10 — DONE

Phase 10 answered candidate 1 from the list below, as it stood at the end
of Phase 9: the SDK's `Skill` tool is now enabled for sections with ≥1
installed, attached skill. `src/main/ipc.ts`'s `chat:send` handler appends
`'Skill'` to `tools` when `skills.length > 0` — deliberately kept out of
`toolPolicy.ts`'s `computeToolAccess`, since `Skill` is keyed off skill
attachment itself, not the 4 boolean `readFiles`/`writeFiles`/`runCode`/
`web` flags `ALL_TOOLS` is a pure function of. Design + plan:
`docs/superpowers/specs/2026-08-09-axon-phase10-skill-tool-design.md`,
`docs/superpowers/plans/2026-08-09-axon-phase10-skill-tool.md`. Full
findings: `docs/GOTCHAS.md`'s Phase 10 section.

**Live-verified against the real SDK, not just unit tests**
(`scripts/skill-tool-eval/verify.mts`, kept in the repo like Phase 8's
harness): 4 live runs total (2 original + 2 after a fix-round
strengthening), every run clean, no INCONCLUSIVE outcome ever hit.
Confirmed: (1) an attached skill's `Skill` call fires and succeeds through
unmodified production wiring; (2) Axon's own `canUseTool` is never
consulted for that call (`canUseTool` call count `0`) — the SDK
auto-approves `Skill(<name>)` via an injected `--allowedTools` entry
before `canUseTool` runs, exactly the Phase 8 finding this phase set out
to confirm still holds; (3) a `Skill` call for a skill genuinely installed
and discoverable on disk (via the same production symlink path a real
installed-but-unattached skill uses) but never attached to the section is
rejected by the SDK's own allowlist check, not Axon's — the fixture is
called `rogue-skill`, not the `dataviz` name an earlier version of the
check used (see the GOTCHAS.md entry for why `dataviz` was an accident of
this machine's ~17 ambient bundled/plugin skills, not evidence the script
itself controlled).

**One precision correction to how the mechanism is described going
forward, not a new gap:** an independent reviewer's own probe found an
in-`cwd` `Read` also shows a `canUseTool` call count of `0` — so `Skill`
is one instance of a broader SDK auto-approval-for-safe-cases pattern, not
the sole exception to "canUseTool sees every call." The boundary that
actually matters is unaffected: an out-of-`cwd` call still reaches
`canUseTool` and is correctly denied by `isToolCallAllowed`. `CLAUDE.md`
Hard Rule 3 has been reworded accordingly.

## What's next: Phase 11 — DONE (WebFetch/WebSearch network confinement evaluated, no production code changed)

Phase 11 answered candidate 1 from the list below, as it stood at the end
of Phase 10: whether `sandbox.network` confines `WebFetch`/`WebSearch` the
way it confines `Bash`'s child-process network calls. **Real, live-confirmed
answer: NO — firm NO-GO.** `sandbox.network`'s `allowedDomains`/
`strictAllowlist` does not confine either tool; both are in-process SDK
tools that bypass the sandbox's network-proxy layer entirely. A
non-allowlisted-domain WebFetch (`https://example.org`, outside
`allowedDomains: ['example.com']` with `strictAllowlist: true`) succeeded
across 3 independent live runs; WebSearch's with-network and no-network arms
both succeeded (`isError: false`) across three independent runs too, the
third of which additionally captured the full verbatim result, showing
byte-identical 9-link sets (Wikipedia, CNBC, AWS Bedrock, anthropic.com,
platform.claude.com ×2, Anthropic news, Google Play, App Store) in both
arms. This matches `sdk.d.ts:6154`'s own doc comment, confirmed by a live
test rather than inferred from documentation alone. Design + plan:
`docs/superpowers/specs/2026-08-10-axon-phase11-webfetch-sandbox-eval-design.md`,
`docs/superpowers/plans/2026-08-10-axon-phase11-webfetch-sandbox-eval.md`.
Full findings: `docs/GOTCHAS.md`'s Phase 11 section. Like Phase 8, this was
a disposable evaluation with no production code changed — the harness lives
in `scripts/sandbox-eval/tests/08-web-tools.mts`.

**A real complication along the way, not the headline finding but worth
knowing before re-running this harness:** the first run of all four
specified tests came back denied across the board — including the baseline
that has no `network` key configured at all — because of a pre-sandbox
permission gate (`harness.mts` wires no `canUseTool`/`onUserDialog`/
`permissions.allow` for `WebFetch`/`WebSearch`, so every approval dialog
auto-cancels to deny in this headless context) completely unrelated to
`sandbox.network`. It took `permissionMode: 'bypassPermissions'` +
`allowDangerouslySkipPermissions: true` (via `extraOptions`) to get calls
far enough to actually reach the network-sandbox layer being tested. See
`docs/GOTCHAS.md`'s Phase 11 section for the full diagnosis.

**Practical implication, now a disclosed, permanent scope boundary — not
something "still open":** a section with `web: true` gets no network
confinement from `sandbox` for `WebFetch`/`WebSearch`, even under a strict
`allowedDomains` list — parallel to how `Bash`'s network access is already
documented as unconfined (`CLAUDE.md` Hard Rule 6). If network confinement
is ever required for a `web: true` section, `sandbox.network` alone cannot
provide it.

## What's next: Phase 12

One item carried forward unchanged from Phase 9/10/11, one new item this
phase's research surfaced, plus two longer-term candidates already on the
queue:
1. **The manual `notebooklm` interactive-login check is still
   outstanding**, as of this writing — nobody has yet exercised Paper
   Summarizer / Deep Research / Learn with `notebooklm` in the real
   running app to confirm its Google-login flow still works under Phase
   9's sandbox confinement. Check before assuming this is done; it wasn't
   as of Phase 11.
2. **The `WebFetch(domain:...)` permission-rule mechanism** — mentioned in
   passing in `sdk.d.ts`'s doc comment for
   `sandbox.network.allowManagedDomainsOnly`, and in the broader `sandbox`
   option's own doc comment ("Use `WebFetch` permission rules" for network
   access control) — is a distinct, unevaluated mechanism from
   `sandbox.network`, surfaced but not investigated during Phase 11's
   research. A candidate for actually providing network confinement to a
   `web: true` section, since Phase 11 confirmed `sandbox.network` itself
   cannot.
3. Per `CLAUDE.md`'s "Later phases" list and spec §11: the 3 custom skills
   (notebooklm wrapping `teng-lin/notebooklm-py`, yt-video-search via
   yt-dlp, yt-research-pipeline) deferred out of Phase 7's scope-down.
4. The Internship Tracker panel (spec §11 flags this as possibly
   deserving its own dedicated panel, not just a section).

Process: same as Phases 1-11 — brainstorm/design → writing-plans →
subagent-driven execution (Opus 5 = integration/design-heavy tasks, Sonnet 5
= well-specified tasks, task review + final whole-branch review, no commits
until explicit approval at the end). **The user has said "subagent driven
always" multiple times (Phases 2, 3, 4) — but also, in Phase 5, corrected a
controller for wrongly treating that as blanket permission to start
*executing* a plan the moment it's written, without being asked. These are
two different decisions: skip asking which execution mode once the user
says to proceed, but still confirm they want a freshly-written plan executed
at all before dispatching Task 1 — do not conflate the two again.**

**Process notes for whoever runs Phase 10, refined six times now (Phase 2 → 3 → 4 → 5 → 6 → 7):**
- **A security-critical filesystem/permissions check needs review rounds
  until a round finds nothing new, not a fixed number of rounds.** Phase
  7's path-confinement fix (`isToolCallAllowed` in `agent.ts`) went through
  four full review cycles, and rounds 1 through 4 each found a genuinely
  new, real bypass in the same ~150-line function — a `~`-expansion
  bypass, a dangling-symlink bypass, a filesystem-case-insensitivity
  bypass (only visible when tested against the app's actual case-
  insensitive data volume, not `/tmp`), then two final hardening gaps.
  "Reviewed and fixed once" was not sufficient for any of the first three
  rounds; only stop dispatching another round once one comes back with
  nothing beyond confirmed non-issues. See `docs/GOTCHAS.md`'s Phase 7
  section for the full incident and fix history.
- **A final whole-branch review is not a formality even when every individual
  task was cleanly approved.** Phase 6 broke Phase 5's pattern of "every task
  needs its own fix round" — all 5 tasks were approved with only Minor
  findings — and it would have been easy to read that as "this phase is
  simpler, the final review will be quick." Instead the final review found a
  genuine Critical bug (topic-cluster filtering silently broken, plus a
  per-keystroke physics re-heat) caused by a third-party library
  (`react-force-graph-2d`) mutating the exact array five different task
  reviewers had each separately looked at and found nothing wrong with —
  because the bug only exists in the *interaction* between Task 1's edge
  format and Task 5's rendering code, not visible in either task's diff
  alone. Per-task cleanliness is not a signal to review the final diff any
  less carefully.
- **When integrating a new third-party rendering/physics/visualization
  library for the first time, assume it mutates whatever data object you
  hand it until you've confirmed otherwise** — this is now a real, paid-for
  lesson from Phase 6 (`react-force-graph-2d`/`d3-force` rewriting edge
  endpoints in place), not just a theoretical caution. See `docs/GOTCHAS.md`.
- **`git stash` mid-task has now recurred five times** across Phases 2-6
  despite an explicit "do not use git stash" warning in dispatch prompts
  since Phase 4. Stop trusting the warning alone to prevent it — the actual
  mitigation is structural: run `git status --short` after every implementer
  report, before trusting that task's tree snapshot for its review diff,
  every task, every phase, no exceptions. (This is the same lesson as the
  recurring, still-unexplained `.gitignore` mutation below — a warning that
  hasn't worked three-plus times running is a process gap, not bad luck.)
- **No verified way existed to manually test this Electron app before Phase
  6** — each phase's manual-verification work has improvised its own
  driver from scratch, and Phase 6's improvisation hit two real false
  starts (a stale-build false negative, then an apparent dev-server crash
  from two Electron processes sharing one SQLite file). Seriously consider
  `/run-skill-generator` at the start of Phase 7 rather than re-deriving
  this a sixth time.
- Everything below this point predates Phase 6 and remains true; kept
  verbatim rather than re-summarized, since re-summarizing accumulated
  lessons tends to quietly drop detail that turns out to matter later.
- subagent-driven-development is adapted to respect the no-commit rule:
  implementers stage only (`git add`), the controller diffs via `git
  write-tree` snapshots instead of commit ranges, and the single approved
  commit happens only at the very end (see any phase's ledger for the
  exact mechanism). Reuse this, don't re-derive it.
- Implementers keep running forbidden exploratory git commands mid-task
  (`git reset`, and — repeatedly, five times across Phase 2-6 now — `git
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

## Longer-term queue (from spec + user asks across Phase 1-7 sessions)

- Custom skills to build: notebooklm (wraps teng-lin/notebooklm-py),
  yt-video-search (yt-dlp), yt-research-pipeline.
- Internship Tracker panel (spec §11 flags this as possibly deserving its
  own dedicated panel, not just a section — the section version shipped in
  Phase 7, this is about whether it needs more than that).
- ~~Evaluate and enable the SDK's real OS-level `sandbox` option so `Bash`
  is actually path-confined~~ **DONE in Phase 9** — see "What's next:
  Phase 9 — DONE" above and `docs/GOTCHAS.md`'s Phase 9 section. The one
  piece not yet done: an interactive manual check that `notebooklm` still
  works under the new confinement (its Google-login flow needs a real,
  visible browser and a human).
