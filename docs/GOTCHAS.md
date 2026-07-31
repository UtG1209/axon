# Axon — Gotchas & API Quirks

Log every error, API quirk, unexpected behaviour, failed approach, or build
workaround here at the end of each session.

## Phase 1 (2026-08-01)

### Claude Agent SDK (0.3.220) — tool restriction is NOT `allowedTools`
- **Problem:** `allowedTools: []` does not restrict tools — it only means
  "auto-approve nothing". Worse, non-empty `allowedTools` entries auto-approve
  BEFORE `canUseTool` is consulted.
- **Fix:** chat-only enforcement needs four layers: `tools: []` (disables
  built-ins), `settingSources: []` (blocks filesystem settings injecting
  allow-rules/MCP servers/hooks), `disallowedTools` deny-list, `canUseTool` deny
  backstop.
- **Phase 2 landmine:** `settingSources: []` also suppresses cwd `.claude/skills`
  loading — the sections mechanism must use per-section
  `settingSources: ['project']` with a controlled cwd.

### SDK result message shape
- **Problem:** `msg.result ?? ''` fails on errors — `SDKResultError` has NO
  `result` field (it has `errors: string[]`), and `is_error` is typed `boolean`
  not `true`; using it as written is a TS2339 compile error.
- **Fix:** discriminate on `subtype !== 'success'`, extract error text
  subtype-aware.

### SDK `env` option REPLACES the subprocess env
- Must spread `...process.env`; also strip `ANTHROPIC_API_KEY` /
  `ANTHROPIC_AUTH_TOKEN` / `CLAUDE_API_KEY` first or they can override the
  subscription OAuth token and silently bill the API instead.

### Tailwind v4 breaks v3 workflows
- `npx tailwindcss init -p` is gone in v4 (CSS-first config). Pinned
  `tailwindcss@^3` because the project uses `tailwind.config.js`.

### electron-vite template ships React 19
- Template default is React 19; pinned `react`/`react-dom`/`@types` to ^18.3.x
  per spec.

### Vitest exits 1 on "no test files found"
- Automation treating any nonzero `npm test` exit as failure will false-alarm on
  fresh scaffolds.

### Electron renderer navigation guard
- A URL dragged onto a window navigates the privileged renderer (which inherits
  the `window.axon` bridge). `will-navigate` → `preventDefault()` is wired in
  `src/main/index.ts` alongside `setWindowOpenHandler`; keep both when touching
  window creation.

### `claude setup-token` is interactive
- It needs a live terminal (browser flow + paste-back code). Running it
  backgrounded/non-interactively hangs silently with no output.

### Known gap (deliberate, Phase 1)
- Chat renders plain text — markdown (code fences, bold, lists) shows raw.
  Scheduled with the artifacts pane (Phase 4); cheap to pull forward if it
  annoys daily use.
