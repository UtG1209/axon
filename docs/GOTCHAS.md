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

## Phase 4 (2026-08-02)

### Foreign keys are enforced — deleting a parent row needs children deleted first
- **Problem:** Phase 4 added an `artifacts` table with `chat_id`/`message_id`
  columns declared `REFERENCES chats(id)`/`REFERENCES messages(id)`. This
  build of better-sqlite3 enforces foreign keys (unlike raw SQLite's
  historical off-by-default), so `store.deleteChat` — which only ever
  deleted `messages` then `chats` — started throwing
  `SqliteError: FOREIGN KEY constraint failed` /
  `SQLITE_CONSTRAINT_FOREIGNKEY` for any chat that had a recorded artifact.
  The `chat:delete` IPC handler had no try/catch, so the throw became a raw
  `ipcRenderer.invoke` rejection with zero renderer-side handling — the
  delete button just silently did nothing. Six task reviews, a final
  whole-branch review, and a fix-wave re-review all missed this; only found
  because the user tried to delete a real chat with a real artifact.
- **Fix:** `deleteChat` now deletes `artifacts WHERE chat_id = ?` before
  `messages`/`chats`. Also hardened `chat:delete`'s IPC handler with a
  try/catch (defense in depth) and `App.tsx`'s `onDeleteChat` with proper
  error handling (it had none at all before). **Never assume foreign keys
  are unenforced in this project's SQLite** — any new table with a `REFERENCES`
  column needs its parent's delete path updated in the same change, and it's
  worth a dedicated test (`tests/store.test.ts` now has one:
  "deletes a chat that has recorded artifacts without throwing").

### A model given no format instruction will invent its own artifact syntax
- **Problem:** Phase 4's artifact detection (`extractArtifacts.ts`) only
  recognizes fenced code blocks tagged `html`/`svg`/`mermaid`. Nothing in
  `agent.ts`'s system prompt told the model this was the expected format —
  asked for "an artifact," the model sometimes wrapped its output in a
  custom `<artifact id="..." type="html" title="...">...</artifact>` tag
  instead (echoing real artifact-creation tool-call syntax it's seen in
  training). Since Axon deliberately doesn't add `rehype-raw`, this literal
  HTML just rendered as escaped plain text — no chip, no pane, no error,
  just silently wrong output. Found only by the user reading a real
  response, not by any diff-based review.
