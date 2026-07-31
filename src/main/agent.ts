import { tmpdir } from 'node:os'

export interface TurnHandlers { onDelta(t: string): void; onDone(full: string, sessionId: string): void; onError(m: string): void }
export type SdkEvent =
  | { type: 'system'; subtype: 'init'; session_id: string }
  | { type: 'text_delta'; text: string }
  | { type: 'result'; is_error: boolean; result: string }
// `cwd` is optional and only consumed by realDeps; it defaults to an inert temp
// dir so the SDK never anchors the session to the app's process.cwd().
export interface AgentDeps { runQuery(o: { prompt: string; model: string; token: string; resume?: string; cwd?: string }): AsyncIterable<SdkEvent> }
export interface Agent { sendMessage(a: { prompt: string; model: string; token: string; resume?: string }, h: TurnHandlers): Promise<void> }

export function createAgent(deps: AgentDeps): Agent {
  return {
    async sendMessage(args, h) {
      let sessionId = args.resume ?? ''
      let full = ''
      try {
        for await (const ev of deps.runQuery(args)) {
          if (ev.type === 'system' && ev.subtype === 'init') sessionId = ev.session_id
          else if (ev.type === 'text_delta') { full += ev.text; h.onDelta(ev.text) }
          else if (ev.type === 'result') {
            if (ev.is_error) return h.onError(ev.result)
            return h.onDone(full.length ? full : ev.result, sessionId)
          }
        }
        // stream ended without a result event
        if (full.length) h.onDone(full, sessionId)
        else h.onError('stream ended unexpectedly')
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e)
        h.onError(msg)
      }
    }
  }
}

// Chat-only tool policy, defence in depth (four independent layers):
//   1. `tools: []`          — disables the built-in tool set outright (SDK maps
//                             an empty array to `--tools ""`, so none load).
//   2. `settingSources: []` — SDK isolation mode. Omitting this loads
//                             ~/.claude/settings.json and the cwd's
//                             .claude/settings{,.local}.json, which could
//                             re-add MCP servers (tools `tools: []` does NOT
//                             cover), allow-rules that shadow `canUseTool`,
//                             and hooks that execute shell commands.
//   3. `disallowedTools`    — belt-and-braces deny-list for the classic tools.
//   4. `canUseTool`         — backstop; denies any permission request that still
//                             reaches the host, so a prompt can never hang.
// `allowedTools: []` is deliberately empty: bare entries there auto-approve a
// tool *before* `canUseTool` is consulted, which would bypass the backstop.
const DISALLOWED_TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch', 'WebSearch']

// Production wiring: adapts the real SDK's message stream to SdkEvent.
// Verified against @anthropic-ai/claude-agent-sdk 0.3.220 (sdk.d.ts).
export function realDeps(): AgentDeps {
  return {
    async *runQuery({ prompt, model, token, resume, cwd }) {
      const { query } = await import('@anthropic-ai/claude-agent-sdk')
      // Billing must go to the subscription token: strip any ambient API-key
      // auth vars so they can't silently override CLAUDE_CODE_OAUTH_TOKEN.
      const env = { ...process.env }
      delete env.ANTHROPIC_API_KEY
      delete env.ANTHROPIC_AUTH_TOKEN
      delete env.CLAUDE_API_KEY
      env.CLAUDE_CODE_OAUTH_TOKEN = token
      const stream = query({
        prompt,
        options: {
          model,
          resume,
          includePartialMessages: true,
          // Never process.cwd(): that would let a .claude dir next to the app
          // influence the session, and anchors resume/session storage there.
          cwd: cwd ?? tmpdir(),
          settingSources: [],
          tools: [],
          allowedTools: [],
          disallowedTools: DISALLOWED_TOOLS,
          canUseTool: async () => ({
            behavior: 'deny',
            message: 'Axon is chat-only; tool use is disabled.'
          }),
          env
        }
      })
      for await (const msg of stream) {
        if (msg.type === 'system' && msg.subtype === 'init') {
          yield { type: 'system', subtype: 'init', session_id: msg.session_id }
        } else if (msg.type === 'stream_event') {
          const ev = msg.event
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
            yield { type: 'text_delta', text: ev.delta.text }
          }
        } else if (msg.type === 'result') {
          // SDKResultSuccess carries `result`; SDKResultError carries `errors[]`
          // and an error `subtype` but has NO `result` field.
          const isError = msg.is_error === true || msg.subtype !== 'success'
          let text = ''
          if (msg.subtype === 'success') text = msg.result
          else if (msg.errors.length) text = msg.errors.join('\n')
          if (!text && isError) text = msg.subtype
          yield { type: 'result', is_error: isError, result: text }
        }
      }
    }
  }
}
