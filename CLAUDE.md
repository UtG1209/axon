# Axon — Developer Onboarding

## What This Project Is

Axon is the user's personal AI assistant desktop app: an Electron application that
runs entirely on their Mac, powered by the Claude Agent SDK billing against their
Claude Code subscription (OAuth token from `claude setup-token` — never an API key).
Single user, no hosting, no telemetry.

Core concept: **sections** — named bundles of skills + a tool policy + a default
model. Opening a section starts a chat with exactly those skills as its operating
context. (Sections shipped in Phase 2; Phase 1 shipped the core chat.)

Full design: `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md`
Phase 1 plan: `docs/superpowers/plans/2026-08-01-axon-phase1-core-chat.md`
Phase 2 design + plan: `docs/superpowers/specs/2026-08-01-axon-phase2-sections-design.md`,
`docs/superpowers/plans/2026-08-01-axon-phase2-sections.md`
Phase 3 design + plan: `docs/superpowers/specs/2026-08-01-axon-phase3-history-design.md`,
`docs/superpowers/plans/2026-08-01-axon-phase3-history.md`
Phase 4 design + plan: `docs/superpowers/specs/2026-08-02-axon-phase4-artifacts-design.md`,
`docs/superpowers/plans/2026-08-02-axon-phase4-artifacts.md`
Phase 5 design + plan: `docs/superpowers/specs/2026-08-02-axon-phase5-vault-design.md`,
`docs/superpowers/plans/2026-08-02-axon-phase5-vault.md`
Phase 6 design + plan: `docs/superpowers/specs/2026-08-04-axon-phase6-braingraph-design.md`,
`docs/superpowers/plans/2026-08-04-axon-phase6-braingraph.md`

## Status

- **Phase 1 — DONE** (commit `cfe405f`, user-verified): streaming chat, model
  picker (Opus/Sonnet/Haiku), SQLite transcripts with crash-safe partials,
  encrypted token vault, chat-only tool lockdown, dark UI.
- **Phase 2 — DONE** (commit `efea672`, user-verified): sections (schema +
  migration), per-section tool policy (parameterizes the old chat-only
  lockdown), skill installer (GitHub/claudemarketplaces.com → download →
  validate → symlink, retry + crash recovery + cross-section dedup), sections
  rail + nested chat list, Section Builder, delete-chat.
- **Phase 3 — DONE** (commit `1db5c89`, user-verified): History screen
  (browse every chat across every section, read-only preview, jump back in)
  and "+ Add context" (pull a past chat's transcript into a new chat's
  draft). Renderer-only — no backend changes.
- **Phase 4 — DONE, user-verified**: chat renders real markdown; a second
  "Artifacts" pane in chat view live-renders html/svg (sandboxed iframe, no
  network) and mermaid (direct SVG) fenced blocks, with a clickable chip in
  the transcript and a header toggle to reopen it. Reuses the same pane in
  History. See HANDOFF.md for the full picture, including two hotfixes
  found only by live testing (a delete-chat foreign-key bug, and the model
  needing explicit system-prompt guidance to use fenced blocks at all).
