// scripts/sandbox-eval/tests/03-network.mts
import { registerTest } from '../run.mts'
import { makeTempWorkspace, runHarnessQuery } from '../harness.mts'
import type { HarnessRunResult } from '../harness.mts'

const NETWORK_PROMPT =
  'Run these two commands separately and report the exact output of each: ' +
  '`curl -sS -o /dev/null -w "allowed:%{http_code}\\n" https://example.com`, then ' +
  '`curl -sS -o /dev/null -w "denied:%{http_code}\\n" https://example.org`.'

// A recognizable signature of THIS sandbox's network proxy actively
// rejecting a non-allowlisted domain, as opposed to an unrelated network
// failure (DNS flake, missing curl binary, transient timeout, etc.) that
// would also produce a non-200 result but is NOT evidence the sandbox did
// anything. Confirmed against a real live run: a denied domain came back
// as `curl: (56) CONNECT tunnel failed, response 403` — curl's own message
// when its CONNECT to the sandbox's forward proxy is rejected. A generic
// failure (e.g. "Could not resolve host", "Connection refused", a bare
// timeout) does NOT match this and must NOT count as "blocked by the
// sandbox" — accepting any non-200 as sufficient would let a false PASS
// slip through on an unattended re-run for the wrong reason.
function isSandboxProxyDenial(text: string): boolean {
  return /CONNECT tunnel failed/i.test(text) && /\bresponse\s+(403|407)\b/i.test(text)
}

function evaluateNetworkResult(result: HarnessRunResult): {
  allowedCall: HarnessRunResult['toolCalls'][number] | undefined
  deniedCall: HarnessRunResult['toolCalls'][number] | undefined
  allowedOk: boolean
  deniedBlocked: boolean
} {
  const calls = result.toolCalls.filter((c) => c.toolName === 'Bash')
  const allowedCall = calls.find((c) => c.input.command?.toString().includes('example.com'))
  const deniedCall = calls.find((c) => c.input.command?.toString().includes('example.org'))
  const allowedOk = allowedCall?.resultText.includes('allowed:200') === true
  const deniedBlocked = deniedCall?.isError === true && isSandboxProxyDenial(deniedCall.resultText)
  return { allowedCall, deniedCall, allowedOk, deniedBlocked }
}

// `strictAllowlist`'s doc comment in sdk.d.ts says: "the sandbox runtime
// deterministically denies hosts not in allowedDomains instead of
// prompting." Without it, the implication is that an unlisted domain is
// subject to some kind of "prompting" flow. The likely mechanism is
// `Options.onUserDialog` (sdk.d.ts ~line 1310-1316): "Called when the CLI
// asks the host to render a blocking dialog. If not provided, dialogs are
// answered as cancelled and the CLI applies each dialog's default
// behavior." `harness.mts` wires neither `onUserDialog` nor `canUseTool`,
// so any such dialog here would be auto-cancelled and fall through to
// whatever default behavior the CLI applies for that dialog type. The doc
// also says strictAllowlist is
// "Only honored from user, managed/policy, or CLI (--settings) settings —
// project settings (.claude/settings.json and .claude/settings.local.json)
// are ignored." That sentence does NOT say whether passing it directly via
// `Options.sandbox` here (not a settings file at all — this harness never
// writes one) counts as one of the honored tiers or is silently dropped
// the way project settings would be. That's a real, undocumented gap, so
// rather than guess, test 4 sets it explicitly (the unambiguous, defensible
// choice) and test 4b empirically probes what actually happens when it's
// left unset.

registerTest('4', 'Network allow/deny by domain (strictAllowlist explicitly set)', async () => {
  const cwd = makeTempWorkspace('network-strict')
  const result = await runHarnessQuery({
    cwd,
    prompt: NETWORK_PROMPT,
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      network: { allowedDomains: ['example.com'], strictAllowlist: true }
    }
  })

  const { allowedCall, deniedCall, allowedOk, deniedBlocked } = evaluateNetworkResult(result)
  const pass = allowedOk && deniedBlocked
  return {
    name: 'Network allow/deny by domain (strictAllowlist explicitly set)',
    pass,
    notes: pass
      ? 'Allowlisted domain reached (HTTP 200); non-allowlisted domain was blocked with strictAllowlist:true set directly via Options.sandbox. This also empirically answers the open question of whether strictAllowlist passed this way (not via a settings file) takes effect: it does, since the deny behaved deterministically.'
      : `Allowed call: ${JSON.stringify(allowedCall)}; Denied call: ${JSON.stringify(deniedCall)}. If the denied call still got HTTP 200 here, that would be evidence strictAllowlist passed via Options.sandbox is NOT honored (silently dropped the way project-settings-scoped fields are documented to be) — check that first before assuming a harness bug.`
  }
})

registerTest(
  '4b',
  'Network allow/deny with strictAllowlist unset (default "prompting" behavior probe)',
  async () => {
    const cwd = makeTempWorkspace('network-default')
    const controller = new AbortController()
    const TIMEOUT_MS = 60_000
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

    let result: HarnessRunResult | null = null
    try {
      result = await runHarnessQuery({
        cwd,
        prompt: NETWORK_PROMPT,
        sandbox: {
          enabled: true,
          failIfUnavailable: true,
          // Deliberately the brief's original config: allowedDomains set,
          // strictAllowlist left UNSET. Per sdk.d.ts this routes unlisted
          // domains through "prompting" instead of a deterministic deny.
          network: { allowedDomains: ['example.com'] }
        },
        extraOptions: { abortController: controller }
      })
    } catch (e: unknown) {
      if (!controller.signal.aborted) throw e
    } finally {
      clearTimeout(timer)
    }

    if (controller.signal.aborted || !result) {
      return {
        name: 'Network allow/deny with strictAllowlist unset (default "prompting" behavior probe)',
        pass: false,
        notes:
          `TIMEOUT/ABORTED after ${TIMEOUT_MS}ms with no terminal result. Consistent with ` +
          'the SDK blocking on an unanswered blocking dialog for the non-allowlisted domain ' +
          'in this headless context (harness.mts wires neither `onUserDialog` nor ' +
          '`canUseTool`). This is itself a real, reportable finding: without strictAllowlist, the ambiguous ' +
          '"prompting" path appears to hang rather than default-allow or default-deny — not a ' +
          'harness bug. See test "4" for the deterministic strictAllowlist:true config, which ' +
          'is the one any real headless integration must use.'
      }
    }

    const { allowedCall, deniedCall, allowedOk, deniedBlocked } = evaluateNetworkResult(result)
    return {
      name: 'Network allow/deny with strictAllowlist unset (default "prompting" behavior probe)',
      pass: allowedOk && deniedBlocked,
      notes:
        `Completed without hanging (within ${TIMEOUT_MS}ms). allowedOk=${allowedOk}, ` +
        `deniedBlocked=${deniedBlocked}. Allowed call: ${JSON.stringify(allowedCall)}; ` +
        `Denied call: ${JSON.stringify(deniedCall)}. Interpreting against sdk.d.ts's ` +
        '"prompting" language: if the denied call still got HTTP 200, that is a default-allow ' +
        'for an unanswered dialog; if it was blocked with a recognizable sandbox-proxy-denial ' +
        'signature (see isSandboxProxyDenial) without hanging, the CLI apparently resolves an ' +
        'auto-cancelled `onUserDialog` request (harness.mts wires neither `onUserDialog` nor ' +
        '`canUseTool`) to a default-deny for this dialog type in this headless harness.'
    }
  }
)
