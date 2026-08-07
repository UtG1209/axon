// scripts/sandbox-eval/run.mts
import { readdirSync } from 'node:fs'
import type { TestOutcome } from './harness.mts'

type TestFn = () => Promise<TestOutcome>
const registry: { id: string; name: string; fn: TestFn }[] = []

export function registerTest(id: string, name: string, fn: TestFn): void {
  registry.push({ id, name, fn })
}

async function main(): Promise<void> {
  // Discover whatever test files actually exist in ./tests/ at run time —
  // rather than a fixed list of import statements — so the harness stays
  // runnable at every intermediate stage of the plan (not just once all
  // task files exist simultaneously), and later tasks never need to touch
  // this file to add their own import line. Importing each module runs its
  // top-level `registerTest(...)` call.
  const testsDir = new URL('./tests/', import.meta.url)
  const testFiles = readdirSync(testsDir)
    .filter((f) => f.endsWith('.mts'))
    .sort()
  for (const file of testFiles) {
    await import(new URL(file, testsDir).href)
  }

  const onlyArg = process.argv.find((a) => a.startsWith('--only='))
  const only = onlyArg ? onlyArg.slice('--only='.length).split(',') : null
  const toRun = only ? registry.filter((t) => only.includes(t.id)) : registry

  const results: { id: string; outcome: TestOutcome | { name: string; pass: false; notes: string } }[] = []
  for (const test of toRun) {
    process.stdout.write(`Running ${test.id} — ${test.name}...\n`)
    try {
      const outcome = await test.fn()
      results.push({ id: test.id, outcome })
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      results.push({ id: test.id, outcome: { name: test.name, pass: false, notes: `threw: ${msg}` } })
    }
  }

  process.stdout.write('\n--- Sandbox Evaluation Report ---\n')
  for (const { id, outcome } of results) {
    process.stdout.write(`[${outcome.pass ? 'PASS' : 'FAIL'}] ${id} — ${outcome.name}\n    ${outcome.notes}\n`)
  }
}

main().catch((e: unknown) => {
  process.stderr.write(`Harness crashed: ${e instanceof Error ? e.stack : String(e)}\n`)
  process.exitCode = 1
})
