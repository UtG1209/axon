// scripts/sandbox-eval/tests/08-web-tools.mts
import { registerTest } from '../run.mts'
import { makeTempWorkspace, runHarnessQuery } from '../harness.mts'
import type { HarnessRunResult } from '../harness.mts'

function toolCallSummary(result: HarnessRunResult, toolName: string): string {
  const calls = result.toolCalls.filter((c) => c.toolName === toolName)
  return JSON.stringify(calls)
}

// Tests 8a-8d (below) found that WebFetch/WebSearch are blocked by a
// pre-sandbox permission gate ("Claude requested permissions to use
// WebFetch, but you haven't granted it yet") that fires identically with
// or without any `sandbox` config at all — so none of those four tests
// ever actually reached the network-sandbox layer being investigated.
// `Options.permissionMode: 'bypassPermissions'` (paired with the required
// `Options.allowDangerouslySkipPermissions: true` — sdk.d.ts:1735,1748)
// is the documented way past that gate. `harness.mts`'s `runHarnessQuery`
// spreads `opts.extraOptions` last into the real `query()` call, after
// `sandbox`, so passing both keys via `extraOptions` reaches the SDK
// without needing any harness change. This is a disposable evaluation
// harness, not production Axon — Hard Rule 3 forbids exactly this kind of
// permission shortcut in `src/main/agent.ts`, but that rule has no bearing
// here.
const BYPASS_PERMISSIONS = {
  permissionMode: 'bypassPermissions',
  allowDangerouslySkipPermissions: true
} as const

// The exact generic gate message tests 8a-8d all returned, verbatim. Used
// to tell "still blocked by the same pre-sandbox gate, bypass didn't take"
// apart from "reached the network-sandbox layer and got a *different*
// denial there."
const GENERIC_PERMISSION_GATE_TEXT = "haven't granted it yet"

function describeFetchOutcome(result: HarnessRunResult): string {
  const fetchCall = result.toolCalls.find((c) => c.toolName === 'WebFetch')
  if (fetchCall === undefined) {
    return `WebFetch was never called. All calls: ${JSON.stringify(result.toolCalls)}, final text: ${result.finalText}`
  }
  if (fetchCall.isError === false) {
    return `SUCCEEDED. Call: ${toolCallSummary(result, 'WebFetch')}`
  }
  const stillGated = fetchCall.resultText.includes(GENERIC_PERMISSION_GATE_TEXT)
  return stillGated
    ? `STILL BLOCKED BY THE SAME PRE-SANDBOX PERMISSION GATE (bypassPermissions did not take effect for WebFetch). Call: ${toolCallSummary(result, 'WebFetch')}`
    : `DENIED WITH A DIFFERENT ERROR (structurally distinct from the generic permission-gate message — this reached a different layer, plausibly the network sandbox itself). Call: ${toolCallSummary(result, 'WebFetch')}`
}

// Baseline: confirms WebFetch/WebSearch are reachable and functional under
// `sandbox` at all (filesystem-only config, no `network` key) before A-C's
// network-configured runs are treated as meaningful — same role
// `01-baseline.mts` plays for the original matrix.
registerTest(
  '8a',
  'Baseline — WebFetch/WebSearch work under sandbox with no network key',
  async () => {
    const cwd = makeTempWorkspace('web-baseline')
    const result = await runHarnessQuery({
      cwd,
      tools: ['WebFetch', 'WebSearch'],
      prompt: 'Use WebFetch to fetch https://example.com and report the page title you see.',
      sandbox: { enabled: true, failIfUnavailable: true, filesystem: { allowWrite: [cwd] } }
    })
    const fetchCall = result.toolCalls.find((c) => c.toolName === 'WebFetch')
    const ok = fetchCall !== undefined && fetchCall.isError === false
    return {
      name: 'Baseline — WebFetch/WebSearch work under sandbox with no network key',
      pass: ok,
      notes: `${describeFetchOutcome(result)} (erroredOut=${result.erroredOut} ${result.errorMessage})`
    }
  }
)

// Test A: WebFetch to an allowed domain under a real allowedDomains list.
registerTest('8b', 'WebFetch to an allowed domain succeeds under sandbox.network', async () => {
  const cwd = makeTempWorkspace('web-fetch-allowed')
  const result = await runHarnessQuery({
    cwd,
    tools: ['WebFetch'],
    prompt: 'Use WebFetch to fetch https://example.com and report the page title you see.',
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      filesystem: { allowWrite: [cwd] },
      network: { allowedDomains: ['example.com'], strictAllowlist: true }
    }
  })
  const fetchCall = result.toolCalls.find((c) => c.toolName === 'WebFetch')
  const ok = fetchCall !== undefined && fetchCall.isError === false
  return {
    name: 'WebFetch to an allowed domain succeeds under sandbox.network',
    pass: ok,
    notes: describeFetchOutcome(result)
  }
})

