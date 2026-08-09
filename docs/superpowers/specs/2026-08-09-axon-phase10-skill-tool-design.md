# Axon — Phase 10: Enable the `Skill` Tool Safely — Design Spec

## 1. What This Phase Delivers

Real, structural skill invocation for sections. Today a section's attached
skills are passed to the SDK (`skills: [...]` in `agent.ts`'s `realDeps()`)
and their files are readable via `Read`/`Bash` (`skillsRoot` is an allowed
root in `isToolCallAllowed`), but the model can never invoke one through the
SDK's own `Skill` tool — `toolPolicy.ts`'s `ALL_TOOLS` has no `Skill` entry,
so the SDK never exposes the tool to the model at all. Phase 8 watched this
live: a model asked to use the `pdf` skill groped around with `ls -la
.staging-pdf/skills/pdf/` instead of just calling it.

This phase makes `Skill` actually available, for exactly the sections that
already have skills attached, without reopening the Hard Rule 3 auto-approve
bypass Phase 8 found lurking behind it (see §3).

**Out of scope**, each with a reason:
- **`WebFetch`/`WebSearch` confinement under `sandbox.network`** — a
  separate, unexplored question (in-process SDK tools vs. `Bash`
  subprocesses) that deserves its own investigation, not a bolt-on here.
  Stays open, tracked in `HANDOFF.md`.
- **A new per-section "can invoke skills" toggle** — skill attachment in
  Section Builder is already the deliberate, curated permission decision;
  adding a second gate on top of it would be a distinction without a
  practical difference. `Skill` availability is keyed off "this section has
  ≥1 installed skill attached," automatically.
- **Any change to `toolPolicy.ts`/`computeToolAccess`** — see §2. That
  function stays a pure function of the 4 boolean policy flags, unchanged.

## 2. Architecture

`computeToolAccess` is not touched. The new logic lives entirely in
`ipc.ts`'s `chat:send` handler, at the one place `tools` and `skills` are
already both in scope, right before they're passed into `agent.sendMessage`:

```typescript
const { tools, disallowedTools } = computeToolAccess(section.toolPolicy)
const skills = store
  .listSkillsForSection(section.id)
  .filter((s) => s.status === 'installed')
  .map((s) => s.slug)
if (skills.length > 0) tools.push('Skill')
```

No signature changes to `RunQueryArgs`, `computeToolAccess`, or
`realDeps()` — `tools` already flows into both the SDK's `tools` option and
`canUseTool`'s `allowed` set (`new Set(tools)` in `agent.ts`) exactly as
every other tool name does.

`disallowedTools` (the complement of `tools` within `toolPolicy.ts`'s fixed
`ALL_TOOLS` list) is unaffected either way, since `Skill` was never a member
of `ALL_TOOLS` and stays out of it — it doesn't need to be added there, and
adding it would incorrectly imply `Skill` is governed by the same 4-flag
policy the other 8 tools are.

## 3. Security Model — Why `canUseTool` Doesn't Need to See `Skill` Calls

Verified directly against this project's installed SDK
(`@anthropic-ai/claude-agent-sdk@0.3.220`, the same version Phase 8/9 tested
against) by deminifying `sdk.mjs`: `skills: [...]` unconditionally appends
`Skill(<name>)` entries to the wire-level `--allowedTools` flag sent to the
CLI subprocess, for every name in the array — `if(Lr.length>0)
H.push("--allowedTools",Lr.join(","))`. This happens **today, already, in
production**, for every section with attached skills; it's inert only
because `Skill` isn't in `tools`, so the SDK never exposes the tool to the
model to call. Phase 8 proved the consequence once `Skill` *is* added to
`tools`: the model's `Skill` call arrives pre-approved, and `canUseTool`
records zero invocations for it. This is not fixable from Axon's side — it
is how the SDK's skill-invocation path works, not a bug in `canUseTool`.

**Why this is still safe:**

1. **The `skills` array is the real boundary, and it's server-side
   controlled.** Per `sdk.d.ts`: unlisted skill names are "hidden from the
   model's listing and rejected by the Skill tool." The array itself is
   assembled in `ipc.ts` from `store.listSkillsForSection`, entirely inside
   the main process — never influenced by model output. A section cannot
   invoke a skill it wasn't given, regardless of what it types into a
   `Skill` tool call.
2. **A `Skill` call only loads that skill's own instructions into context.**
   It grants no new filesystem, network, or exec capability by itself — a
   section can already `Read` the exact same `SKILL.md` content today via
   the existing `skillsRoot` allow in `isToolCallAllowed`. `Skill` changes
   *how the model discovers and uses* content it already had full read
   access to, not *what it can reach*.
3. **Everything the skill's instructions get the model to actually do next
   stays fully gated.** A skill can tell the model to run `Bash`, `Read`, or
   `Write` — every one of those calls still goes through the complete,
   untouched four-layer lockdown (`tools`/`disallowedTools`/`canUseTool`/
   `isToolCallAllowed`), plus Phase 9's OS-level sandbox for `Bash`. Nothing
   about this phase touches that enforcement.

So the fix is not "make `canUseTool` intercept `Skill`" (structurally
impossible) — it's "confirm the SDK's own array-based gate is real and
sufficient, then document it as the one explicit, deliberate exception to
Hard Rule 3's four-layer model, with the reasoning above" rather than
leaving it as an unaddressed trap.

## 4. `isToolCallAllowed`/`canUseTool` — No Change Needed, and Why That's Fine

`extractPathArgs` already returns `[]` for any tool name it doesn't
recognize, and `Skill` isn't one of the tools it special-cases. So *if* a
future SDK version ever starts routing `Skill` through `canUseTool` after
all (behavior this phase does not control and cannot guarantee stays
constant), `isToolCallAllowed` already degrades correctly: it checks
`allowedTools.has('Skill')` (true, since §2 adds it to `tools` exactly when
`Skill` should be available) and returns `allowed: true` with no path checks
— the right answer, since `Skill` takes no filesystem-path argument to
confine. This is forward-compatible by construction, not by a new special
case that needs writing or testing now.

## 5. Verification Plan

**Unit-testable (Vitest):** the `ipc.ts` conditional (`skills.length > 0 =>
tools.push('Skill')`) — pure, no SDK involved.

**Live-SDK verification**, reusing the `scripts/sandbox-eval/`-style harness
pattern (a standalone script against the real SDK, not shipped as unit
tests) rather than reinventing one:

- A section with a real attached skill (e.g. `pdf`) gets an actual `Skill`
  tool_use call through the **production** wiring (`agent.ts`/`ipc.ts`),
  not Phase 8's synthetic eval config — closing the exact gap Phase 8's own
  corrections flagged ("what Test 5 proves... does not prove... the pdf
  skill works end-to-end via the SDK's real skill-invocation path").
- Confirm `canUseTool` genuinely never fires for that call, re-verified
  against production code specifically (Phase 8 only proved this in the
  eval harness).
- Confirm a `Skill` call for a name **not** in that section's `skills`
  array is actually rejected by the SDK. This is currently only a doc
  comment in `sdk.d.ts`, never independently verified — per this project's
  own recurring lesson (treating a documented claim as fact without
  checking is "the exact false assumption this test was built to catch"),
  this needs a real adversarial-prompt test (e.g. a section with only `pdf`
  attached, explicitly prompted to invoke a bundled skill like `dataviz`
  that Phase 8 found is still "discovered" even when not in the `skills`
  array), not a trust-the-docs pass.
- Spot-check that a normal `Bash`/`Read`/`Write` call triggered by a skill's
  own instructions still goes through the full, untouched lockdown — not
  exhaustive (Phase 7/9 already proved this layer works generally), just
  confirming this phase didn't accidentally change it.

**Expect this needs the same open-ended review discipline as every prior
security-critical change in this codebase** (Phase 7: four rounds, each
finding something genuinely new; Phase 9: a hole found only on the final
whole-branch review) — budget for review rounds until one comes back with
nothing new, not a fixed count.

## 6. Documentation Updates

- **`CLAUDE.md` Hard Rule 3**: add the `Skill`-is-different callout — the
  SDK's own `skills` array is the enforcement boundary for that one tool,
  not `canUseTool`, with a one-line pointer to this doc's §3 reasoning.
- **`docs/GOTCHAS.md`**: a Phase 10 section recording the verification
  results (§5), matching every prior phase's pattern.
- **`HANDOFF.md`**: mark this item done, update the "What's next" list.