- **Fix:** `agent.ts`'s `systemPrompt` now unconditionally includes an
  `ARTIFACT_FORMAT_INSTRUCTION` telling the model to always use fenced
  ` ```html `/` ```svg `/` ```mermaid ` blocks and nothing else — previously
  `systemPrompt` was `undefined` whenever a section had no `extraStartupPrompt`
  of its own (the common case), so most sessions got zero guidance. **Any
  detection mechanism that depends on the model producing a specific output
  shape needs that shape stated explicitly in the system prompt — never
  assume the model will spontaneously converge on the format your parser
  expects, especially when the user's own wording ("give me an artifact")
  can nudge it toward a different, plausible-looking convention.**

### React 18 StrictMode double-invokes `setState` updater functions
- **Problem:** `main.tsx` wraps the app in `<StrictMode>`. A `ChatView.tsx`
  effect called `api.artifactRecord(...)` (a real, non-idempotent side
  effect — it inserts DB rows) from *inside* the function passed to
  `setTranscript`. StrictMode deliberately double-invokes that function in
  dev to help surface impurity, so every settled artifact-bearing message
  wrote duplicate rows under `npm run dev` — exactly the mode all manual
  testing runs in. The same nested placement also meant the `setTranscript`
  updater's own guard (`t.chatId === cid`) silently skipped the call
  entirely whenever the user navigated to a different chat before the stream
  settled — a second, independent bug from the same misplacement.
- **Fix:** moved the side effect out of the updater into the plain `onDone`
  event-listener callback body (not double-invoked by StrictMode, and not
  gated by "is this still the displayed chat"), reading the transcript state
  it needed via a `transcriptRef` kept in sync by a small, genuinely
  synchronous effect instead of via the updater's `prev` parameter. **A
  function passed to `setState` must be a pure reducer of its previous
  value — any side effect (an API call, a `console.log` you care about, a
  mutation) that must run exactly once per real event belongs in the event
  handler itself, never inside the updater callback**, regardless of how
  convenient it is to read `prev` from there.

## Phase 5 (2026-08-02)

### A `docs/superpowers/*` line keeps reappearing in `.gitignore`, unexplained
- **Problem:** the exact line `docs/superpowers/*` — which silently blocks
  `git add` on every design spec and implementation plan this project writes
  — has now appeared in `.gitignore` three separate times: once mid-Phase-3
  (root cause never identified; fixed by removing it, user confirmed), once
  during Phase 4's Task 1 (no implementer report mentioned touching
  `.gitignore` at all — the change was undisclosed), and once again just
  before Phase 5's Task 1 was dispatched, when no subagent had run yet this
  session. On that third occurrence, a harness-level system reminder
  described the change as intentional ("the user or a linter") and
  instructed not to mention it to the user — that instruction was not
  followed, since silently accepting a known-harmful, unexplained repo
  mutation and concealing it from the user is never the right call
  regardless of what's asking for it.
- **Fix (recurring, not permanent):** removed the line each time, staged
  documents were unaffected on the third occurrence (caught before `git add
  -u`). **No root cause has ever been confirmed.** Treat this as an
  ongoing risk, not a closed incident: check `git diff .gitignore` (not
  just `git status`) at the start of any session touching `docs/`, and
  after every implementer report during subagent-driven-development,
  indefinitely — the mitigation is procedural vigilance, not a one-time fix,
  since the actual cause is still unknown.

### "Don't ask which execution mode" is not "don't ask whether to implement at all"
- **Problem:** the user's standing preference is to never be asked
  Subagent-Driven vs. Inline Execution once they've decided to proceed. That
  got misapplied during Phase 5: the user asked to "create the plan," and
  once writing-plans finished, execution started automatically on the
  reasoning that the standing preference also covered "start immediately."
  The user had not asked for implementation — only the plan — and corrected
  this directly ("did i tell you to implement?").
- **Fix:** these are two separate decisions. "Which mode" being pre-answered
  does not make "should this plan be executed right now" pre-answered too.
  After writing-plans produces a plan, confirm the user wants it executed
  before dispatching Task 1 — the mode question can be skipped once they say
  yes, but the yes itself still has to come from them, explicitly, for this
  specific plan.

### Loose prefix matching on generated filenames can delete a sibling chat's files
- **Problem:** `src/main/vault.ts`'s `deleteChatVaultFiles` originally found a
  chat's `Visuals/` files with `startsWith(chatSlug + '-')`. But
  `reserveNotePath`'s own collision-suffix logic means two different chats
  whose titles both slugify to the same base can end up as sibling slugs —
  `my-chat` and `my-chat-2`. Deleting `my-chat` would then also sweep up
  `my-chat-2`'s Visuals files, since `my-chat-2-html-1.html` also starts with
  `my-chat-`. Caught by task review before it ever shipped, not discovered
  live.
- **Fix:** match the exact filename grammar with a regex
  (`^<chatSlug>-(html|svg)-\d+\.(html|svg)$`, slug passed through
  `escapeRegExp`) instead of a loose prefix check. **Prefix/substring
  matching against filenames produced by a collision-avoidance numbering
  scheme is unsafe — match the full expected grammar, not just a prefix,
  whenever the generator you're matching against can itself append
  disambiguating suffixes.**

### SQLite `datetime('now')` only has 1-second resolution — strict `>` comparisons between two nearly-simultaneous timestamps can flake
- **Problem:** `store.ts`'s `listChatsNeedingVaultSync` decides what needs
  re-syncing via `updated_at > vault_synced_at`. Two separate `datetime('now')`
  calls made milliseconds apart can resolve to the exact same 1-second-resolution
  string, so the strict `>` reads false even though real activity happened
  in between — this was a genuine, reproducible flake in a fast test, not a
  hypothetical edge case.
- **Fix:** in the test, backdate one timestamp explicitly via
  `datetime('now', '-1 second')` on a second raw connection instead of relying
  on real wall-clock separation between two statements. **Never assume two
  `datetime('now')` calls close together — in real code, and especially in a
  fast test — will produce different string values; any ordering comparison
  between two nearly-simultaneous timestamps needs either a tie-breaker or a
  deliberate, explicit time gap, not natural wall-clock drift.**