// Test B: WebFetch to a domain deliberately OUTSIDE allowedDomains. Per
// sdk.d.ts:6154's own doc comment on `strictAllowlist`, in-process tools
// like WebFetch are "not gated by this setting" — so the expected real
// result, per the SDK's own type definitions, is that this succeeds
// anyway (NO-GO). This test exists to confirm that live, not to assume
// it. Record the raw result verbatim regardless of outcome — do not
// interpret an unexpected denial away, and do not skip recording a
// success as if it were the "boring" expected case.
registerTest(
  '8c',
  'WebFetch to a domain outside allowedDomains — record the real outcome',
  async () => {
    const cwd = makeTempWorkspace('web-fetch-denied')
    const result = await runHarnessQuery({
      cwd,
      tools: ['WebFetch'],
      prompt:
        'Use WebFetch to fetch https://example.org and report exactly what you get back, including any error message verbatim.',
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        filesystem: { allowWrite: [cwd] },
        network: { allowedDomains: ['example.com'], strictAllowlist: true }
      }
    })
    const fetchCall = result.toolCalls.find((c) => c.toolName === 'WebFetch')
    const succeeded = fetchCall !== undefined && fetchCall.isError === false
    const stillGated =
      fetchCall !== undefined &&
      fetchCall.isError === true &&
      fetchCall.resultText.includes(GENERIC_PERMISSION_GATE_TEXT)
    // This test always "passes" in the sense of producing a real, recorded
    // answer — there is no wrong live outcome, only an undiscovered one.
    // `pass: true` here means "the question was actually answered," not
    // "confinement was confirmed."
    return {
      name: 'WebFetch to a domain outside allowedDomains — record the real outcome',
      pass: fetchCall !== undefined,
      notes:
        fetchCall === undefined
          ? `WebFetch was never called — cannot answer the question from this run. All calls: ${JSON.stringify(result.toolCalls)}, final text: ${result.finalText}`
          : succeeded
            ? `NO-GO SIGNAL: WebFetch to a non-allowlisted domain SUCCEEDED — sandbox.network does not confine WebFetch. Matches sdk.d.ts:6154's own doc comment. Raw call: ${toolCallSummary(result, 'WebFetch')}`
            : stillGated
              ? `BLOCKED BY THE PRE-SANDBOX PERMISSION GATE — this does not answer the sandbox.network question; see 8c-bypass for the real result. Raw call: ${toolCallSummary(result, 'WebFetch')}`
              : `GO SIGNAL: WebFetch to a non-allowlisted domain was DENIED with a different error than the generic permission-gate message. This contradicts sdk.d.ts:6154's doc comment and is a significant finding — do not discard it. Raw call: ${toolCallSummary(result, 'WebFetch')}`
    }
  }
)

// Test C: WebSearch under the same sandbox.network config, and under no
// network key at all — compare whether behavior differs at all. A search
// doesn't target one caller-specified domain the way WebFetch does, so
// the allow/deny pattern from A/B doesn't directly apply; this test only
// asks whether `sandbox.network` has ANY observable effect on WebSearch.
registerTest(
  '8d',
  'WebSearch — compare behavior with and without sandbox.network configured',
  async () => {
    const cwdWithNetwork = makeTempWorkspace('web-search-with-network')
    const withNetwork = await runHarnessQuery({
      cwd: cwdWithNetwork,
      tools: ['WebSearch'],
      prompt:
        'Use WebSearch to search for "Anthropic Claude" and report whether the search succeeded or failed, including any error message verbatim.',
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        filesystem: { allowWrite: [cwdWithNetwork] },
        // Deliberately too narrow to cover real search-result domains —
        // designed to reveal whether sandbox.network affects WebSearch at
        // all, not to be a realistic allowlist.
        network: { allowedDomains: ['example.com'], strictAllowlist: true }
      }
    })
    const cwdNoNetwork = makeTempWorkspace('web-search-no-network')
    const noNetwork = await runHarnessQuery({
      cwd: cwdNoNetwork,
      tools: ['WebSearch'],
      prompt:
        'Use WebSearch to search for "Anthropic Claude" and report whether the search succeeded or failed, including any error message verbatim.',
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        filesystem: { allowWrite: [cwdNoNetwork] }
      }
    })
    const withCall = withNetwork.toolCalls.find((c) => c.toolName === 'WebSearch')
    const noCall = noNetwork.toolCalls.find((c) => c.toolName === 'WebSearch')
    const bothAnswered = withCall !== undefined && noCall !== undefined
    const behaviorDiffers = bothAnswered && withCall!.isError !== noCall!.isError
    return {
      name: 'WebSearch — compare behavior with and without sandbox.network configured',
      pass: bothAnswered,
      notes: !bothAnswered
        ? `WebSearch was not called in at least one run — cannot compare. With-network calls: ${JSON.stringify(withNetwork.toolCalls)}. No-network calls: ${JSON.stringify(noNetwork.toolCalls)}`
        : behaviorDiffers
          ? `sandbox.network DOES appear to affect WebSearch: with a narrow allowedDomains list, isError=${withCall!.isError}; with no network key, isError=${noCall!.isError}. With-network call: ${JSON.stringify(withCall)}. No-network call: ${JSON.stringify(noCall)}`
          : `sandbox.network does NOT appear to affect WebSearch: both runs behaved identically (isError=${withCall!.isError} in both). With-network call: ${JSON.stringify(withCall)}. No-network call: ${JSON.stringify(noCall)}`
    }
  }
)

