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

## Phase 2 (2026-08-01)

### SDK session resume is scoped to `cwd`, not just `session_id`
- **Problem:** Phase 1 chats stored a `session_id` created under an ephemeral
  `cwd` (`tmpdir()`). Phase 2 moved every chat to a stable, per-section `cwd`.
  Resuming an old `session_id` under a *different* `cwd` fails live with
  `No conversation found with session ID: ...` — the SDK/CLI stores session
  state keyed by `cwd`, not globally by id. Found by the user manually testing
  the running app (unit tests never exercise a real resume across a cwd
  change).
- **Fix:** the Phase 1→2 migration clears `session_id` on every chat it
  backfills into "Uncategorized" (`src/main/store.ts`) — those sessions can
  never resolve under the new cwd anyway, so starting fresh is strictly
  better than erroring. Any future change to a section's `cwd`/slug would
  need the same treatment for chats already using it.

### `fs.symlink(target, path)` does NOT throw when `target` is an empty string
- **Problem:** `symlink('', linkPath, 'dir')` succeeds silently on macOS,
  creating a symlink that resolves to nothing. This let a real bug (a skill's
  `local_path` never being persisted after install — see below) report
  success at every layer: DB row said `installed`, the IPC call returned
  `{ok:true}`, the UI showed a green chip — while the symlink was dangling
  and the SDK could discover nothing.
- **Fix:** `linkSkillIntoSection` (`src/main/skillManager.ts`) now explicitly
  checks `existsSync(skillLocalPath)` and throws before calling `symlink` —
  never trust a filesystem write to fail loudly on bad input; assert first.
- **Broader lesson from this bug:** every layer of the skill-install pipeline
  (`installSkill` → `markSkillInstalled` → `skill:attach` → symlink) returned
  `{ok: true}` independent of whether the *previous* layer's output was
  actually usable. The fix was persisting the real path end-to-end
  (`markSkillInstalled` now takes and stores `localPath`) plus the assertion
  above — but the root cause was a plan defect (the plan itself specified
  `localPath: ''` with a comment describing the right design but not
  implementing it), not an implementer error. Per-task review against a plan
  cannot catch a bug the plan itself specifies; only a whole-branch review
  (or live testing) can.

### Migrations must assume the previous migration might have half-worked
- The `local_path`-persistence fix above needed its own follow-up migration
  (`UPDATE skills SET status='failed' WHERE status='installed' AND
  local_path=''`) to demote any rows a *pre-fix* build of the app had already
  written as "installed" — otherwise a later dedup-by-URL optimization would
  keep resurrecting the broken row forever. Any schema/data fix in an
  already-shipped table needs to consider rows written by the buggy version,
  not just rows written going forward.

## Phase 3 (2026-08-02)

### `ipcRenderer.invoke` rejects on any main-process throw — a design spec claimed otherwise, and was wrong
- **Problem:** the Phase 3 design spec asserted `api.chatList()`/`api.chatMessages()`
  "cannot itself fail in a way the renderer needs to handle" — reasoning that
  they're simple reads, so nothing could go wrong. That's false: `invoke`
  rejects whenever the corresponding `ipcMain.handle` callback throws (e.g. a
  `better-sqlite3` error), same as any other Electron IPC call. Four renderer
  call sites shipped with no `.catch()` as a direct result of trusting that
  claim — one path (`AddContextModal`'s skill picker) would have left every
  row permanently disabled on a rejection, with no recovery short of closing
  the modal.
- **Fix:** every `ipcRenderer.invoke` call in the renderer needs a `.catch()`
  (or `try/catch` around an `await`) that resolves to a real UI error state,
  not just a bare `.then()`. Treat "this IPC call can't fail" as a claim to
  verify, not a fact — it never is, for anything crossing the main/renderer
  boundary.

### `MessageList` has no built-in empty state — every consumer must supply its own
- **Problem:** `MessageList` (the shared transcript component) renders
  nothing for `messages: []` — no placeholder text, no guard. `ChatView`
  covers this by branching around `MessageList` entirely for an
  unstarted/empty chat (its own `unstarted` state, rendered instead of
  `<MessageList>`). `HistoryScreen` (Phase 3) initially rendered
  `<MessageList>` unconditionally once a chat was selected, so a real,
  reachable case — a chat row with zero messages (e.g. a first send that got
  refused before any message was persisted) — silently previewed as a blank
  pane with no explanation.
- **Fix:** any new consumer of `MessageList` must branch on `messages.length
  === 0` itself and render its own empty state; this is not something
  `MessageList` will ever do for you, by design (it's a display component,
  not a screen).
