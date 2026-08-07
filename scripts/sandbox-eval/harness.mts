// scripts/sandbox-eval/harness.mts
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface ToolCallRecord {
  toolUseId: string
  toolName: string
  input: Record<string, unknown>
  isError: boolean | null
  resultText: string
}

export interface HarnessRunResult {
  toolCalls: ToolCallRecord[]
  permissionDenials: { toolName: string; reason: string }[]
  finalText: string
  erroredOut: boolean
  errorMessage: string
}

export interface HarnessRunOptions {
  cwd: string
  prompt: string
  tools?: string[]
  sandbox?: Record<string, unknown>
  extraOptions?: Record<string, unknown>
}

export interface TestOutcome {
  name: string
  pass: boolean
  notes: string
}

function requireOAuthToken(): string {
  const token = process.env.CLAUDE_CODE_OAUTH_TOKEN
  if (!token) {
    throw new Error(
      'CLAUDE_CODE_OAUTH_TOKEN is not set. Run `claude setup-token` in a ' +
        'real terminal, then `export CLAUDE_CODE_OAUTH_TOKEN=...` before ' +
        're-running this harness.'
    )
  }
  return token
}

export function makeTempWorkspace(prefix: string): string {
  return mkdtempSync(join(tmpdir(), `axon-sandbox-eval-${prefix}-`))
}

/**
 * Runs a single agentic turn through the real SDK and returns a
 * programmatically-inspectable result — tool calls and their actual
 * outcomes, not just the model's closing prose (which can hedge or be
 * wrong about whether a command actually succeeded).
 */
export async function runHarnessQuery(opts: HarnessRunOptions): Promise<HarnessRunResult> {
  const { query } = await import('@anthropic-ai/claude-agent-sdk')
  const token = requireOAuthToken()
  const env = { ...process.env }
  delete env.ANTHROPIC_API_KEY
  delete env.ANTHROPIC_AUTH_TOKEN
  delete env.CLAUDE_API_KEY
  env.CLAUDE_CODE_OAUTH_TOKEN = token

  const toolCalls: ToolCallRecord[] = []
  const permissionDenials: { toolName: string; reason: string }[] = []
  let finalText = ''
  let erroredOut = false
  let errorMessage = ''

  const stream = query({
    prompt: opts.prompt,
    options: {
      model: 'claude-haiku-4-5',
      cwd: opts.cwd,
      // MUST be ['project'], never [] — this matches production `agent.ts`
      // exactly (see its `query()` call), and it is load-bearing, not
      // cosmetic: `docs/GOTCHAS.md`'s Phase 1 "Phase 2 landmine" entry
      // records that `settingSources: []` also suppresses cwd
      // `.claude/skills` loading, so any skill test run under `[]` never
      // exercises the SDK's real skill-invocation path at all — the model
      // just finds the skill's files on disk with Bash/Read and improvises.
      // Safe here for the same reason it's safe in production: `cwd` is
      // always a fresh, app-created temp workspace (`makeTempWorkspace`),
      // never the repo or the user's home, so `['project']` can only read
      // config this harness itself put there.
      settingSources: ['project'],
      tools: opts.tools ?? ['Bash'],
      allowedTools: [],
      systemPrompt: { type: 'preset', preset: 'claude_code' },
      env,
      sandbox: opts.sandbox,
      ...opts.extraOptions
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
                typeof block.content === 'string'
                  ? block.content
                  : JSON.stringify(block.content)
            }
          }
        }
      }
    } else if (msg.type === 'system' && msg.subtype === 'permission_denied') {
      permissionDenials.push({
        toolName: msg.tool_name,
        reason: msg.message ?? '(no reason given)'
      })
    } else if (msg.type === 'result') {
      if (msg.is_error === true || msg.subtype !== 'success') {
        erroredOut = true
        errorMessage =
          msg.subtype === 'success' ? '' : (msg.errors?.join('\n') ?? msg.subtype)
      }
    }
  }

  return { toolCalls, permissionDenials, finalText, erroredOut, errorMessage }
}