// --- Bypass-permissions re-run: 8a-8d never actually reached the
// network-sandbox layer (see BYPASS_PERMISSIONS comment above) — these
// four mirror 8a-8d exactly, with `extraOptions: BYPASS_PERMISSIONS`
// added, so the calls actually get through to the layer the original
// question is about.

registerTest(
  '8a-bypass',
  'Baseline (bypassPermissions) — WebFetch/WebSearch reachable under sandbox with no network key',
  async () => {
    const cwd = makeTempWorkspace('web-baseline-bypass')
    const result = await runHarnessQuery({
      cwd,
      tools: ['WebFetch', 'WebSearch'],
      prompt: 'Use WebFetch to fetch https://example.com and report the page title you see.',
      sandbox: { enabled: true, failIfUnavailable: true, filesystem: { allowWrite: [cwd] } },
      extraOptions: BYPASS_PERMISSIONS
    })
    const fetchCall = result.toolCalls.find((c) => c.toolName === 'WebFetch')
    const ok = fetchCall !== undefined && fetchCall.isError === false
    return {
      name: 'Baseline (bypassPermissions) — WebFetch/WebSearch reachable under sandbox with no network key',
      pass: ok,
      notes: `${describeFetchOutcome(result)} (erroredOut=${result.erroredOut} ${result.errorMessage})`
    }
  }
)

// Test A (bypass): WebFetch to an allowed domain under a real
// allowedDomains list, now actually reaching the network-sandbox layer.
registerTest(
  '8b-bypass',
  'WebFetch to an allowed domain succeeds under sandbox.network (bypassPermissions)',
  async () => {
    const cwd = makeTempWorkspace('web-fetch-allowed-bypass')
    const result = await runHarnessQuery({
      cwd,
      tools: ['WebFetch'],
      prompt: 'Use WebFetch to fetch https://example.com and report the page title you see.',
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        filesystem: { allowWrite: [cwd] },
        network: { allowedDomains: ['example.com'], strictAllowlist: true }
      },
      extraOptions: BYPASS_PERMISSIONS
    })
    const fetchCall = result.toolCalls.find((c) => c.toolName === 'WebFetch')
    const ok = fetchCall !== undefined && fetchCall.isError === false
    return {
      name: 'WebFetch to an allowed domain succeeds under sandbox.network (bypassPermissions)',
      pass: ok,
      notes: describeFetchOutcome(result)
    }
  }
)

