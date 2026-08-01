import { describe, it, expect } from 'vitest'
import { createAgent, type AgentDeps, type RunQueryArgs, type SdkEvent } from '../src/main/agent'

const baseArgs: RunQueryArgs = {
  prompt: 'hi', model: 'claude-sonnet-5', token: 't',
  cwd: '/tmp/axon-section', tools: [], disallowedTools: ['Read'], skills: [], extraStartupPrompt: ''
}

function fakeDeps(events: SdkEvent[], fail = false): AgentDeps {
  return {
    async *runQuery() {
      if (fail) throw new Error('spawn failed')
      for (const e of events) yield e
    }
  }
}

describe('agent', () => {
  it('streams deltas then reports done with session id', async () => {
    const agent = createAgent(fakeDeps([
      { type: 'system', subtype: 'init', session_id: 'sess-9' },
      { type: 'text_delta', text: 'Hel' },
      { type: 'text_delta', text: 'lo' },
      { type: 'result', is_error: false, result: 'Hello' }
    ]))
    const deltas: string[] = []
    let done: { text: string; sid: string } | null = null
    await agent.sendMessage(baseArgs, {
      onDelta: (t) => deltas.push(t),
      onDone: (text, sid) => { done = { text, sid } },
      onError: () => { throw new Error('should not error') }
    })
    expect(deltas).toEqual(['Hel', 'lo'])
    expect(done).toEqual({ text: 'Hello', sid: 'sess-9' })
  })

  it('reports SDK result errors via onError', async () => {
    const agent = createAgent(fakeDeps([
      { type: 'system', subtype: 'init', session_id: 's' },
      { type: 'result', is_error: true, result: 'usage limit reached' }
    ]))
    let err = ''
    await agent.sendMessage(baseArgs, { onDelta: () => {}, onDone: () => { throw new Error('no') }, onError: (m) => { err = m } })
    expect(err).toContain('usage limit')
  })

  it('reports thrown exceptions via onError', async () => {
    const agent = createAgent(fakeDeps([], true))
    let err = ''
    await agent.sendMessage(baseArgs, { onDelta: () => {}, onDone: () => {}, onError: (m) => { err = m } })
    expect(err).toContain('spawn failed')
  })

  it('forwards the computed policy, cwd, skills, and startup prompt to runQuery untouched', async () => {
    let seen: RunQueryArgs | null = null
    const agent = createAgent({
      async *runQuery(o) { seen = o; yield { type: 'result', is_error: false, result: 'ok' } }
    })
    await agent.sendMessage(
      { ...baseArgs, tools: ['Read', 'Glob'], skills: ['paper-summarizer'], extraStartupPrompt: 'Be terse.' },
      { onDelta: () => {}, onDone: () => {}, onError: () => { throw new Error('no') } }
    )
    expect(seen!.tools).toEqual(['Read', 'Glob'])
    expect(seen!.skills).toEqual(['paper-summarizer'])
    expect(seen!.cwd).toBe('/tmp/axon-section')
    expect(seen!.extraStartupPrompt).toBe('Be terse.')
  })
})
