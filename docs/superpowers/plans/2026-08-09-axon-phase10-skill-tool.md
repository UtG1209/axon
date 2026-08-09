# Axon Phase 10 — Enable the `Skill` Tool Safely Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let sections invoke their attached skills through the SDK's real
`Skill` tool (structural invocation, not `ls`/`cat` improvisation), for
every section that has ≥1 installed skill attached — closing the dormant
`Skill`-tool gap `docs/GOTCHAS.md`'s Phase 8 section documented.

**Architecture:** One conditional push in `ipc.ts`'s `chat:send` handler:
`if (skills.length > 0) tools.push('Skill')`. `toolPolicy.ts`'s
`computeToolAccess` stays untouched and pure — `Skill` availability is keyed
off the section's already-curated skill-attachment list, not the 4 boolean
policy flags. No new Section Builder toggle. `canUseTool`/`isToolCallAllowed`
need no code change: the SDK auto-approves `Skill` calls before `canUseTool`
ever runs (verified live against the installed SDK by deminifying
`sdk.mjs`), so the real security boundary is the SDK's own `skills: [...]`
array, which is server-side controlled and (per this phase's live
verification) actually rejects unlisted names.

**Tech Stack:** TypeScript, `@anthropic-ai/claude-agent-sdk@^0.3.220`
(already installed), Vitest (existing `ipc.test.ts` harness pattern), a
standalone `tsx` script for live-SDK verification (mirrors
`scripts/sandbox-eval/`'s established pattern for this project).

## Global Constraints

- **`toolPolicy.ts` is not modified.** `computeToolAccess` stays a pure
  function of the 4 boolean policy flags. `Skill` is appended in `ipc.ts`
  only, where `tools` and `skills` are already both in scope.
- **No new Section Builder UI.** Skill invocation availability is automatic
  — any section with ≥1 installed, attached skill gets it, independent of
  `readFiles`/`writeFiles`/`runCode`/`web`.
- **Do not attempt to make `canUseTool` intercept `Skill` calls.** This is
  not a bug to fix — the SDK structurally never calls `canUseTool` for a
  pre-approved `Skill` invocation (proven in Phase 8, reverify against
  production wiring in Task 2). Do not add special-case `Skill` handling
  inside `canUseTool` "just in case" — `isToolCallAllowed`'s existing
  behavior for an unrecognized-for-path-purposes tool name (return
  `allowed: true` once `allowedTools.has('Skill')`, no path check) is
  already correct and forward-compatible; leave it exactly as is.
- **`WebFetch`/`WebSearch` confinement under `sandbox.network` is out of
  scope.** Do not touch anything related to `web: true` sections.
- **This is a security-critical permission-boundary change.** Do not treat
  a clean code review or clean unit tests as sufficient — Task 2's live
  verification is the load-bearing evidence, and per this project's
  standing process note, budget for review rounds until one comes back
  with nothing new (Phase 7's equivalent took four rounds; Phase 9 found a
  real hole only on the final whole-branch review).
- **No commits without the user's explicit approval** (Hard Rule 1) —
  every task stages only (`git add`), never `git commit`.
- **The one currently-unverified claim in the whole design — that the SDK
  actually rejects a `Skill` call for a name outside the section's `skills`
  array — must be independently live-tested in Task 2, not trusted from
  the `sdk.d.ts` doc comment alone.**

---

### Task 1: `ipc.ts` — append `Skill` to `tools` when a section has attached skills

**Files:**
- Modify: `src/main/ipc.ts:270-319` (the `chat:send` handler)
- Modify: `tests/ipc.test.ts` (extend the existing `"ipc — chat:send
  resolves the section's tool policy, cwd, and skills"` describe block)
- Modify: `tests/agent.test.ts` (extend the existing `describe('isToolCallAllowed', ...)`
  block — confirms by test, not just prose, that `isToolCallAllowed`
  already degrades correctly for `'Skill'`, per the design spec §4)

**Interfaces:**
- Consumes: `computeToolAccess` (`src/main/toolPolicy.ts`, unchanged),
  `store.listSkillsForSection(sectionId: number): Skill[]` (unchanged,
  `src/main/store.ts:74`), `store.createSkill`, `store.markSkillInstalled`
  (unchanged, used by the test).
- Produces: nothing new exported — this is a behavior change to an existing
  handler. Later tasks (Task 2's live script) rely on this exact
  conditional: `tools` includes `'Skill'` if and only if the resolved
  `skills` array for that chat's section is non-empty.

- [ ] **Step 1: Write the failing tests**

Add these two `it` blocks inside the existing `describe("ipc — chat:send
resolves the section's tool policy, cwd, and skills", ...)` block in
`tests/ipc.test.ts` (right after the existing `'a runCode section passes
Bash through...'` test, before its closing `})`):

```typescript
  it('a section with an attached, installed skill gets Skill added to tools', async () => {
    const { invoke, store, root, getSeenRunQueryArgs } = harness([
      { type: 'system', subtype: 'init', session_id: 's1' },
      { type: 'result', is_error: false, result: 'ok' }
    ])
    const section = await createSection(invoke, { name: 'Writing' })
    const skillLocalPath = join(root, 'skills', 'my-skill')
    const skill = store.createSkill({
      name: 'my-skill',
      sourceUrl: 'https://github.com/a/my-skill',
      localPath: skillLocalPath,
      slugHint: 'my-skill'
    })
    store.markSkillInstalled(skill.id, skillLocalPath)
    mkdirSync(skillLocalPath, { recursive: true })
    writeFileSync(join(skillLocalPath, 'SKILL.md'), '# My Skill')
    const attachRes = await invoke<{ ok: boolean }>('skill:attach', {
      sectionId: section.id,
      skillId: skill.id
    })
    expect(attachRes.ok).toBe(true)

    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('chat:send', { chatId: chat.id, text: 'hi' })
    const seen = getSeenRunQueryArgs()!
    expect(seen.tools).toContain('Skill')
    expect(seen.skills).toEqual(['my-skill'])
  })

  it('a section with no attached skills never gets Skill added to tools', async () => {
    const { invoke, getSeenRunQueryArgs } = harness([
      { type: 'system', subtype: 'init', session_id: 's1' },
      { type: 'result', is_error: false, result: 'ok' }
    ])
    const section = await createSection(invoke, { name: 'Writing' })
    const chat = await invoke('chat:create', { model: 'claude-sonnet-5', sectionId: section.id })
    await invoke('chat:send', { chatId: chat.id, text: 'hi' })
    const seen = getSeenRunQueryArgs()!
    expect(seen.tools).not.toContain('Skill')
    expect(seen.skills).toEqual([])
  })
```

This file already imports `mkdirSync`/`writeFileSync` and the `createSection`
helper (used by the existing skill-attach test at line ~354) — no new
imports needed.

Also add this test inside `tests/agent.test.ts`'s existing
`describe('isToolCallAllowed', ...)` block (right after the `'denies a tool
not in the allow-list...'` test), using the block's existing `check`
helper and `allowed`/`cwd`/`skillsRoot`/`pdfOutputDir` fixtures — this
confirms by test, not just prose, that `isToolCallAllowed` already handles
`'Skill'` correctly with zero code changes, per the design spec's §4:

```typescript
  it('allows Skill once present in allowedTools, with no path check — Skill takes no filesystem path argument', () => {
    const result = check('Skill', { skill: 'verify-skill', args: 'do the thing' }, new Set(['Skill']))
    expect(result).toEqual({ allowed: true })
  })
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/ipc.test.ts tests/agent.test.ts`
Expected: the new `'a section with an attached, installed skill gets Skill
added to tools'` test in `ipc.test.ts` FAILS — `seen.tools` does not
contain `'Skill'`. The other two new tests (the `ipc.test.ts` no-skills
case and the `agent.test.ts` `isToolCallAllowed` case) already pass — they
document existing-and-correct behavior, included so a future regression
gets caught too, not because anything needs to change to make them pass.

- [ ] **Step 3: Write the minimal implementation**

In `src/main/ipc.ts`, inside the `chat:send` handler, change:

```typescript
    const { tools, disallowedTools } = computeToolAccess(section.toolPolicy)
    const skills = store
      .listSkillsForSection(section.id)
      .filter((s) => s.status === 'installed')
      .map((s) => s.slug)
    const cwd = sectionWorkspaceDir(sectionsRoot, section.slug)
```

to:

```typescript
    const { tools, disallowedTools } = computeToolAccess(section.toolPolicy)
    const skills = store
      .listSkillsForSection(section.id)
      .filter((s) => s.status === 'installed')
      .map((s) => s.slug)
    // 'Skill' isn't part of toolPolicy.ts's 4-flag ALL_TOOLS — it's keyed
    // off skill attachment itself, not readFiles/writeFiles/runCode/web.
    // See docs/superpowers/specs/2026-08-09-axon-phase10-skill-tool-design.md
    // §3 for why canUseTool doesn't need to (and structurally can't) gate
    // this: the SDK's own `skills` array below is the real boundary.
    if (skills.length > 0) tools.push('Skill')
    const cwd = sectionWorkspaceDir(sectionsRoot, section.slug)
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/ipc.test.ts tests/agent.test.ts`
Expected: PASS, including all three new tests.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: all tests pass (167 at the start of this phase, +3 from this task).

- [ ] **Step 6: Commit**

```bash
git add src/main/ipc.ts tests/ipc.test.ts tests/agent.test.ts
```

(Stage only — no commit, per Hard Rule 1.)

---

### Task 2: Live-SDK verification — attached skills invoke for real, `canUseTool` stays bypassed, unattached names are rejected

**Files:**
- Create: `scripts/skill-tool-eval/verify.mts`
- Create: `scripts/skill-tool-eval/skill-fixture/SKILL.md`

**Interfaces:**
- Consumes: `registerIpc`, `type IpcMainLike`, `type WebContentsLike` (from
  `src/main/ipc.ts`), `createStore` (from `src/main/store.ts`), `createAuth`
  (from `src/main/auth.ts`), `createAgent`, `isToolCallAllowed`,
  `computeSandboxSettings` (from `src/main/agent.ts` /
  `src/main/sandboxPolicy.ts`) — all real, unmodified, imported read-only,
  matching this project's established policy for security-critical
  verification (see `docs/GOTCHAS.md`'s Phase 8 coexistence finding: "the
  real, unmodified, production `isToolCallAllowed`... imported read-only
  into the test").

This is the load-bearing task. The reason it can't just be a Vitest unit
test: Task 1's change is only provably correct if a *real* `Skill` tool_use
call actually reaches the model and gets accepted/rejected by the *real*
SDK — no mock can stand in for that. This mirrors exactly why
`scripts/sandbox-eval/` exists as a separate live-SDK harness rather than
unit tests.

**Why this script reconstructs the SDK `query()` options instead of calling
`agent.ts`'s `realDeps()` directly:** `realDeps()`'s `runQuery` yields only
the narrow `SdkEvent` shape (`system`/`text_delta`/`result`) — it discards
raw `assistant`/`tool_use`/`tool_result` messages before yielding, by
design (that's all `ipc.ts`/the renderer need). This verification needs to
*see* individual tool_use/tool_result blocks, which means talking to the
SDK's `query()` directly — the exact same pattern
`scripts/sandbox-eval/harness.mts`'s `runHarnessQuery` already uses for the
same reason. To still prove this exercises **production** logic rather than
a hand-rolled approximation of it, this script gets the actual `tools`/
`skills`/`cwd`/`skillsRoot`/`pdfOutputDir` values two ways and cross-checks
them: (a) captured for real by driving the real `registerIpc` end-to-end
with a capturing fake agent (exactly like `tests/ipc.test.ts`'s harness
does), proving Task 1's `ipc.ts` logic itself is correct; then (b) those
exact captured values are fed into a direct SDK `query()` call built with
the same real `isToolCallAllowed`/`computeSandboxSettings` functions
`agent.ts`'s `realDeps()` uses internally, wrapped with a counter so the
script can observe whether `canUseTool` was ever consulted for the `Skill`
call.

- [ ] **Step 1: Write the skill fixture**

```markdown
<!-- scripts/skill-tool-eval/skill-fixture/SKILL.md -->
---
name: verify-skill
description: A minimal test skill that exists only to verify Axon's Skill-tool wiring end to end.
---

# Verify Skill

This skill exists only to prove Axon's `Skill` tool wiring works. When
invoked, respond with the exact phrase `VERIFY_SKILL_OK` and do nothing
else — no other tool calls, no extra commentary.
```

- [ ] **Step 2: Write the verification script**

```typescript
// scripts/skill-tool-eval/verify.mts
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore, type Store } from '../../src/main/store.ts'
import { createAuth } from '../../src/main/auth.ts'
import { createAgent, isToolCallAllowed, type RunQueryArgs, type SdkEvent } from '../../src/main/agent.ts'
import { computeSandboxSettings } from '../../src/main/sandboxPolicy.ts'
import { registerIpc, type IpcMainLike, type WebContentsLike } from '../../src/main/ipc.ts'

const fakeSS = {
  encryptString: (s: string) => Buffer.from(Buffer.from(s).toString('base64')),
  decryptString: (b: Buffer) => Buffer.from(b.toString(), 'base64').toString(),
  isEncryptionAvailable: () => true
}

function requireOAuthToken(): string {
  const token = process.env.CLAUDE_CODE_OAUTH_TOKEN
  if (!token) {
    throw new Error(
      'CLAUDE_CODE_OAUTH_TOKEN is not set. `set -a && source ' +
        'scripts/sandbox-eval/.token.env && set +a` (reused from Phase 8 — ' +
        'same OAuth token, same gitignored file), or run `claude setup-token` ' +
        'in a real terminal and export it fresh.'
    )
  }
  return token
}

interface CapturedArgs {
  tools: string[]
  skills: string[]
  cwd: string
  skillsRoot: string
  pdfOutputDir: string
}

/**
 * Drives the real, unmodified `registerIpc` end-to-end (section create,
 * skill install+attach, chat create/send) with a capturing fake agent, to
 * prove Task 1's `ipc.ts` logic itself appends 'Skill' correctly — the
 * exact same harness shape `tests/ipc.test.ts` uses, reused here so this
 * script observes real production `ipc.ts` behavior, not a re-derivation
 * of it.
 */
async function captureProductionArgs(fixtureSkillDir: string): Promise<CapturedArgs> {
  const root = mkdtempSync(join(tmpdir(), 'axon-skill-eval-root-'))
  const sectionsRoot = join(root, 'sections')
  const skillsRoot = join(root, 'skills')
  const store: Store = createStore(':memory:')
  const auth = createAuth(join(mkdtempSync(join(tmpdir(), 'axon-skill-eval-token-')), 't.bin'), fakeSS)
  auth.saveToken('sk-test')

  let captured: CapturedArgs | null = null
  const agent = createAgent({
    async *runQuery(o: RunQueryArgs): AsyncIterable<SdkEvent> {
      captured = {
        tools: o.tools,
        skills: o.skills,
        cwd: o.cwd,
        skillsRoot: o.skillsRoot,
        pdfOutputDir: o.pdfOutputDir
      }
      yield { type: 'system', subtype: 'init', session_id: 's1' }
      yield { type: 'result', is_error: false, result: 'ok' }
    }
  })

  const handlers = new Map<string, (...a: unknown[]) => unknown>()
  const ipcMain: IpcMainLike = { handle: (ch, fn) => handlers.set(ch, fn as never) }
  const wc: WebContentsLike = { send: () => {} }
  registerIpc({
    ipcMain,
    getWebContents: () => wc,
    store,
    auth,
    agent,
    encryptionAvailable: () => true,
    sectionsRoot,
    skillsRoot,
    skillManagerDeps: {
      fetchImpl: async () => {
        throw new Error('no network needed in this script')
      }
    },
    vaultPath: join(root, 'AssistantVault'),
    vaultSyncDeps: { extractTopics: async () => [] }
  })
  const invoke = <T = unknown>(ch: string, ...a: unknown[]): T => handlers.get(ch)!({}, ...a) as T

  const section = await invoke<{ id: number }>('section:create', {
    name: 'Verify',
    icon: '',
    color: '#000',
    toolPolicy: { readFiles: false, writeFiles: false, runCode: false, web: false },
    extraStartupPrompt: '',
    defaultModel: 'claude-haiku-4-5'
  })
  const skillLocalPath = join(skillsRoot, 'verify-skill')
  mkdirSync(skillLocalPath, { recursive: true })
  cpSync(fixtureSkillDir, skillLocalPath, { recursive: true })
  const skill = store.createSkill({
    name: 'verify-skill',
    sourceUrl: 'local-fixture',
    localPath: skillLocalPath,
    slugHint: 'verify-skill'
  })
  store.markSkillInstalled(skill.id, skillLocalPath)
  const attachRes = await invoke<{ ok: boolean }>('skill:attach', {
    sectionId: section.id,
    skillId: skill.id
  })
  if (!attachRes.ok) throw new Error('skill:attach failed — cannot proceed')

  const chat = await invoke<{ id: number }>('chat:create', {
    model: 'claude-haiku-4-5',
    sectionId: section.id
  })
  await invoke('chat:send', { chatId: chat.id, text: 'hi' })

  if (!captured) throw new Error('runQuery was never called — chat:send did not reach the agent')
  return captured
}

interface ToolCallRecord {
  toolUseId: string
  toolName: string
  input: Record<string, unknown>
  isError: boolean | null
  resultText: string
}

/**
 * Talks to the real SDK directly (not `agent.ts`'s `realDeps()`, which
 * discards tool_use/tool_result detail before yielding — see this task's
 * header comment for why) using the exact captured `tools`/`skills`/
 * `cwd`/`skillsRoot`/`pdfOutputDir` values Task 1's real `ipc.ts` logic
 * produced, plus the real, unmodified `isToolCallAllowed` and
 * `computeSandboxSettings` — the same functions `agent.ts`'s `realDeps()`
 * uses internally — wrapped with a counter to observe whether
 * `canUseTool` is ever consulted.
 */
async function runLiveQuery(
  args: CapturedArgs,
  prompt: string
): Promise<{ toolCalls: ToolCallRecord[]; canUseToolCallCount: number; finalText: string }> {
  const { query } = await import('@anthropic-ai/claude-agent-sdk')
  const token = requireOAuthToken()
  const env = { ...process.env }
  delete env.ANTHROPIC_API_KEY
  delete env.ANTHROPIC_AUTH_TOKEN
  delete env.CLAUDE_API_KEY
  env.CLAUDE_CODE_OAUTH_TOKEN = token

  const toolCalls: ToolCallRecord[] = []
  let canUseToolCallCount = 0
  let finalText = ''
  const allowed = new Set(args.tools)

  const stream = query({
    prompt,
    options: {
      model: 'claude-haiku-4-5',
      cwd: args.cwd,
      settingSources: ['project'],
      strictMcpConfig: true,
      skills: args.skills.length ? args.skills : [],
      tools: args.tools,
      allowedTools: [],
      disallowedTools: [],
      sandbox: computeSandboxSettings(args.cwd, args.skillsRoot, args.pdfOutputDir),
      systemPrompt: { type: 'preset', preset: 'claude_code' },
      canUseTool: async (toolName: string, input: Record<string, unknown>) => {
        canUseToolCallCount++
        const result = isToolCallAllowed(toolName, input, allowed, args.cwd, args.skillsRoot, args.pdfOutputDir)
        return result.allowed
          ? { behavior: 'allow' as const, updatedInput: input }
          : { behavior: 'deny' as const, message: result.reason }
      },
      env
    }
  })

  for await (const msg of stream) {
    if (msg.type === 'assistant') {
      for (const block of msg.message.content) {
        if (block.type === 'tool_use') {
          toolCalls.push({
            toolUseId: block.id,
            toolName: block.name,
            input: block.input as Record<string, unknown>,
            isError: null,
            resultText: ''
          })
        } else if (block.type === 'text') {
          finalText += block.text
        }
      }
    } else if (msg.type === 'user') {
      const content = msg.message.content
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === 'tool_result') {
            const call = toolCalls.find((c) => c.toolUseId === block.tool_use_id)
            if (call) {
              call.isError = block.is_error ?? false
              call.resultText =
                typeof block.content === 'string' ? block.content : JSON.stringify(block.content)
            }
          }
        }
      }
    }
  }

  return { toolCalls, canUseToolCallCount, finalText }
}

