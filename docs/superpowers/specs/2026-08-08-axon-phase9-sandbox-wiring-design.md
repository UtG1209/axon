# Axon — Phase 9: Wire `sandbox` Into Production — Design Spec

## 1. What This Phase Delivers

Real OS-level filesystem confinement for `Bash`, for every section with
`runCode: true`. This is the follow-through on Phase 8's evaluation
(`docs/superpowers/specs/2026-08-07-axon-phase8-sandbox-eval-design.md`,
verdict: GO) — closing the gap `CLAUDE.md` Hard Rule 6 has documented since
Phase 7: "any section with `runCode: true` has the same filesystem reach as
running Claude Code directly on this Mac, full stop."

No new section-level toggle. `runCode: true` already means "this section
can run shell commands" in every section's Section Builder UI and in the
7 starter sections' policies (`src/main/starterSections.ts`); after this
phase it means the same thing, just actually confined the way users
already believe it to be (per Hard Rule 6, the "Run code" hint in Section
Builder already discloses "Bash — same reach as Claude Code locally," which
becomes false once this ships and should be corrected in the same phase).

**Explicitly out of scope**, each with a one-sentence reason:
- **Bash's network access** — Hard Rule 6's named concern is filesystem
  reach, not network; per-section domain allowlisting is a much larger,
  more fragile undertaking (Phase 8 needed two tries even for one narrow
  `pip install` test) and isn't addressed here. Not a regression — network
  access for `runCode: true` sections stays exactly as unrestricted as it
  is today.
- **`WebFetch`/`WebSearch` confinement** for `web: true` sections — Phase 8
  never validated whether `sandbox.network` even applies to these in-process
  SDK tools at all (only Bash-spawned `curl` was tested). Stays a documented
  open question, not solved here.