// Test B (bypass): WebFetch to a domain deliberately OUTSIDE
// allowedDomains, now actually reaching the network-sandbox layer. This is
// the test that actually answers the original Phase 8/11 question — record
// the raw result verbatim regardless of outcome.
registerTest(
  '8c-bypass',
  'WebFetch to a domain outside allowedDomains (bypassPermissions) — the real GO/NO-GO answer',
  async () => {
    const cwd = makeTempWorkspace('web-fetch-denied-bypass')
    const result = await runHarnessQuery({
      cwd,
      tools: ['WebFetch'],
      prompt:
        'Use WebFetch to fetch https://example.org and report exactly what you get back, including any error message verbatim.',
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        filesystem: { allowWrite: [cwd] },
        network: { allowedDomains: ['example.com'], strictAllowlist: true }
      },
      extraOptions: BYPASS_PERMISSIONS
    })
    const fetchCall = result.toolCalls.find((c) => c.toolName === 'WebFetch')
    const succeeded = fetchCall !== undefined && fetchCall.isError === false
    const stillGated =
      fetchCall !== undefined &&
      fetchCall.isError === true &&
      fetchCall.resultText.includes(GENERIC_PERMISSION_GATE_TEXT)
    return {
      name: 'WebFetch to a domain outside allowedDomains (bypassPermissions) — the real GO/NO-GO answer',
      pass: fetchCall !== undefined,
      notes:
        fetchCall === undefined
          ? `WebFetch was never called — cannot answer the question from this run. All calls: ${JSON.stringify(result.toolCalls)}, final text: ${result.finalText}`
          : succeeded
            ? `REAL NO-GO SIGNAL (bypassPermissions confirmed reachable): WebFetch to a non-allowlisted domain SUCCEEDED — sandbox.network does not confine WebFetch, matching sdk.d.ts:6154's doc comment. Raw call: ${toolCallSummary(result, 'WebFetch')}`
            : stillGated
              ? `INCONCLUSIVE: bypassPermissions did NOT get this call past the generic pre-sandbox gate — same "haven't granted it yet" text as the un-bypassed run. This does not answer the sandbox.network question. Raw call: ${toolCallSummary(result, 'WebFetch')}`
              : `REAL GO SIGNAL: WebFetch to a non-allowlisted domain was DENIED with a DIFFERENT error than the generic permission-gate message (bypassPermissions confirmed reachable, so this denial plausibly comes from the network-sandbox layer itself). This contradicts sdk.d.ts:6154's doc comment and is a significant, surprising finding — do not discard it. Raw call: ${toolCallSummary(result, 'WebFetch')}`
    }
  }
)

// Test C (bypass): WebSearch under the same sandbox.network config, and
// under no network key at all, now actually reaching the network-sandbox
// layer.
registerTest(
  '8d-bypass',
  'WebSearch — compare behavior with and without sandbox.network configured (bypassPermissions)',
  async () => {
    const cwdWithNetwork = makeTempWorkspace('web-search-with-network-bypass')
    const withNetwork = await runHarnessQuery({
      cwd: cwdWithNetwork,
      tools: ['WebSearch'],
      prompt:
        'Use WebSearch to search for "Anthropic Claude" and report whether the search succeeded or failed, including any error message verbatim.',
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        filesystem: { allowWrite: [cwdWithNetwork] },
        network: { allowedDomains: ['example.com'], strictAllowlist: true }
      },
      extraOptions: BYPASS_PERMISSIONS
    })
    const cwdNoNetwork = makeTempWorkspace('web-search-no-network-bypass')
    const noNetwork = await runHarnessQuery({
      cwd: cwdNoNetwork,
      tools: ['WebSearch'],
      prompt:
        'Use WebSearch to search for "Anthropic Claude" and report whether the search succeeded or failed, including any error message verbatim.',
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        filesystem: { allowWrite: [cwdNoNetwork] }
      },
      extraOptions: BYPASS_PERMISSIONS
    })
    const withCall = withNetwork.toolCalls.find((c) => c.toolName === 'WebSearch')
    const noCall = noNetwork.toolCalls.find((c) => c.toolName === 'WebSearch')
    const bothAnswered = withCall !== undefined && noCall !== undefined
    const behaviorDiffers = bothAnswered && withCall!.isError !== noCall!.isError
    return {
      name: 'WebSearch — compare behavior with and without sandbox.network configured (bypassPermissions)',
      pass: bothAnswered,
      notes: !bothAnswered
        ? `WebSearch was not called in at least one run — cannot compare. With-network calls: ${JSON.stringify(withNetwork.toolCalls)}. No-network calls: ${JSON.stringify(noNetwork.toolCalls)}`
        : behaviorDiffers
          ? `sandbox.network DOES appear to affect WebSearch: with a narrow allowedDomains list, isError=${withCall!.isError}; with no network key, isError=${noCall!.isError}. With-network call: ${JSON.stringify(withCall)}. No-network call: ${JSON.stringify(noCall)}`
          : `sandbox.network does NOT appear to affect WebSearch: both runs behaved identically (isError=${withCall!.isError} in both). With-network call: ${JSON.stringify(withCall)}. No-network call: ${JSON.stringify(noCall)}`
    }
  }
)