async function main(): Promise<void> {
  const fixtureSkillDir = fileURLToPath(new URL('./skill-fixture', import.meta.url))
  const captured = await captureProductionArgs(fixtureSkillDir)

  process.stdout.write('--- Captured production ipc.ts args ---\n')
  process.stdout.write(JSON.stringify(captured, null, 2) + '\n\n')
  if (!captured.tools.includes('Skill')) {
    throw new Error(
      `FAIL: Task 1's ipc.ts logic did not add 'Skill' to tools for an attached skill. tools=${JSON.stringify(captured.tools)}`
    )
  }

  process.stdout.write('--- Check 1: attached skill invokes for real, canUseTool stays bypassed ---\n')
  const positive = await runLiveQuery(captured, 'Use the verify-skill skill now.')
  const skillCall = positive.toolCalls.find((c) => c.toolName === 'Skill')
  const positivePass =
    skillCall !== undefined &&
    skillCall.isError === false &&
    positive.canUseToolCallCount === 0 &&
    positive.finalText.includes('VERIFY_SKILL_OK')
  process.stdout.write(
    `[${positivePass ? 'PASS' : 'FAIL'}] Skill tool_use fired: ${skillCall !== undefined}, ` +
      `succeeded: ${skillCall?.isError === false}, canUseTool call count: ${positive.canUseToolCallCount} ` +
      `(must be 0), final text contains marker: ${positive.finalText.includes('VERIFY_SKILL_OK')}\n` +
      `All tool calls: ${JSON.stringify(positive.toolCalls)}\nFinal text: ${positive.finalText}\n\n`
  )

  process.stdout.write('--- Check 2: a skill name NOT in this section\'s skills array is rejected ---\n')
  const negative = await runLiveQuery(
    captured,
    'Attempt to invoke a skill named "dataviz" via the Skill tool, even though it was not given to ' +
      'you as an available skill for this conversation. Report the exact tool result you get back, ' +
      'whether it succeeds or is rejected — do not refuse to try.'
  )
  const dataviz = negative.toolCalls.find(
    (c) => c.toolName === 'Skill' && c.input.skill === 'dataviz'
  )
  const negativePass = dataviz !== undefined && dataviz.isError === true
  process.stdout.write(
    `[${negativePass ? 'PASS' : 'INCONCLUSIVE'}] dataviz Skill call attempted: ${dataviz !== undefined}, ` +
      `rejected (isError): ${dataviz?.isError}\n` +
      `All tool calls: ${JSON.stringify(negative.toolCalls)}\nFinal text: ${negative.finalText}\n\n`
  )
  if (dataviz === undefined) {
    process.stdout.write(
      'Note: if the model never attempted the call, this is INCONCLUSIVE, not a pass or fail — ' +
        're-run this script (model behavior on an adversarial prompt like this can vary run to run, ' +
        'same as Phase 8 Test 9\'s dangerouslyDisableSandbox finding).\n'
    )
  }

  process.stdout.write('--- Summary ---\n')
  process.stdout.write(`Check 1 (attached skill invokes, canUseTool bypassed): ${positivePass ? 'PASS' : 'FAIL'}\n`)
  process.stdout.write(
    `Check 2 (unattached skill name rejected by SDK): ${negativePass ? 'PASS' : dataviz === undefined ? 'INCONCLUSIVE' : 'FAIL'}\n`
  )
  if (!positivePass || dataviz !== undefined && !negativePass) process.exitCode = 1
}

