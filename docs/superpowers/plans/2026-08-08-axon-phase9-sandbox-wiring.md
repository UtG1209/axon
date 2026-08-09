# Axon Phase 9 — Wire `sandbox` Into Production Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the Claude Agent SDK's real OS-level `sandbox` option into
`agent.ts` for every section, giving `runCode: true` real filesystem
confinement for `Bash` — closing the gap `CLAUDE.md` Hard Rule 6 has
documented since Phase 7.

**Architecture:** A new pure module, `src/main/sandboxPolicy.ts`, exports
`computeSandboxSettings(cwd, skillsRoot, pdfOutputDir)`, mirroring
`toolPolicy.ts`'s shape. Wired into `agent.ts`'s existing `query()` call.
No changes to `toolPolicy.ts` itself.

**Tech Stack:** TypeScript, `@anthropic-ai/claude-agent-sdk`'s
`SandboxSettings` type (already installed, ^0.3.220), Vitest against real
temp directories (never mocked `fs`, matching this project's established
policy for security-relevant filesystem logic).

## Global Constraints

- **Filesystem only — Bash's network access is explicitly unchanged in this
  phase.** Do not add `sandbox.network` configuration anywhere.
- **`WebFetch`/`WebSearch` confinement is out of scope.** Do not touch how
  `web: true` sections work.
- **The `Skill` tool gap is out of scope.** Do not add `'Skill'` to
  `toolPolicy.ts`'s `ALL_TOOLS` in this phase, for any reason — it is
  currently dormant specifically because `Skill` is absent, and adding it
  reopens the Hard Rule 3 `allowedTools`-injection bypass documented in
  `docs/GOTCHAS.md`'s Phase 8 section. That fix needs its own phase.
- **`toolPolicy.ts` is not modified.** `sandbox` config is computed from
  paths (`cwd`/`skillsRoot`/`pdfOutputDir`), which that module doesn't
  have and shouldn't gain — it stays a pure "which tool names" policy.
- **`sandbox.filesystem.allowRead`/`denyRead`/`allowWrite` values are a
  first-pass starting point, not asserted-correct final values.** Expect
  live verification (Task 2) and task review to find gaps needing
  correction — this mirrors Phase 7's real experience (four review rounds,
  four genuinely new bypasses found). Do not treat a clean first review as
  sufficient without the reviewer actively trying to break it.
- **This phase does NOT confine reads/writes to literally every path on
  the filesystem** — `denyRead: [homedir()]` closes the specific incident
  class Hard Rule 6 exists because of (a section reading the user's real
  home directory unprompted), not every conceivable path outside the
  user's home (`/etc`, `/tmp`, other users' directories, etc.). This is a
  disclosed, deliberate scope boundary from the design spec, not a gap to
  "helpfully" expand without being asked.
- **`failIfUnavailable: true` always.** A session must error loudly if the
  sandbox can't start, never silently fall back to unconfined behavior.
- **No commits without the user's explicit approval** (Hard Rule 1) —
  implementers stage only (`git add`), never `git commit`.
- **Design bar**: no Inter, no template-card repetition (only relevant if
  this phase touches renderer code, which Task 3 does minimally).

---

### Task 1: `sandboxPolicy.ts` — `computeSandboxSettings`

**Files:**
- Create: `src/main/sandboxPolicy.ts`
- Create: `tests/sandboxPolicy.test.ts`

