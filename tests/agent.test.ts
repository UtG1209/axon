import { describe, it, expect } from 'vitest'
import { createAgent, type AgentDeps, type SdkEvent } from '../src/main/agent'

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
    await agent.sendMessage({ prompt: 'hi', model: 'claude-sonnet-5', token: 't' }, {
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
    await agent.sendMessage({ prompt: 'hi', model: 'claude-sonnet-5', token: 't' }, {
      onDelta: () => {}, onDone: () => { throw new Error('no') }, onError: (m) => { err = m }
    })
    expect(err).toContain('usage limit')
  })

  it('reports thrown exceptions via onError', async () => {
    const agent = createAgent(fakeDeps([], true))
    let err = ''
    await agent.sendMessage({ prompt: 'hi', model: 'claude-sonnet-5', token: 't' }, {
      onDelta: () => {}, onDone: () => {}, onError: (m) => { err = m }
    })
    expect(err).toContain('spawn failed')
  })
})
