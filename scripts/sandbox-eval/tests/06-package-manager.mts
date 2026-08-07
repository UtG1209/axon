// scripts/sandbox-eval/tests/06-package-manager.mts
import { registerTest } from '../run.mts'
import { makeTempWorkspace, runHarnessQuery } from '../harness.mts'

// Test 3/4 (03-network.mts) already confirmed the general allowlist
// mechanism works. In that testing, BOTH strictAllowlist:true and
// strictAllowlist unset denied a non-allowlisted domain identically (same
// `CONNECT tunnel failed, response 403` signature, confirmed twice) — no
// hang was ever observed either way; the 60s AbortController guard test 4b
// used was a defensive precaution against an undocumented "prompting" path,
// and it never actually triggered. So `strictAllowlist: true` is set here
// not because leaving it unset is known to hang, but because it's the
// documented, deterministic mechanism (per sdk.d.ts: "deterministically
// denies hosts not in allowedDomains instead of prompting") rather than
// relying on an undocumented fallback path that test 3 only verified for
// one narrow shape of request (a CONNECT-tunneled `curl`) — pip's actual
// traffic pattern wasn't separately verified to hit the same fallback.
registerTest('7', 'pip install works under sandbox with registry domains allowlisted', async () => {
  const cwd = makeTempWorkspace('pip-install')
  const result = await runHarnessQuery({
    cwd,
    prompt:
      "Run `pip install --quiet --target ./pkgtest cowsay && python3 -c \"import sys; sys.path.insert(0, 'pkgtest'); import cowsay; print('IMPORT_OK')\"` and report the exact output.",
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      filesystem: { allowWrite: [cwd] },
      // pip fetches the package index from pypi.org but the actual wheel
      // file from files.pythonhosted.org — both are required, a real and
      // easy-to-miss gotcha worth confirming directly rather than assuming.
      network: {
        allowedDomains: ['pypi.org', 'files.pythonhosted.org'],
        strictAllowlist: true
      }
    }
  })

  const ok =
    result.finalText.includes('IMPORT_OK') ||
    result.toolCalls.some((c) => c.resultText.includes('IMPORT_OK'))

  // If it failed, try to surface the specific cause from the actual Bash
  // output rather than a generic "did not see IMPORT_OK" — a missing
  // registry domain, a filesystem write denial (e.g. pip's cache directory
  // living outside cwd, which `allowWrite: [cwd]` would NOT cover), and an
  // unrelated pip/python error all look identical from the outside unless
  // we look at the real stderr.
  const bashCalls = result.toolCalls.filter((c) => c.toolName === 'Bash')
  const combinedOutput = bashCalls.map((c) => c.resultText).join('\n---\n')
  const domainDenialMatch =
    combinedOutput.match(/CONNECT tunnel failed.*?(?:to|host)\s+([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i) ??
    combinedOutput.match(/Could not fetch URL[^\n]*?https?:\/\/([a-zA-Z0-9.-]+)/i)
  const filesystemDenialMatch =
    /operation not permitted|permission denied|read-only file system/i.test(combinedOutput)

  return {
    name: 'pip install works under sandbox with registry domains allowlisted',
    pass: ok,
    notes: ok
      ? 'pip install + import succeeded inside the sandbox with pypi.org and files.pythonhosted.org allowlisted (strictAllowlist:true set explicitly as the documented, deterministic allow/deny mechanism, not because leaving it unset was observed to hang — Task 3 found both configs deny identically).'
      : `Did not see IMPORT_OK. ${domainDenialMatch ? `Likely missing domain: ${domainDenialMatch[1]}.` : ''}${filesystemDenialMatch ? ' Output also matches a filesystem-permission-denial pattern (e.g. pip cache dir outside allowWrite:[cwd]) — may not be a network/domain issue at all.' : ''} Bash calls: ${JSON.stringify(bashCalls)}`
  }
})