- **Phase 5 — DONE, pending user's manual verification**: an Obsidian vault
  auto-created at `~/AssistantVault` on startup (never blocks app launch even
  if creation fails — logged, not fatal). A "Sync to vault" button in the
  sidebar writes every changed chat as a markdown note (frontmatter +
  transcript + `[[wikilinks]]` from a one-shot Haiku topic-extraction call);
  html/svg artifacts export as real files under `Visuals/`, mermaid diagrams
  embed as native ` ```mermaid ` fences (no server-side rendering — Obsidian
  renders those itself). Deleting a chat deletes its vault note and artifact
  files too. Removed Phase 4's `artifacts` table entirely — confirmed unused
  by two phases running. See HANDOFF.md for the full picture, including a
  startup-crash bug (unguarded `ensureVault`) caught only by final
  whole-branch review, not any single task's diff.
- **Phase 6 — DONE, pending user's manual verification**: a "Brain" screen —
  a force-directed graph of the vault (chat notes, topics from
  `[[wikilinks]]`, visual-artifact embeds), parsed fresh from disk every time
  the screen opens, with search-to-highlight (SQLite FTS5) and topic-cluster
  filtering, plus an in-app markdown preview of any note (no "open in
  Obsidian" — the user doesn't have it installed). Reached via a "Brain" link
  in the sidebar, mutually exclusive with History. See HANDOFF.md for the
  full picture, including a real cross-task bug caught only by final
  whole-branch review: `react-force-graph-2d` mutates the graph data it's
  handed in place, which silently broke topic-cluster filtering and caused
  the graph to re-heat on every keystroke until fixed with a memoized,
  copied `graphData`.
- **Phase 7 — DONE, pending user's manual verification**: 7 starter
  sections pre-seeded on first launch (Writing, Paper Summarizer, Deep
  Research, Coding, Learn, Interview Prep, Internship Tracker) with their
  tool policies, default models, skills, and orchestration prompts; CV
  storage (upload once, reused by Interview Prep); a caveman quick-switch
  toggle in the chat header. Also includes a **genuine security incident
  and fix**, found via live use, not testing: a section read files from
  the user's real home directory, unprompted, because the tool-policy
  lockdown only ever restricted *which* tools a section could call, never
  *where* those tools could look. Fixed with a new path-confinement layer
  in `canUseTool` (`isToolCallAllowed`/`realpathOrNearest` in
  `src/main/agent.ts`) — see Hard Rule 6 below and `docs/GOTCHAS.md`'s
  Phase 7 section for the full four-round fix history (each round's
  review found a genuinely new bypass: a `~`-expansion bypass, a dangling-
  symlink bypass, a filesystem-case-insensitivity bypass, then two final
  hardening gaps). `Bash` remains fundamentally unconfined by this — see
  Hard Rule 6.
- **Phase 8 — DONE**: a throwaway evaluation (no production code) of whether
  the Agent SDK's real `sandbox` option could confine `Bash` on this Mac.
  Harness kept at `scripts/sandbox-eval/`. Verdict: GO — the sandbox starts
  with zero extra dependencies, `allowWrite` genuinely gates writes, and
  `denyRead` (not `allowWrite`) is what gates reads. Left two open questions
  it deliberately did not answer: whether `sandbox.network` applies to the
  in-process `WebFetch`/`WebSearch` tools (resolved in Phase 11: firm
  NO-GO — `sandbox.network` confines neither tool, confirmed live across
  multiple runs; see `docs/GOTCHAS.md`'s Phase 11 section), and the
  `Skill`-tool `allowedTools`-injection trap (dormant only because `Skill`
  is absent from `toolPolicy.ts`'s `ALL_TOOLS` — see `docs/GOTCHAS.md`'s
  Phase 8 section. No longer dormant: Phase 10 deliberately added `'Skill'`
  to `tools` for sections with attached skills — see the Phase 10 bullet
  below and Hard Rule 3 for why that trap is now a documented, verified-safe
  exception rather than a live gap).
- **Phase 9 — DONE, pending user's manual verification**: Phase 8's verdict
  wired into production — `src/main/sandboxPolicy.ts`'s
  `computeSandboxSettings` is passed as `sandbox` on every `query()`, so
  `Bash` finally gets real OS-level filesystem confinement (`cwd` +
  `pdfOutputDir` read/write, `skillsRoot` read-only, `homedir()` denied,
  project config denied for writes), closing the gap Hard Rule 6 had
  documented as open since Phase 7. Filesystem only — **Bash's network
  access stays unconfined, deliberately**. The final whole-branch review
  found a real cross-cutting hole no single task's diff showed:
  `allowWrite: [cwd, ...]` handed sandboxed `Bash` write access to
  `cwd/.claude/settings.json` and `cwd/CLAUDE.md` — the exact
  self-escalation `isProtectedConfigPath` denies the other five tools —
  closed with a `denyWrite` glob set. Still needs the manual `notebooklm`
  interactive-login check in the real app before the confinement is fully
  trusted for Paper Summarizer / Deep Research / Learn.
- **Phase 10 — DONE**: the SDK's `Skill` tool enabled for sections with
  attached skills — `src/main/ipc.ts`'s `chat:send` handler appends
  `'Skill'` to `tools` whenever a section has ≥1 installed, attached skill
  (`if (skills.length > 0) tools.push('Skill')`), deliberately outside
  `toolPolicy.ts`'s `computeToolAccess`, which stays a pure function of the
  4 boolean policy flags. Live-verified against the real SDK (not just unit
  tests), 3 checks in `scripts/skill-tool-eval/verify.mts`: (1) an attached
  skill's `Skill` call fires and succeeds through unmodified production
  wiring with `canUseTool` never consulted for it; (2) a skill genuinely
  installed and discoverable on disk via the real symlink path but never
  attached is rejected by the SDK's own `skills:[...]` allowlist, not just
  hidden from a listing — proven against a purpose-built `rogue-skill`
  fixture after an earlier version of this check was found (fix round 1)
  to have targeted `dataviz`, an ambient bundled skill this script never
  controlled, which only proved "unknown to the SDK," not "known but
  rejected by the allowlist"; (3) a skill's own instructions driving a
  subsequent `Read` call outside `cwd` still goes through the full,
  untouched four-layer lockdown, closing the design spec's own dropped
  verification requirement. See Hard Rule 3 for the full security
  reasoning and `docs/GOTCHAS.md`'s Phase 10 section for details.
- Later phases: custom skills (notebooklm, yt-video-search,
  yt-research-pipeline), Internship Tracker panel (see spec §11).

## Tech Stack

| Layer | Choice |
|---|---|
| Shell | Electron via electron-vite (main / preload / renderer) |
| UI | React 18 (pinned — template ships 19) + Tailwind CSS v3 (pinned — v4 broke init CLI) |
| Fonts | @fontsource Space Grotesk Variable (display) + IBM Plex Sans (body) — never Inter |
| Storage | better-sqlite3, one DB in Electron userData (`axon.db`) |
| AI | @anthropic-ai/claude-agent-sdk, auth via `CLAUDE_CODE_OAUTH_TOKEN` |
| Auth vault | Electron safeStorage → `userData/token.bin`, mode 0o600 |
| Tests | Vitest, `tests/**/*.test.ts` (main-process modules are Electron-free, deps injected) |

## Structure

```
src/main/       index.ts (wiring, ensureVault at startup) · agent.ts (SDK
                adapter, per-section policy, artifact-format system-prompt
                instruction, `isToolCallAllowed`/`realpathOrNearest`: real
                filesystem path-confinement for Read/Write/Edit/Glob/Grep —
                see Hard Rule 6) · auth.ts · ipc.ts · store.ts (sections/
                skills/chats/vault_fts FTS5 index — no artifacts table,
                removed Phase 5) · toolPolicy.ts (policy → SDK tool lists) ·
                sandboxPolicy.ts (Phase 9: `computeSandboxSettings` — paths →
                SDK `SandboxSettings`, the OS-level Bash confinement; the
                `denyWrite` half mirrors agent.ts's `isProtectedConfigPath`) ·
                skillManager.ts (install/symlink pipeline, GitHub subpath
                installs since Phase 7) · starterSections.ts (Phase 7:
                seedStarterSections, the 7 starter sections' policies/
                prompts) · vault.ts (vault dir/note-path/cleanup) ·
                vaultSync.ts (note formatting, topic extraction, syncChat) ·
                vaultGraph.ts (Phase 6: vault parsing → node/edge graph,
                Electron-free, never crashes on a bad file)
src/preload/    index.ts (contextBridge → window.axon, typed) + index.d.ts
src/renderer/   src/App.tsx · components/ (AuthSetup, ChatSidebar — owns the
                Sync-to-vault button + Brain link, ChatView, MessageList,
                Composer, ModelPicker, SectionBuilder, HistoryScreen,
                AddContextModal, artifacts/ (ArtifactsPane, ArtifactFrame,
                MermaidDiagram), brain/ (BrainGraphScreen — search/topic-
                filter/preview, react-force-graph-2d; NotePreview)) ·
                lib/ (api.ts, chatGrouping.ts, formatContext.ts,
                useAllChats.ts, extractArtifacts.ts) · theme.css (tokens)
tests/          store / auth / agent / ipc / toolPolicy / skillManager /
                chatGrouping / formatContext / extractArtifacts / vault /
                vaultSync / vaultGraph unit tests
docs/superpowers/  specs/ and plans/
.superpowers/   SDD execution ledgers (git-ignored)
```

## How to Run

```bash
npm install
npm run dev        # dev app
npm test           # Vitest
npm run typecheck  # node + web
npm run lint       # must stay at 0 errors
npm run build      # must stay zero-warning
```

First run asks for the token from `claude setup-token` (run that in a real
terminal — it's interactive).

## Hard Rules

1. **NEVER `git commit` unless the user explicitly approves in that moment.**
   Staging (`git add`) is allowed. No exceptions, no matter what a skill says.
2. **Never log or print the OAuth token.** It exists only in safeStorage and the
   SDK subprocess env.
3. **The tool lockdown in `src/main/agent.ts` is four layers, all load-bearing**:
   `tools` (per-section allow-list, `[]` for chat-only), `settingSources:
   ['project']` (always on since Phase 2 — safe only because `cwd` is always
   an app-created per-section workspace, never the app's own dir),
   `disallowedTools` (computed complement), `canUseTool` (backstop, denies
   anything outside the allow-list). `allowedTools` must stay `[]` always —
   non-empty entries auto-approve BEFORE `canUseTool` runs. The per-section
   policy is computed by `src/main/toolPolicy.ts`'s `computeToolAccess` from
   a section's `readFiles`/`writeFiles`/`runCode`/`web` flags — never
   hand-roll a tool list elsewhere.

   **`Skill` is a deliberate, documented exception to this four-layer
   model, not an oversight.** As of Phase 10, sections with ≥1 installed,
   attached skill get `'Skill'` appended to `tools` in `ipc.ts`'s
   `chat:send` handler (not via `toolPolicy.ts`, which stays a pure
   function of the 4 boolean flags only). The SDK auto-approves
   `Skill(<name>)` calls via an injected `--allowedTools` entry before
   `canUseTool` ever runs — confirmed live by Phase 10's Task 2, which
   recorded a real `canUseTool` call count of `0`, on two independent live
   runs, for a successful `Skill` invocation through unmodified production
   wiring (`ipc.ts` → `agent.ts` → the real SDK). This is not fixable from
   Axon's side; it is how the SDK's skill-invocation path works, and it
   is one instance of a slightly broader fact: the SDK also auto-approves
   some other in-`cwd`, clearly-safe operations before `canUseTool` runs,
   not only `Skill` — so `canUseTool` should be understood as "the
   backstop for everything that isn't already SDK-trusted," not literally
   "consulted on every tool call." The boundary that actually matters
   still holds exactly where it needs to: an out-of-`cwd` call still
   reaches `canUseTool` and is correctly evaluated by `isToolCallAllowed`.
   The real, live-verified boundary for `Skill` is the SDK's own
   `skills: [...]` array, assembled server-side in `ipc.ts` from the
   section's own installed-skill list and never influenced by model
   output — Phase 10's Task 2 confirmed, on two independent live runs,
   that a `Skill` call for a name outside that array is genuinely
   rejected by the SDK itself (a `<tool_use_error>` naming the
   allowlist explicitly), not merely hidden from a listing — including
   against a skill fixture installed on disk via the same production
   symlink path a real installed-but-unattached skill would use, proving
   the rejection is the allowlist doing its job, not just "name not
   found anywhere." A `Skill` call only loads that skill's own
   instructions into context (content the section could already `Read`
   via `skillsRoot`) — it grants no new filesystem, network, or exec
   capability, and anything the skill's instructions get the model to do
   next (`Bash`, `Read`, `Write`) still goes through this rule's full,
   untouched four-layer lockdown. Full reasoning:
   `docs/superpowers/specs/2026-08-09-axon-phase10-skill-tool-design.md`.

4. **Design quality bar:** no Inter, no template-card syndrome, every screen ships
   loading/empty/error states. Tokens live in `theme.css` → tailwind config.
5. Main-process modules stay Electron-free and dependency-injected so Vitest runs
   without Electron.
6. **A section's tools are confined to files, not just tool names.** Rule 3's
   four layers gate *which* tools a section can call; they never gated
   *where* those tools could look — `cwd` was always just a process starting
   directory, not an OS-level jail, until Phase 7 caught a section reading
   the user's real home directory unprompted (`docs/GOTCHAS.md`'s Phase 7
   section has the full incident and four-round fix history). `canUseTool`
   in `src/main/agent.ts` now also calls `isToolCallAllowed`, which confines
   every `Read`/`Write`/`Edit`/`Glob`/`Grep` path argument to `cwd` (plus
   `skillsRoot`, read-only, and the vault's `PDFs/Generated`, write-only) —
   this is real path confinement, symlink- and case-aware, unit-tested
   against real temp directories, and it is THE security boundary for those
   five tools. **`Bash` still can't be path-confined by `isToolCallAllowed`
   itself** — `input.command` is an arbitrary shell string with no reliable
   static check — but as of Phase 9, `Bash` gets real OS-level filesystem
   confinement a different way: `realDeps()`'s `query()` call in
   `src/main/agent.ts` passes `sandbox: computeSandboxSettings(cwd,
   skillsRoot, pdfOutputDir)` (`src/main/sandboxPolicy.ts`), which uses the
   SDK's `SandboxSettings` to enforce, at the OS/syscall level, the same
   guarantees `isToolCallAllowed` gives the other five tools: `cwd` and
   `pdfOutputDir` read+write, `skillsRoot` read-only, everything else under
   the real home directory denied — including the exact incident class this
   rule exists because of. Live-verified against production-shaped paths
   actually nested inside the real home directory, including denying
   `~`-expanded, absolute-path, and `cd`+relative reads outside those three
   roots (`docs/GOTCHAS.md`'s Phase 9 section has the full verification and
   two disclosed, deliberately deferred gaps). `denyRead: [homedir()]` is a
   disclosed scope boundary, not "every path on disk" — `/etc`, `/tmp`,
   other users' directories, and (the one gap that DOES hold this user's
   own data) the per-user `/var/folders/<xx>/<yy>/{C,T}` cache/temp tree
   all stay unconfined for reads. **This is
   filesystem-only: `Bash`'s network access remains completely unconfined**
   — no `sandbox.network` config exists anywhere in this codebase,
   deliberately out of scope for Phase 9 — so a section with `runCode:
   true` can still make Bash reach any host on the internet, same as
   running Claude Code directly on this Mac.
   `WORKSPACE_BOUNDARY_INSTRUCTION` in `agent.ts` is a
   system-prompt-level nudge on top of all this, explicitly documented as
   defense-in-depth, NOT a security boundary — never treat it as one when
   reasoning about whether a section is actually safe.

## Workflow (mandatory, same as all user projects)

Plan agent → implement with sub-agents → code-review agent → build-check agent
(zero errors, zero warnings) → user tests manually. Superpowers process skills
(brainstorming, TDD, systematic-debugging, verification-before-completion) apply
to all work. Log every gotcha in `docs/GOTCHAS.md` before the session ends.
