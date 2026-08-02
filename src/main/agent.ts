import { tmpdir } from 'node:os'

export interface TurnHandlers { onDelta(t: string): void; onDone(full: string, sessionId: string): void; onError(m: string): void }
export type SdkEvent =
  | { type: 'system'; subtype: 'init'; session_id: string }
  | { type: 'text_delta'; text: string }
  | { type: 'result'; is_error: boolean; result: string }

export interface RunQueryArgs {
  prompt: string; model: string; token: string; resume?: string
  cwd: string
  tools: string[]
  disallowedTools: string[]
  skills: string[]
  extraStartupPrompt: string
}
export interface AgentDeps { runQuery(o: RunQueryArgs): AsyncIterable<SdkEvent> }
export interface Agent { sendMessage(a: RunQueryArgs, h: TurnHandlers): Promise<void> }

// Axon's artifacts pane (Phase 4) only detects fenced code blocks tagged
// html/svg/mermaid — it has no other way to recognize an artifact. Without
// this instruction the model sometimes invents its own wrapper syntax (e.g.
// an <artifact id="..." type="html"> tag, echoing real tool-call formats it
// has seen in training) which Axon can't parse, so the content just renders
// as escaped plain text instead of going to the pane. Always appended,
// independent of any section's own extraStartupPrompt.
const ARTIFACT_FORMAT_INSTRUCTION =
  'When producing a self-contained HTML page, an SVG figure, or a diagram, put the entire content inside a single fenced code block tagged exactly ```html, ```svg, or ```mermaid (three backticks, the language word, a newline, the content, then three backticks to close). Do not wrap it in any other tag or format — no <artifact> tags, no custom XML-like wrappers. Axon only renders fenced code blocks tagged this way in its live artifacts pane; anything else displays as plain escaped text.'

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

// Per-section tool policy, defence in depth (four independent layers), computed
// by toolPolicy.computeToolAccess from the section's readFiles/writeFiles/runCode/
// web flags and passed in via `tools`/`disallowedTools`:
//   1. `tools`             — explicit allow-list. `[]` disables every built-in
//                             tool (confirmed against the SDK's sdk.d.ts: `tools?:
//                             string[] | { type: 'preset', ... }`, "[] (empty
//                             array) - Disable all built-in tools").
//   2. `settingSources: ['project']` — always on (never `[]`) so `cwd`'s
//                             `.claude/skills` loads (GOTCHAS.md Phase 2 landmine).
//                             Safe because `cwd` is always a controlled per-section
//                             workspace this app creates, never the app's own dir.
//   3. `disallowedTools`    — belt-and-braces deny-list: the complement of `tools`.
//   4. `canUseTool`         — backstop; denies any tool not in the allow-list, so
//                             a permission prompt can never hang.
// `allowedTools: []` stays deliberately empty: bare entries there auto-approve a
// tool *before* `canUseTool` is consulted, which would bypass the backstop.
// `skills` is a fifth, independent scoping layer: even if a section's workspace
// ever contained an unexpected skill directory, only the slugs in `skills` are
// enabled for this session.
export function realDeps(): AgentDeps {
  return {
    async *runQuery({ prompt, model, token, resume, cwd, tools, disallowedTools, skills, extraStartupPrompt }) {
      const { query } = await import('@anthropic-ai/claude-agent-sdk')
      // Billing must go to the subscription token: strip any ambient API-key
      // auth vars so they can't silently override CLAUDE_CODE_OAUTH_TOKEN.
      const env = { ...process.env }
      delete env.ANTHROPIC_API_KEY
      delete env.ANTHROPIC_AUTH_TOKEN
      delete env.CLAUDE_API_KEY
      env.CLAUDE_CODE_OAUTH_TOKEN = token
      const allowed = new Set(tools)
      const stream = query({
        prompt,
        options: {
          model,
          resume,
          includePartialMessages: true,
          // Never process.cwd(): that would let a .claude dir next to the app
          // influence the session, and anchors resume/session storage there.
          cwd: cwd || tmpdir(),
          settingSources: ['project'],
          skills: skills.length ? skills : [],
          tools,
          allowedTools: [],
          disallowedTools,
          systemPrompt: {
            type: 'preset',
            preset: 'claude_code',
            append: extraStartupPrompt
              ? `${ARTIFACT_FORMAT_INSTRUCTION}\n\n${extraStartupPrompt}`
              : ARTIFACT_FORMAT_INSTRUCTION
          },
          canUseTool: async (toolName, input) =>
            allowed.has(toolName)
              ? { behavior: 'allow', updatedInput: input }
              : { behavior: 'deny', message: `Axon: "${toolName}" is not enabled for this section.` },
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