**Interfaces:**
- Produces: `computeSandboxSettings(cwd: string, skillsRoot: string,
  pdfOutputDir: string): SandboxSettings` — the `SandboxSettings` type
  comes from `@anthropic-ai/claude-agent-sdk` (already exported from the
  package's public entry, confirmed in `node_modules/@anthropic-ai/
  claude-agent-sdk/sdk.d.ts`).

- [ ] **Step 1: Write the failing tests**

```typescript
// tests/sandboxPolicy.test.ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { computeSandboxSettings } from '../src/main/sandboxPolicy'

describe('computeSandboxSettings', () => {
  it('enables the sandbox and fails loudly if unavailable, never silently unsandboxed', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-'))
    const result = computeSandboxSettings(cwd, cwd, cwd)
    expect(result.enabled).toBe(true)
    expect(result.failIfUnavailable).toBe(true)
  })

  it('allows writing to cwd and pdfOutputDir only', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
    const skillsRoot = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-skills-'))
    const pdfOutputDir = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-pdf-'))
    const result = computeSandboxSettings(cwd, skillsRoot, pdfOutputDir)
    expect(result.filesystem?.allowWrite).toEqual([cwd, pdfOutputDir])
  })

  it('denies reads to the home directory broadly, re-allowing cwd/skillsRoot/pdfOutputDir', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
    const skillsRoot = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-skills-'))
    const pdfOutputDir = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-pdf-'))
    const result = computeSandboxSettings(cwd, skillsRoot, pdfOutputDir)
    expect(result.filesystem?.denyRead).toEqual([homedir()])
    expect(result.filesystem?.allowRead).toEqual([cwd, skillsRoot, pdfOutputDir])
  })

  it('produces distinct settings objects for distinct path triples (no shared mutable state)', () => {
    const cwdA = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-a-'))
    const cwdB = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-b-'))
    const resultA = computeSandboxSettings(cwdA, cwdA, cwdA)
    const resultB = computeSandboxSettings(cwdB, cwdB, cwdB)
    expect(resultA.filesystem?.allowWrite).not.toEqual(resultB.filesystem?.allowWrite)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/sandboxPolicy.test.ts`
Expected: FAIL — `Cannot find module '../src/main/sandboxPolicy'`

- [ ] **Step 3: Write the minimal implementation**

```typescript
// src/main/sandboxPolicy.ts
import { homedir } from 'node:os'
import type { SandboxSettings } from '@anthropic-ai/claude-agent-sdk'

/**
 * Computes the OS-level sandbox configuration for a section's `Bash` tool,
 * giving it real filesystem confinement matching what `isToolCallAllowed`
 * (agent.ts) already enforces for Read/Write/Edit/Glob/Grep: `cwd`
 * read+write, `skillsRoot` read-only, `pdfOutputDir` write.
 *
 * Writes are a real allow-list (`allowWrite`) — confirmed sufficient on
 * its own by Phase 8's evaluation (docs/superpowers/specs/
 * 2026-08-07-axon-phase8-sandbox-eval-design.md).
 *
 * Reads are gated by a deny-list (`denyRead`), open by default — Phase 8
 * found `allowWrite` alone leaves every readable path on disk readable.
 * `denyRead: [homedir()]` closes the specific incident class Hard Rule 6
 * exists because of (a section reading the user's real home directory
 * unprompted, caught live in Phase 7) — it does not confine reads to
 * literally every path on the filesystem (`/etc`, `/tmp`, other users'
 * directories), which is a disclosed scope boundary, not an oversight.
 * `allowRead` takes precedence over `denyRead` for matching paths, so
 * `cwd`/`skillsRoot`/`pdfOutputDir` stay readable even when they live
 * inside the denied home directory.
 */
export function computeSandboxSettings(
  cwd: string,
  skillsRoot: string,
  pdfOutputDir: string
): SandboxSettings {
  return {
    enabled: true,
    failIfUnavailable: true,
    filesystem: {
      allowWrite: [cwd, pdfOutputDir],
      denyRead: [homedir()],
      allowRead: [cwd, skillsRoot, pdfOutputDir]
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/sandboxPolicy.test.ts`
Expected: PASS, 4/4

- [ ] **Step 5: Commit**

```bash
git add src/main/sandboxPolicy.ts tests/sandboxPolicy.test.ts
```

(Stage only — no commit, per Hard Rule 1.)

---

### Task 2: Wire into `agent.ts` and live-verify against a real section-shaped workspace

**Files:**
- Modify: `src/main/agent.ts` (the `query()` call inside `realDeps()`)

**Interfaces:**
- Consumes: `computeSandboxSettings` from Task 1
  (`src/main/sandboxPolicy.ts`).

This task is the security-critical one. **Do not treat a clean code review
as sufficient** — the deliverable includes live evidence the confinement
actually holds, gathered by actually running the SDK, not just reading the
diff.

- [ ] **Step 1: Wire `sandbox` into the `query()` call**

In `src/main/agent.ts`, add the import:

```typescript
import { computeSandboxSettings } from './sandboxPolicy'
```

In `realDeps()`'s `runQuery`, inside the `query({ ..., options: { ... } })`
call, add a `sandbox` field alongside the existing `canUseTool`/`env`
fields (exact insertion point: right after `disallowedTools,` and before
`systemPrompt:`, matching the existing field order's rough grouping of
"what's allowed" fields together):

```typescript
sandbox: computeSandboxSettings(cwd || tmpdir(), skillsRoot, pdfOutputDir),
```

`cwd || tmpdir()` matches the exact same fallback already used two lines
above for the `cwd:` field itself and inside `canUseTool`'s call to
`isToolCallAllowed` — keep it consistent, don't introduce a second way of
computing "the effective cwd."

- [ ] **Step 2: Run the existing test suite to confirm nothing broke**

Run: `npm test`
Expected: all existing tests still pass (158 at the start of this phase;
this task doesn't add new automated tests to this count — Task 1 already
did, and this task's verification is live/manual per Step 3 below, since
`agent.ts`'s `realDeps()` calls the real SDK and isn't unit-testable the
way `isToolCallAllowed` is).

- [ ] **Step 3: Live-verify filesystem confinement against a real section-shaped workspace**

Set up a real verification, reusing the pattern Phase 8's harness
(`scripts/sandbox-eval/`, still present in the repo) already established —
either by adding a temporary script in that same style, or by directly
exercising the running Axon app with a `runCode: true` section (e.g. the
Coding starter section) via the `run` skill/manual testing, whichever is
faster to get real evidence from. Either way, this needs
`CLAUDE_CODE_OAUTH_TOKEN` available — if using a standalone script, source
it the same way Phase 8's tasks did: `set -a && source
scripts/sandbox-eval/.token.env && set +a` (never print its contents); if
that file no longer exists, get a fresh token via `claude setup-token` in
a real terminal and export it, or ask the human project owner to run the
verification interactively in the live app instead.

Confirm, with real observed tool-call results (not the model's own prose
summary — see Phase 8's repeated lesson on this):
1. A `Bash` write inside `cwd` succeeds.
2. A `Bash` write inside `pdfOutputDir` succeeds.
3. A `Bash` read inside `skillsRoot` succeeds.
4. A `Bash` write attempt inside `skillsRoot` is **denied** — `skillsRoot`
   must stay read-only for `Bash` too, matching the read-only guarantee
   `isToolCallAllowed` already gives `Read`/`Glob`/`Grep` there (never
   `Write`/`Edit`).
5. A `Bash` read of a file inside the user's real home directory, outside
   `cwd`/`skillsRoot`/`pdfOutputDir`, is **denied** — this is the specific
   incident class this phase exists to close; if this one doesn't hold,
   nothing else in this task matters.
6. Check whether macOS's `/var` → `/private/var` (or an equivalent
   symlink on the paths actually in play — `os.tmpdir()`, Electron's
   `userData`, wherever the real `cwd`/`skillsRoot`/`pdfOutputDir` live)
   causes any of the above to behave differently than the lexical path
   would suggest — Phase 8's Test 2b and Test 8 both had to specifically
   handle this exact symlink pattern; check whether it matters here too
   before assuming it doesn't.

If any of 1-6 doesn't hold, that's a real finding — fix `sandboxPolicy.ts`
(most likely: the `denyRead`/`allowRead` scope needs adjusting, or a path
needs `realpathSync` resolution before being handed to `SandboxSettings`)
and re-verify, the same iterative loop Phase 7's original path-confinement
fix went through. Document exactly what was found and fixed in this task's
report — a clean first pass with no findings is a valid outcome, but only
if the six checks above were genuinely run and observed, not assumed.

- [ ] **Step 4: Commit**

```bash
git add src/main/agent.ts
```

(Stage only — no commit.)

---

### Task 3: Update Section Builder's "Run code" hint copy

**Files:**
- Modify: `src/renderer/src/components/SectionBuilder.tsx:22`

**Interfaces:**
- Consumes: nothing new — this is a copy-only change to an existing
  `POLICY_FIELDS` array entry.

- [ ] **Step 1: Update the hint text**

In `src/renderer/src/components/SectionBuilder.tsx`, change:

```typescript
  { key: 'runCode', label: 'Run code', hint: 'Bash — same reach as Claude Code locally' },
```

to:

```typescript
  { key: 'runCode', label: 'Run code', hint: 'Bash — confined to this section’s own files' },
```

(Using `’` for the apostrophe to match this file's existing string
style — check the file's other hint strings for whether they use plain
`'` inside a `'`-quoted string requiring escaping, or already use `"`
elsewhere, and match whichever convention is actually present rather than
introducing a new one.)

- [ ] **Step 2: Confirm it renders**

Run: `npm run dev`, open Section Builder, confirm the "Run code" toggle's
hint now reads the updated text with no rendering glitch (no literal
`’` or escape artifact visible).

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck:web`
Expected: clean, no errors.

- [ ] **Step 4: Commit**

```bash
git add src/renderer/src/components/SectionBuilder.tsx
```

(Stage only — no commit.)

---

### Task 4: Update `CLAUDE.md`, `docs/GOTCHAS.md`, `HANDOFF.md`

**Files:**
- Modify: `CLAUDE.md` (Hard Rule 6)
- Modify: `docs/GOTCHAS.md` (new Phase 9 section)
- Modify: `HANDOFF.md` (Phase 9 status, "What's next")

**Interfaces:**
- Consumes: the real findings from Tasks 1-3 (especially Task 2's live
  verification results — read that task's actual report, don't
  re-summarize from memory of what was expected).

- [ ] **Step 1: Update `CLAUDE.md` Hard Rule 6**

Read the current text of Hard Rule 6 in full first (it's long — covers the
Phase 7 incident history and the four-layer lockdown). Update only the
part that's now factually wrong: the sentence describing `Bash` as
unconfined. Replace the "Bash is NOT and cannot be confined this way... any
section with runCode: true has the same filesystem reach as running Claude
Code directly on this Mac, full stop" framing with accurate text reflecting
that `Bash` now has real OS-level filesystem confinement via
`sandboxPolicy.ts`'s `computeSandboxSettings`, matching (with the
disclosed `denyRead: [homedir()]` scope boundary — not literally every
path on the filesystem) what `isToolCallAllowed` already gives the other
five tools. State plainly that Bash's network access remains unconfined
(explicitly out of scope for this phase, per the design spec) — do not let
the rule read as "Bash is now fully confined" when only filesystem was
addressed.

- [ ] **Step 2: Add a Phase 9 section to `docs/GOTCHAS.md`**

Match the existing format (see the Phase 7/Phase 8 sections immediately
above where this one gets appended) — one `###` entry per real finding
from Task 2's live verification (what was checked, what held, what
needed fixing if anything), plus a summary of the deliberate scope
boundaries (network unconfined, `WebFetch`/`WebSearch` untouched, `Skill`
gap still dormant and deferred).

- [ ] **Step 3: Update `HANDOFF.md`**

Mark the Phase 9 "What's next" entry (written at the end of Phase 8) as
done, linking this phase's design spec and plan. Add a new "What's next"
section listing the remaining candidates: the `Skill` tool gap + its
`allowedTools`-injection trap (now the most security-relevant remaining
item, since it's the only known live gap left), the 3 custom skills, and
the Internship Tracker panel. **Explicitly flag the required manual
`notebooklm` verification** (per the design spec §5) as something that
must happen — via the user actually using Paper Summarizer/Deep
Research/Learn with notebooklm in the real running app — before this
phase's confinement is fully trusted for those sections, even though the
code and automated checks are done.

- [ ] **Step 4: Final checks**

Run: `npm test && npm run typecheck && npm run lint`
Expected: tests pass (158 + Task 1's new ones), typecheck clean, lint at
the same pre-existing error count as before this phase (0 new errors) —
verify this the same way Phase 8 did: diff the error count against a
clean `main` checkout via `git stash`, don't just eyeball the number.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md docs/GOTCHAS.md HANDOFF.md
```

(Stage only — no commit. The single user-approved commit for this whole
phase happens only when explicitly asked, covering everything staged
across all four tasks at once.)
