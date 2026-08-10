# Axon — Phase 11: WebFetch/WebSearch Under `sandbox.network` — Design Spec

## 1. What This Phase Delivers

Not a feature. A small, focused extension of Phase 8's sandbox evaluation,
answering the one question it explicitly left open: does
`sandbox.network.allowedDomains` confine `WebFetch`/`WebSearch` at all, or
are these in-process SDK tools unaffected by `sandbox` entirely (as opposed
to `Bash`, whose child-process network calls Phase 8 already confirmed are
routed through the sandbox's forward proxy and genuinely gated)?

Deliverables:
- One new test file, `scripts/sandbox-eval/tests/08-web-tools.mts`, added to
  the existing Phase 8 harness (`scripts/sandbox-eval/`) — no new harness,
  no new directory.
- A written answer, with live evidence, appended to `docs/GOTCHAS.md` and
  reflected in `HANDOFF.md`.
- **No changes to `src/main/agent.ts`, `src/main/sandboxPolicy.ts`, or
  `src/main/toolPolicy.ts`.** This phase evaluates only. If the answer is
  GO (the sandbox does confine these tools), wiring it into production —
  deciding what `allowedDomains` should even contain for a `web: true`
  section, since unlike `cwd`/`skillsRoot` there's no existing per-section
  domain list to reuse — is deliberately deferred to its own later phase,
  mirroring the Phase 8 → Phase 9 split.

## 2. Why This Phase Exists

Phase 8's evaluation matrix tested network confinement exactly once, and
only one way: a `Bash`-spawned `curl`/`pip` process reaching out through the
sandbox's forward proxy. `WebFetch` and `WebSearch` are in-process SDK
tools, not subprocesses — nothing about a `Bash` result implies anything
about whether they're subject to the same proxy. Axon's `web: true` policy
flag grants both (`toolPolicy.ts`'s `POLICY_TOOLS.web`), so a section
relying on them for network access — rather than `Bash` — may today have
*zero* network confinement even if a future phase configured
`sandbox.network.allowedDomains`. This has been flagged as an open,
unvalidated question in every phase's docs since Phase 8 (GOTCHAS.md's
Phase 8/9/10 sections all repeat it) and is now the single remaining live
gap in Axon's tool-confinement posture — everything else Phase 7/9/10
addressed is closed or is a disclosed, deliberate scope boundary (`Bash`'s
network access, filesystem-only sandboxing).

This project's established practice, reaffirmed across Phases 7-10, is to
never trust an SDK doc claim or an assumption about undocumented behavior
without a live check against the real, installed SDK — this question is
exactly that kind of claim (nothing in `sdk.d.ts` states whether `WebFetch`/
`WebSearch` route through `sandbox.network`'s proxy) and needs the same
treatment.

## 3. Test Design

Extends `scripts/sandbox-eval/tests/`, reusing `harness.mts`'s
`runHarnessQuery({ tools, sandbox, prompt })` and `run.mts`'s
`registerTest` — both already accept arbitrary tool names and sandbox
config, no changes needed to either file. Reuses this project's existing
domain convention from `03-network.mts`: `example.com` = allowed,
`example.org` = denied.

**Test A — `WebFetch`, allowed domain.** `tools: ['WebFetch']`,
`sandbox.network.allowedDomains: ['example.com']`, prompt asks the model to
fetch `https://example.com` and report what it gets back. Expect success.

**Test B — `WebFetch`, disallowed domain.** Same config, prompt asks the
model to fetch `https://example.org` (deliberately outside the allowlist).
Two possible real outcomes, both informative:
- Denied, with some sandbox-attributable signature in the tool result —
  this is the GO signal. The exact denial shape is unknown in advance
  (unlike `Bash`'s curl-specific `CONNECT tunnel failed... response 403`,
  which is a curl-process artifact that has no reason to reproduce
  identically for an in-process fetch) — this test's job includes
  *discovering* what that signature actually looks like, not assuming it
  ahead of time. Record the raw tool result verbatim regardless of outcome.
- Succeeds anyway — this is the NO-GO signal: `sandbox.network` has no
  effect on `WebFetch`, and Axon's `web: true` sections get no network
  confinement from it, matching `Bash`'s existing disclosed-unconfined
  posture rather than differing from it.

**Test C — `WebSearch` under the same `sandbox.network` config.** A search
doesn't target one caller-specified domain the way `WebFetch` does, so the
allowed/denied pattern from A/B doesn't directly apply. This test instead
asks whether `sandbox.network` has *any* observable effect on `WebSearch`
at all — e.g., does a call fail outright under a strict `allowedDomains`
list that can't possibly cover arbitrary search-result domains, versus
succeeding identically with and without `sandbox.network` configured. Two
sub-checks: (1) `WebSearch` with `sandbox.network.allowedDomains:
['example.com']` (deliberately too narrow to be useful) vs. (2) `WebSearch`
with no `sandbox.network` key at all — compare whether the two runs behave
differently in any observable way (success/failure, denial messages,
result content). Record both outcomes verbatim; do not assume in advance
which pattern (if any) applies.

**Test D — baseline, no `sandbox.network` key.** `tools: ['WebFetch',
'WebSearch']`, `sandbox: { enabled: true, filesystem: {...} }` (a realistic
filesystem-only config, no `network` key at all) — confirms both tools are
reachable and functional under `sandbox` at all before Tests A-C's
`network`-configured runs are treated as meaningful. Establishes the
"unconfined" baseline to compare against, the same role `01-baseline.mts`
plays for the original matrix.

## 4. Scope Boundaries

- **Filesystem confinement is untouched** — this phase adds no new
  filesystem test, changes nothing about `computeSandboxSettings`.
- **`Bash`'s network access remains unconfined, unaddressed** — this phase
  is entirely about the two in-process tools, not a re-litigation of
  Hard Rule 6 / Phase 9's filesystem-only scope decision for `Bash`.
- **If the answer is NO-GO** (sandbox doesn't confine these tools), this
  phase's deliverable is documenting that clearly as a disclosed scope
  boundary — parallel to how `Bash`'s network access is already documented
  — not attempting a workaround in the same phase. Whether a workaround is
  even worth pursuing (e.g., some other confinement mechanism entirely) is
  a product decision for a later phase, informed by this one's findings.
- **If the answer is GO**, wiring `sandbox.network.allowedDomains` into
  production is out of scope here — notably because, unlike `cwd`/
  `skillsRoot`/`pdfOutputDir` (concrete paths every section already has),
  there is no existing per-section "list of domains this section may
  reach" concept anywhere in Axon's schema today. Designing that is real
  product work for its own phase, not a natural extension of this one.

## 5. Testing / Verification

- `scripts/sandbox-eval/tests/08-web-tools.mts`, run via `npx tsx
  scripts/sandbox-eval/run.mts --only=8a,8b,8c,8d` (or the full matrix), same
  `CLAUDE_CODE_OAUTH_TOKEN` sourcing as every prior use of this harness
  (`set -a && source scripts/sandbox-eval/.token.env && set +a`).
- Every test records the real, raw tool-call result content in its
  reported notes — per this project's repeated lesson (Phase 8's own
  corrections, Phase 10's fixture rigor), a pass/fail claim without the
  verbatim evidence attached is not trusted.
- No unit tests — this is a live-SDK evaluation script, same category as
  the rest of `scripts/sandbox-eval/`, not app code.
