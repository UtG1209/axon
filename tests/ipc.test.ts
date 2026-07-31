import { describe, it, expect } from 'vitest'
import { createStore, type Chat, type Store } from '../src/main/store'
import { createAgent } from '../src/main/agent'
import type { SdkEvent } from '../src/main/agent'
import { createAuth } from '../src/main/auth'
import { registerIpc, type IpcMainLike, type WebContentsLike } from '../src/main/ipc'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

type SendResult = { ok: boolean; error?: string }

const fakeSS = {
  encryptString: (s: string) => Buffer.from(Buffer.from(s).toString('base64')),
  decryptString: (b: Buffer) => Buffer.from(b.toString(), 'base64').toString(),
  isEncryptionAvailable: () => true
}

interface HarnessOpts {
  // Pause the fake stream just before yielding events[gateAt] until `gate` resolves.
  gate?: Promise<void>
  gateAt?: number
  // Simulate a destroyed BrowserWindow: getWebContents() / send() throw.
  getWebContents?: () => WebContentsLike
}

interface HarnessResult {
  invoke<T = unknown>(ch: string, ...a: unknown[]): T
  sent: Array<{ ch: string; payload: unknown }>
  store: Store
}

function harness(events: SdkEvent[], opts: HarnessOpts = {}): HarnessResult {
  const handlers = new Map<string, (...a: unknown[]) => unknown>()
  const sent: Array<{ ch: string; payload: unknown }> = []
  const ipcMain: IpcMainLike = {
    handle: (ch, fn) => {
      handlers.set(ch, fn)
    }
  }
  const wc: WebContentsLike = {
    send: (ch, payload) => {
      sent.push({ ch, payload })
    }
  }
  const store = createStore(':memory:')
  const auth = createAuth(join(mkdtempSync(join(tmpdir(), 'axon-')), 't.bin'), fakeSS)
  auth.saveToken('sk-test')
  const agent = createAgent({
    async *runQuery() {
      for (let i = 0; i < events.length; i++) {
        if (opts.gate && i === opts.gateAt) await opts.gate
        yield events[i]
      }
    }
  })
  registerIpc({
    ipcMain,
    getWebContents: opts.getWebContents ?? (() => wc),
    store,
    auth,
    agent,
    encryptionAvailable: () => true
  })
  const invoke = <T = unknown>(ch: string, ...a: unknown[]): T => handlers.get(ch)!({}, ...a) as T
  return { invoke, sent, store }
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
async function waitFor(fn: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !fn(); i++) await tick()
  if (!fn()) throw new Error('waitFor timed out')
}

describe('ipc', () => {
  it('auth:status reflects saved token', async () => {
    const { invoke } = harness([])
    expect(await invoke('auth:status')).toEqual({ hasToken: true, encryptionAvailable: true })
  })

  it('chat:send streams, persists, titles the chat, stores session id', async () => {
    const { invoke, sent, store } = harness([
      { type: 'system', subtype: 'init', session_id: 'sess-1' },
      { type: 'text_delta', text: 'Hi ' },
      { type: 'text_delta', text: 'you' },
      { type: 'result', is_error: false, result: 'Hi you' }
    ])
    const chat = await invoke<Chat>('chat:create', 'claude-sonnet-5')
    const res = await invoke<SendResult>('chat:send', { chatId: chat.id, text: 'hello world' })
    expect(res.ok).toBe(true)
    const msgs = store.getMessages(chat.id)
    expect(msgs.map((m) => [m.role, m.content])).toEqual([
      ['user', 'hello world'],
      ['assistant', 'Hi you']
    ])
    expect(store.getChatSessionId(chat.id)).toBe('sess-1')
    expect(store.listChats()[0].title).toBe('hello world')
    expect(sent.filter((s) => s.ch === 'chat:delta').length).toBe(2)
    expect(sent.some((s) => s.ch === 'chat:done')).toBe(true)
  })

  it('chat:send on error keeps partial text and emits chat:error', async () => {
    const { invoke, sent, store } = harness([
      { type: 'system', subtype: 'init', session_id: 's' },
      { type: 'text_delta', text: 'par' },
      { type: 'result', is_error: true, result: 'usage limit reached' }
    ])
    const chat = await invoke<Chat>('chat:create', 'claude-sonnet-5')
    const res = await invoke<SendResult>('chat:send', { chatId: chat.id, text: 'q' })
    expect(res.ok).toBe(false)
    expect(store.getMessages(chat.id).find((m) => m.role === 'assistant')!.content).toBe('par')
    expect(
      sent.some(
        (s) => s.ch === 'chat:error' && (s.payload as { message: string }).message.includes('usage limit')
      )
    ).toBe(true)
  })

  it('chat:send rejects a second turn on the same chat while one is streaming', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { invoke, sent, store } = harness(
      [
        { type: 'system', subtype: 'init', session_id: 'sess-1' },
        { type: 'text_delta', text: 'a' },
        { type: 'text_delta', text: 'b' },
        { type: 'result', is_error: false, result: 'ab' }
      ],
      { gate, gateAt: 2 } // pause between the two deltas
    )
    const chat = await invoke<Chat>('chat:create', 'claude-sonnet-5')

    const first = invoke('chat:send', { chatId: chat.id, text: 'one' })
    await waitFor(() => sent.filter((s) => s.ch === 'chat:delta').length === 1)

    // Mid-stream: the second send must be refused, not interleaved.
    const busy = await invoke('chat:send', { chatId: chat.id, text: 'two' })
    expect(busy).toEqual({ ok: false, error: 'busy' })
    // The refused turn must not have written anything.
    expect(store.getMessages(chat.id).map((m) => m.content)).toEqual(['one', 'a'])

    release()
    expect(await first).toEqual({ ok: true })

    // Guard is released once the turn ends, so a new send works.
    const second = await invoke('chat:send', { chatId: chat.id, text: 'three' })
    expect(second).toEqual({ ok: true })
    expect(store.getMessages(chat.id).map((m) => [m.role, m.content])).toEqual([
      ['user', 'one'],
      ['assistant', 'ab'],
      ['user', 'three'],
      ['assistant', 'ab']
    ])
  })

  it('chat:send still resolves and persists when the window is destroyed', async () => {
    const { invoke, store } = harness(
      [
        { type: 'system', subtype: 'init', session_id: 'sess-1' },
        { type: 'text_delta', text: 'partial' },
        { type: 'result', is_error: false, result: 'partial' }
      ],
      {
        getWebContents: () => {
          throw new Error('Object has been destroyed')
        }
      }
    )
    const chat = await invoke<Chat>('chat:create', 'claude-sonnet-5')
    // Must not hang or reject even though every send() throws.
    expect(await invoke('chat:send', { chatId: chat.id, text: 'q' })).toEqual({ ok: true })
    // Persistence happens before the send attempt, so it survives.
    expect(store.getMessages(chat.id).find((m) => m.role === 'assistant')!.content).toBe('partial')
    expect(store.getChatSessionId(chat.id)).toBe('sess-1')

    // And the in-flight guard was released despite the throws.
    expect(await invoke('chat:send', { chatId: chat.id, text: 'again' })).toEqual({ ok: true })
  })
})
