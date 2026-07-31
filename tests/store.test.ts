import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createStore, type Store } from '../src/main/store'

let store: Store
beforeEach(() => { store = createStore(':memory:') })
afterEach(() => store.close())

describe('store', () => {
  it('creates a chat with default title and lists it', () => {
    const chat = store.createChat('claude-sonnet-5')
    expect(chat.title).toBe('New chat')
    expect(chat.model).toBe('claude-sonnet-5')
    expect(store.listChats().map(c => c.id)).toContain(chat.id)
  })

  it('adds and reads messages in order', () => {
    const chat = store.createChat('claude-sonnet-5')
    store.addMessage(chat.id, 'user', 'hello')
    store.addMessage(chat.id, 'assistant', 'hi there')
    const msgs = store.getMessages(chat.id)
    expect(msgs.map(m => m.content)).toEqual(['hello', 'hi there'])
  })

  it('updates message content (streaming persistence)', () => {
    const chat = store.createChat('claude-sonnet-5')
    const m = store.addMessage(chat.id, 'assistant', '')
    store.updateMessageContent(m.id, 'partial text')
    expect(store.getMessages(chat.id)[0].content).toBe('partial text')
  })

  it('stores and retrieves the SDK session id', () => {
    const chat = store.createChat('claude-sonnet-5')
    expect(store.getChatSessionId(chat.id)).toBeNull()
    store.setChatSessionId(chat.id, 'sess-123')
    expect(store.getChatSessionId(chat.id)).toBe('sess-123')
  })

  it('renames a chat', () => {
    const chat = store.createChat('claude-sonnet-5')
    store.setChatTitle(chat.id, 'Trip planning')
    expect(store.listChats().find(c => c.id === chat.id)!.title).toBe('Trip planning')
  })
})
