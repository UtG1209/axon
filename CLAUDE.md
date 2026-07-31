# Axon — Developer Onboarding

## What This Project Is

Axon is the user's personal AI assistant desktop app: an Electron application that
runs entirely on their Mac, powered by the Claude Agent SDK billing against their
Claude Code subscription (OAuth token from `claude setup-token` — never an API key).
Single user, no hosting, no telemetry.

Core concept: **sections** — named bundles of skills + a tool policy + a default
model. Opening a section starts a chat with exactly those skills as its operating
context. (Sections arrive in Phase 2; Phase 1 shipped the core chat.)

Full design: `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md`
Phase 1 plan: `docs/superpowers/plans/2026-08-01-axon-phase1-core-chat.md`

## Status

- **Phase 1 — DONE** (commit `cfe405f`, user-verified): streaming chat, model
  picker (Opus/Sonnet/Haiku), SQLite transcripts with crash-safe partials,
  encrypted token vault, chat-only tool lockdown, dark UI.
- **Phase 2 — next:** sections + skill installer + per-section tool policies.
- Later phases: history pull-into-context, artifacts pane, Obsidian vault sync,
  brain graph, starter sections + custom skills (see spec §11).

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
src/main/       index.ts (wiring) · agent.ts (SDK adapter) · auth.ts · ipc.ts · store.ts
src/preload/    index.ts (contextBridge → window.axon) + index.d.ts
src/renderer/   src/App.tsx · components/ (AuthSetup, ChatSidebar, ChatView,
                MessageList, Composer, ModelPicker) · theme.css (design tokens)
tests/          store / auth / agent / ipc unit tests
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
3. **Chat-only lockdown (Phase 1) is four layers** in `src/main/agent.ts` and all
   are load-bearing: `tools: []`, `settingSources: []`, `disallowedTools`,
   `canUseTool` deny. `allowedTools` must stay `[]` — non-empty entries
   auto-approve BEFORE canUseTool. Phase 2's skill loading must revisit
   `settingSources` (use `['project']` + controlled cwd), not remove the lockdown.
4. **Design quality bar:** no Inter, no template-card syndrome, every screen ships
   loading/empty/error states. Tokens live in `theme.css` → tailwind config.
5. Main-process modules stay Electron-free and dependency-injected so Vitest runs
   without Electron.

## Workflow (mandatory, same as all user projects)

Plan agent → implement with sub-agents → code-review agent → build-check agent
(zero errors, zero warnings) → user tests manually. Superpowers process skills
(brainstorming, TDD, systematic-debugging, verification-before-completion) apply
to all work. Log every gotcha in `docs/GOTCHAS.md` before the session ends.
