# HANDOFF — read this first in any new Claude session

Written 2026-08-01 at the end of the session that designed and built Phase 1.
Updated 2026-08-01 at the end of the session that designed and built Phase 2.
Updated 2026-08-02 at the end of the session that designed and built Phase 3.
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
   the very end). Staging is fine. (Phase 1's single commit `cfe405f` and
   Phase 2's single commit `efea672` were both one-time explicit approvals, no
   co-author line by request both times. Phase 3's commit is pending the same
   approval as of this writing — see "Where everything is" below for what's
   staged and not yet committed.)
2. Mandatory workflow for every feature: brainstorm/plan → implement with
   sub-agents (user likes Opus 5 for hard tasks, Sonnet 5 for well-specified
   ones) → code-review agent per task → build-check agent (zero errors, zero
   warnings) → user tests manually.
3. Superpowers process skills (brainstorming, TDD, systematic-debugging,
   verification-before-completion, subagent-driven-development) apply to all work.
4. Design bar: never Inter, no template-card repetition, every screen ships
   loading/empty/error states. Research direction via Mobbin/Awwwards/Cosmos.
5. Log every gotcha in `docs/GOTCHAS.md` before ending a session.

## Where everything is

- App code: this repo. Phase 1 committed as `cfe405f`, Phase 2 as `efea672`.
  Phase 3 is fully staged (`git add`), user-verified, pending the same
  one-time commit approval as the prior two phases — do not assume it's in
  `git log` yet, check first.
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
- Execution ledgers: `.superpowers/sdd/2026-08-01-axon-phase1-core-chat/progress.md`,
  `.superpowers/sdd/2026-08-01-axon-phase2-sections/progress.md` (records 1
  Critical + 5 Important final-review findings, all fixed and re-verified —
  worth reading before assuming Phase 2 code is naive),
  `.superpowers/sdd/2026-08-01-axon-phase3-history/progress.md` (records 2
  Important final-review findings, both fixed and re-verified).
- Gotchas: `docs/GOTCHAS.md` — Phase 2 added two load-bearing ones (SDK
  session resume is scoped to `cwd`, `fs.symlink('', ...)` doesn't throw on
  macOS); Phase 3 added two more (`ipcRenderer.invoke` rejects on a
  main-process throw — a design spec claimed otherwise and was wrong;
  `MessageList` has no built-in empty state, every consumer must provide its
  own).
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

Phases 1-3 done and user-verified end-to-end.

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
- 59 tests, clean typecheck/lint/build.

**Known gaps, deliberately deferred (not bugs, scope decisions):**
- No section editing after creation (name/icon/color/tool-policy/model/skills
  are all fixed at creation). Only mitigation: a failed skill install can be
  retried from within the builder before the section is finalized. Needs its
  own small plan whenever it's wanted.
- No UI to browse/reuse an already-installed skill by name — you always paste
  a URL; the backend dedupes by URL so re-pasting the same URL into a second
  section reuses the existing install (no re-download), but there's no picker.
- Chat renders plain text — markdown shows raw backticks (scheduled with the
  artifacts pane, Phase 4; cheap to pull forward if it annoys daily use).
- Deleting a section (backend + IPC exist, no UI) would silently drop its
  chats out of History's grouping — `groupChatsBySection` only shows chats
  whose section still exists. Latent until a delete-section UI ships; note it
  in that phase's design rather than rediscovering it.
- A `Continue this chat` jump from History into a different section shows a
  one-frame flash of the previously-active section's chat list before the
  new section's list loads (same underlying pattern already existed for plain
  sidebar section switches in Phase 2; History just makes it more visible).
  Cosmetic, not incorrect.

## What's next: Phase 4 — Artifacts pane

Spec §11 phase list, next up: a second panel in chat view that renders HTML
artifacts, mermaid diagrams, and figures live in a sandboxed webview instead
of as code blocks (spec §4 screen 3). Artifacts save with the chat and export
to the vault (Phase 5, not yet built — the vault itself doesn't exist yet, so
"exportable to the vault" for Phase 4 likely means designing the artifact
storage shape now in a way Phase 5 can pick up, not building vault export
itself — worth clarifying scope explicitly in the Phase 4 brainstorm rather
than assuming). Also closes the "chat renders plain text" gap noted above —
worth deciding whether basic markdown rendering (not full artifacts) is a
cheap enough win to do first/separately, since it affects every chat, not
just ones that produce artifacts.

Process: same as Phases 1-3 — brainstorm/design → writing-plans →
subagent-driven execution (Opus 5 = integration/design-heavy tasks, Sonnet 5
= well-specified tasks, task review + final whole-branch review, no commits
until explicit approval at the end).

**Process notes for whoever runs Phase 4, refined twice now (Phase 2 → Phase 3):**
- subagent-driven-development is adapted to respect the no-commit rule:
  implementers stage only (`git add`), the controller diffs via `git
  write-tree` snapshots instead of commit ranges, and the single approved
  commit happens only at the very end (see either phase's ledger for the
  exact mechanism). Reuse this, don't re-derive it.
- Implementers keep running forbidden exploratory git commands mid-task
  (`git reset`, and — repeatedly, three times across Phase 2-3 — `git
  stash`/`git stash pop`) despite explicit instructions not to, usually while
  trying to diff against a "clean" baseline. Every incident so far has been
  self-disclosed and verified harmless, but don't expect a stronger warning
  to prevent the next one — the actual mitigation is structural: run
  `git add -u -- ':!.gitignore'` defensively after **every** implementer
  report, before generating that task's review diff, from Task 1 onward.
- A design spec asserting "this call can't fail in a way the renderer needs
  to handle" is a claim, not a fact — Phase 3's final review caught exactly
  this being wrong about `ipcRenderer.invoke` (see the `GOTCHAS.md` entry).
  Sanity-check such claims in the plan against how the actual API behaves
  before treating "no error handling needed here" as settled.

## Longer-term queue (from spec + user asks across Phase 1-3 sessions)

- Starter sections (Phase 7, not Phase 4): Writing (humanizer, beautiful-prose),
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
- Obsidian vault (Notes/Visuals/PDFs) + in-app brain graph with
  search-to-highlight (Phases 5-6).
- Caveman as per-section toggle (ON: Coding, Internship Tracker; OFF: prose
  sections).