- **The `Skill` tool gap** (`toolPolicy.ts`'s `ALL_TOOLS` has no `Skill`
  entry) and its `allowedTools`-injection trap, both found during Phase 8's
  final review (`docs/GOTCHAS.md`'s Phase 8 section) — currently dormant
  (since `Skill` isn't in `ALL_TOOLS`, the trap can't fire), and wiring
  `sandbox` doesn't require touching either. Left for its own future phase
  with its own dedicated review rounds, the same treatment this phase itself
  is getting.

## 2. Architecture

A new module, `src/main/sandboxPolicy.ts`, mirroring `toolPolicy.ts`'s
shape and spirit: one pure, exported function, no Electron dependency,
directly unit-testable against real temp directories (same policy this
project already applies to `isToolCallAllowed` in `agent.ts`, for the same
reason — this is security-relevant filesystem logic, and real `lstatSync`/
`realpathSync` behavior against a mocked `fs` has already once let a real
bug through, per that function's own doc comment).

```typescript
export function computeSandboxSettings(
  cwd: string,
  skillsRoot: string,
  pdfOutputDir: string
): SandboxSettings
```

Wired into `agent.ts`'s `realDeps()`, in the same `query()` call that
already has `cwd`/`skillsRoot`/`pdfOutputDir` in scope (all three are
already fields on `RunQueryArgs`, no signature changes needed there):

```typescript
sandbox: computeSandboxSettings(cwd || tmpdir(), skillsRoot, pdfOutputDir)
```

**Always passed, unconditionally** — not gated on whether the section's
`tools` includes `Bash`. If `Bash` isn't in `tools`, the four-layer
lockdown (Hard Rule 3) already means it's never called, so a `sandbox`
setting for a tool that can't run is simply inert. Passing it unconditionally
avoids a second conditional path to keep in sync with `toolPolicy.ts`'s own
`runCode` flag, and matches this codebase's existing preference for "no
exceptions" security logic (see Hard Rule 3's `allowedTools: []` always,
never conditionally).

`toolPolicy.ts` and `computeToolAccess` are **not modified** — they stay
path-free, exactly as today. `sandbox` is a runtime/execution-path concern
computed from the three paths `agent.ts` already threads through, not a
"which tool names are enabled" policy decision.

## 3. Filesystem Confinement Scheme

**Goal:** parity with what `isToolCallAllowed` already enforces for
`Read`/`Write`/`Edit`/`Glob`/`Grep` — `cwd` read+write, `skillsRoot`
read-only, `pdfOutputDir` write. Phase 8 established the mechanics needed:

- **Writes are a real allow-list.** `sandbox.filesystem.allowWrite: [cwd,
  pdfOutputDir]` is expected to be directly sufficient — Phase 8's Test 3
  confirmed `allowWrite` genuinely gates writes and nothing more is needed.
- **Reads are a deny-list, open by default.** Phase 8's Test 2/2b found
  `denyRead` (unset by default) is what actually gates reads — `allowWrite`
  alone leaves every readable path on disk readable. The starting approach:
  `denyRead: [homedir()]` (broadly denies the user's home directory — the
  exact incident class Hard Rule 6/Phase 7 exists because of: a section
  reading the user's real home directory unprompted) with `allowRead: [cwd,
  skillsRoot, pdfOutputDir]` carving back exactly the same three roots
  `isToolCallAllowed` already allows for reads.

**This does not claim universal filesystem invulnerability**, and the
design doc says so plainly: denying `homedir()` closes the specific,
already-happened incident class, not every conceivable path on the
filesystem (`/etc`, `/tmp`, other users' home directories, etc. — none of
which contain this user's data, and none of which were the subject of the
original incident). If empirical testing during implementation finds this
scope is too narrow, tightening it is exactly the kind of finding a review
round should surface — not something to guess correctly on the first try.

**Explicitly expect this needs the same multi-round security review Phase
7's original path-confinement fix needed.** HANDOFF.md's own process note
after that experience: "A security-critical filesystem/permissions check
needs review rounds until a round finds nothing new, not a fixed number of
rounds." Four rounds found four genuinely new bypasses last time (`~`
expansion, dangling symlinks, case-insensitivity, two hardening gaps). The
implementation plan for this phase should budget for the same open-ended
review loop, not a fixed one-or-two-round expectation.

## 4. Startup Behavior

`failIfUnavailable: true` — if the sandbox can't start on the user's Mac
(missing dependency, unsupported platform), the session should error
loudly rather than silently falling back to today's fully-unconfined
behavior. Phase 8 confirmed the sandbox starts cleanly on this Mac with
zero extra dependencies, so this is expected to be a non-issue in practice,
but the failure mode when it does trigger must be visible to the user (a
chat-level error, matching how every other `query()` failure already
surfaces via `TurnHandlers.onError`), never a silent unsandboxed fallback.

## 5. Required Manual Verification Before Done

`notebooklm` (attached to Paper Summarizer, Deep Research, Learn — all
`runCode: true`, all newly sandboxed by this phase) needs an interactive,
visible-browser Google login as a one-time setup step, per its own
`SKILL.md` (confirmed directly during Phase 8). Whether that flow still
works once every section running it is sandboxed was never verified headlessly
in Phase 8 and can't be — it needs a real person completing a real login in
a real section, in the actual running app. This is a **required manual
test step before this phase is considered done**, the same category as
every prior phase's "user testing is not a formality" lesson
(`HANDOFF.md`'s recurring process note) — budget for it explicitly rather
than treating automated tests + code review as sufficient here.

## 6. Section Builder Copy

The "Run code" toggle's hint text in Section Builder currently reads "Bash
— same reach as Claude Code locally" (per `CLAUDE.md` Hard Rule 6's own
reference to it). Once this phase ships, that's no longer accurate — update
the copy in the same phase, not as a follow-up, since shipping confinement
while the UI still discloses the opposite is a real (if minor) user-facing
inconsistency.

## 7. Testing

- `sandboxPolicy.test.ts`: unit tests for `computeSandboxSettings` against
  real temp directories (never a mocked `fs`, matching `isToolCallAllowed`'s
  own established testing philosophy) — verifying the returned
  `SandboxSettings` object's exact shape for a given `(cwd, skillsRoot,
  pdfOutputDir)` triple.
- Live verification during implementation should reuse the Phase 8 harness's
  patterns (`scripts/sandbox-eval/`, still in the repo) rather than
  reinventing a test-and-observe loop from scratch — e.g. a temporary
  addition to that harness (or a similarly-shaped one-off script) that
  drives real sections' actual `cwd`/`skillsRoot`/`pdfOutputDir` through
  `computeSandboxSettings` and confirms the resulting confinement matches
  `isToolCallAllowed`'s existing guarantees, before trusting it in the
  running app.
- The manual `notebooklm` check (§5) is separate from and in addition to
  the above — it's a real-app, real-user-action verification step, not
  something a script can stand in for.