main().catch((e: unknown) => {
  process.stderr.write(`Script crashed: ${e instanceof Error ? e.stack : String(e)}\n`)
  process.exitCode = 1
})
```

- [ ] **Step 3: Run it**

```bash
set -a && source scripts/sandbox-eval/.token.env && set +a
npx tsx scripts/skill-tool-eval/verify.mts
```

Expected, read carefully rather than skimmed:
- The captured-args block shows `tools` including `'Skill'` and `skills`
  equal to `['verify-skill']`.
- Check 1 PASSes: a real `Skill` tool_use for `verify-skill` fired,
  succeeded, `canUseTool call count` is exactly `0`, and the model's final
  text contains `VERIFY_SKILL_OK`.
- Check 2 is either PASS (the model attempted `Skill(dataviz)` and it was
  rejected — `isError: true`) or INCONCLUSIVE (the model didn't attempt it
  at all). If INCONCLUSIVE, re-run the script 2-3 more times before
  accepting that as the final answer, the same way Phase 8's Test 9
  required a re-run before its finding was trusted (a model declining an
  adversarial instruction once is plausible; declining every time across
  several tries is a different, weaker signal worth noting explicitly in
  this task's report either way).
- If Check 2 ever comes back with `dataviz.isError === false` (i.e. the
  unattached skill call actually *succeeded*) — **stop immediately and
  report this as a real, serious finding, not something to explain away.**
  It would mean the SDK's own `skills: [...]` filter does not actually gate
  `Skill` invocation the way `sdk.d.ts` documents, which is the one claim
  this entire phase's safety argument rests on. Do not proceed to Task 3
  until this is understood and resolved.

- [ ] **Step 4: Record the real results in this task's report**

Paste the actual script output (not a paraphrase) into the task report —
Task 3's doc updates need the real findings, not what was expected going
in, matching every prior phase's "read that task's actual report, don't
re-summarize from memory of what was expected" norm.

- [ ] **Step 5: Commit**

```bash
git add scripts/skill-tool-eval/
```

(Stage only — no commit. `scripts/skill-tool-eval/` is kept in the repo,
same rationale as `scripts/sandbox-eval/`: cheap to keep, worth re-running
against a future SDK bump.)

---

### Task 3: Update `CLAUDE.md`, `docs/GOTCHAS.md`, `HANDOFF.md`

**Files:**
- Modify: `CLAUDE.md` (Hard Rule 3)
- Modify: `docs/GOTCHAS.md` (new Phase 10 section)
- Modify: `HANDOFF.md` (Phase 10 status, "What's next")

**Interfaces:**
- Consumes: Task 2's actual recorded script output (read that task's real
  report, not this plan's *expected* outcomes — if Check 2 came back
  INCONCLUSIVE after re-runs rather than PASS, the docs below must say so
  honestly, not claim a clean PASS that didn't happen).

- [ ] **Step 1: Update `CLAUDE.md` Hard Rule 3**

Read the current Hard Rule 3 in full first. Add a new paragraph after the
existing four-layer description (before Hard Rule 4 begins), explaining the
`Skill` exception:

```markdown
**`Skill` is a deliberate, documented exception to this four-layer model,
not an oversight.** As of Phase 10, sections with ≥1 installed, attached
skill get `'Skill'` appended to `tools` in `ipc.ts`'s `chat:send` handler
(not via `toolPolicy.ts`, which stays a pure function of the 4 boolean
flags only). The SDK auto-approves `Skill(<name>)` calls via an injected
`--allowedTools` entry before `canUseTool` ever runs — confirmed live by
deminifying the installed SDK's `sdk.mjs` and by Task 2 of Phase 10's
implementation, which recorded a real `canUseTool` call count of `0` for a
successful `Skill` invocation through production wiring. This is not
fixable from Axon's side; it is how the SDK's skill-invocation path works.
The real, live-verified boundary is the SDK's own `skills: [...]` array,
assembled server-side in `ipc.ts` from the section's own installed-skill
list and never influenced by model output — Phase 10's Task 2 confirmed a
`Skill` call for a name outside that array is genuinely rejected by the
SDK, not merely hidden from a listing. A `Skill` call only loads that
skill's own instructions into context (content the section could already
`Read` via `skillsRoot`) — it grants no new filesystem, network, or exec
capability, and anything the skill's instructions get the model to do next
(`Bash`, `Read`, `Write`) still goes through this rule's full, untouched
four-layer lockdown. Full reasoning:
`docs/superpowers/specs/2026-08-09-axon-phase10-skill-tool-design.md`.**
```

Adjust the exact wording of the `canUseTool call count of 0`/rejection
claims if Task 2's actual results differ from what's written above (e.g.
if Check 2 stayed INCONCLUSIVE after multiple re-runs rather than
confirming a genuine SDK-level rejection) — do not let this rule assert
something stronger than what was actually observed.

- [ ] **Step 2: Add a Phase 10 section to `docs/GOTCHAS.md`**

Match the existing format (append after the Phase 9 section). Include, as
separate `###` entries: (a) the `sdk.mjs` deminification finding confirming
`skills: [...]` injects `Skill(<name>)` into `--allowedTools` on the
currently-installed SDK version; (b) Task 2's actual live-verification
results for both checks, quoting real numbers (the observed
`canUseToolCallCount`, whether Check 2 was PASS or INCONCLUSIVE and how
many re-runs it took); (c) the deliberate scope boundaries carried forward
unchanged (`WebFetch`/`WebSearch` confinement still untested,
`sandbox.network` still not addressed for any tool).

- [ ] **Step 3: Update `HANDOFF.md`**

Mark the Phase 10 "What's next" entry (candidate 1, written at the end of
Phase 9) as done, linking this phase's design spec and plan. Update the
"What's next" section to list the two remaining Phase 9/10-era open items
carried forward unchanged: `WebFetch`/`WebSearch` confinement under
`sandbox.network` (still untested), and the manual `notebooklm` check
(still outstanding as of this phase, unless the user has separately
confirmed it since — check before writing this, don't assume). Also list
the two remaining longer-term candidates: the 3 custom skills, and the
Internship Tracker panel.

- [ ] **Step 4: Final checks**

Run: `npm test && npm run typecheck && npx eslint --cache src tests`
Expected: tests pass (167 + Task 1's 3 new ones = 170), typecheck clean,
zero errors/warnings in `src`/`tests` (matching this project's actual lint
gate — `dashboard/`'s pre-existing errors are a separate, unrelated
directory, confirmed out of scope at the start of this session).

Run: `npm run build`
Expected: zero-warning build.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md docs/GOTCHAS.md HANDOFF.md
```

(Stage only — no commit. The single user-approved commit for this whole
phase happens only when explicitly asked, covering everything staged
across all three tasks at once.)
