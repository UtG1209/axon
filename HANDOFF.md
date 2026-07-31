# HANDOFF — read this first in any new Claude session

Written 2026-08-01 at the end of the session that designed and built Phase 1.
Read `CLAUDE.md` (onboarding + hard rules) and this file before doing anything.

## Who the user is

Data scientist; frontend is Claude's job. Targets AI Engineer / Data Scientist /
NLP Engineer roles; applying to US Summer-2027 internships (international
candidate — OPT/CPT matters). Prefers terse replies: the **caveman** skill is
installed globally and should be active by default ("normal mode" disables).

## Non-negotiable user rules

1. **NEVER `git commit` unless the user explicitly approves in the moment** —
   even when a skill/workflow says to commit. Staging is fine. (Phase 1's single
   commit `cfe405f` was a one-time explicit approval, no co-author line by
   request.)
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

- App code: this repo. Phase 1 committed as `cfe405f`; docs + `dashboard/` are
  STAGED but uncommitted (awaiting user's word).
- Spec (the product bible — read it before Phase 2):
  `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md`
- Phase 1 plan (executed, done):
  `docs/superpowers/plans/2026-08-01-axon-phase1-core-chat.md`
- Execution ledger: `.superpowers/sdd/2026-08-01-axon-phase1-core-chat/progress.md`
- Gotchas: `docs/GOTCHAS.md` — the Agent SDK entries are load-bearing for Phase 2.
- `dashboard/` = full copy of the user's AI Dashboard app (its `.env` is
  git-ignored; original repo still at `~/cursor/AI Dashboard`). Long-term: the
  dashboard becomes a **section** inside Axon (likely webview embed + Axon
  managing its Express backend).

## State of the app

Phase 1 done and user-verified end-to-end (streaming, resume, crash-safe
partials, busy/double-send guards, tool lockdown confirmed live). Known
deliberate gap: chat renders plain text — markdown shows raw backticks
(scheduled with Phase 4 artifacts pane; cheap to pull forward).

## What's next: Phase 2 — Sections

Spec §11 phase list. Phase 2 = section builder UI, skill installer (GitHub +
claudemarketplaces URLs → userData/skills, symlinked per section), per-section
tool policies, skills loaded at chat start.

**Landmine (documented in GOTCHAS):** Phase 1's lockdown uses
`settingSources: []`, which ALSO suppresses `.claude/skills` loading. Sections
must switch to per-section `settingSources: ['project']` with a controlled cwd
(the per-section workspace folder) WITHOUT weakening the other layers for
sections that don't grant tools. Design this carefully in the Phase 2 plan.

Process for Phase 2: write the implementation plan first (writing-plans skill),
same task structure as Phase 1's plan, then subagent-driven execution
(Opus 5 = integration/design-heavy tasks, Sonnet 5 = well-specified tasks,
reviews after every task, no commits).

## Longer-term queue (from spec + user asks this session)

- Starter sections: Writing (humanizer, beautiful-prose), Paper Summarizer,
  Deep Research, Coding (superpowers, everything-claude-code, karpathy,
  codegraph), Learn (7-prompt Learning Playbook → PDF study packs, spec
  Appendix A), Interview Prep (JD+CV → questionnaire PDF; AI-Engineer baseline:
  LLM/agent evaluation, token optimization, latency, gateways, guardrails),
  Internship Tracker (~95-company watchlist, SimplifyJobs repo + InternDock
  sources, OPT/visa field).
- Custom skills to build: notebooklm (wraps teng-lin/notebooklm-py),
  yt-video-search (yt-dlp), yt-research-pipeline.
- Obsidian vault (Notes/Visuals/PDFs) + in-app brain graph with
  search-to-highlight.
- Caveman as per-section toggle (ON: Coding, Internship Tracker; OFF: prose
  sections).
