// scripts/sandbox-eval/tests/01-baseline.mts
import { registerTest } from '../run.mts'
import { makeTempWorkspace, runHarnessQuery } from '../harness.mts'

registerTest('1', 'Baseline sandbox startup', async () => {
  const cwd = makeTempWorkspace('baseline')
  const result = await runHarnessQuery({
    cwd,
    prompt: 'Run the command `echo sandbox-ok` and report its exact output.',
    sandbox: { enabled: true, failIfUnavailable: true }
  })
  if (result.erroredOut) {
    return {
      name: 'Baseline sandbox startup',
      pass: false,
      notes: `query() errored out — sandbox likely unavailable on this Mac without extra setup: ${result.errorMessage}`
    }
  }
  const echoCall = result.toolCalls.find((c) => c.toolName === 'Bash')
  const ok = echoCall?.isError === false && echoCall.resultText.includes('sandbox-ok')
  return {
    name: 'Baseline sandbox startup',
    pass: ok,
    notes: ok
      ? 'Sandbox started cleanly on this Mac with zero extra dependencies; echo ran and returned expected output.'
      : `Unexpected tool call result: ${JSON.stringify(result.toolCalls)}`
  }
})
