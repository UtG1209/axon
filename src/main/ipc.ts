import type { Store } from './store'
import type { Auth } from './auth'
import type { Agent } from './agent'

export interface IpcMainLike {
  handle<Args extends unknown[]>(channel: string, fn: (event: unknown, ...args: Args) => unknown): void
}
export interface WebContentsLike {
  send(channel: string, payload: unknown): void
}

export function registerIpc(deps: {
  ipcMain: IpcMainLike
  getWebContents: () => WebContentsLike
  store: Store
  auth: Auth
  agent: Agent
  encryptionAvailable: () => boolean
}): void {
  const { ipcMain, getWebContents, store, auth, agent, encryptionAvailable } = deps

  // The window can be closed mid-stream, after which getWebContents() or send()
  // throws 'Object has been destroyed'. That throw would escape the turn handlers
  // and leave the chat:send promise pending forever, so it is swallowed here.
  // Callers must persist to SQLite BEFORE calling safeSend: the DB write is the
  // crash-safety story, the renderer notification is best-effort.
  const safeSend = (channel: string, payload: unknown): void => {
    try {
      getWebContents().send(channel, payload)
    } catch {
      // Renderer is gone; nothing to notify.
    }
  }

  // One in-flight turn per chat: concurrent turns would interleave deltas into
  // separate assistant rows while racing on a single session_id.
  const inFlight = new Set<number>()

  ipcMain.handle('auth:status', () => ({
    hasToken: auth.hasToken(),
    encryptionAvailable: encryptionAvailable()
  }))
  ipcMain.handle('auth:save', (_e, token: string) => {
    try {
      auth.saveToken(token.trim())
      return { ok: true }
    } catch (e: unknown) {
      // Never include the token in the error surface.
      const message = e instanceof Error ? e.message : String(e)
      return { ok: false, error: message }
    }
  })
  ipcMain.handle('auth:clear', () => {
    auth.clearToken()
    return { ok: true }
  })

  ipcMain.handle('chat:create', (_e, model: string) => store.createChat(model))
  ipcMain.handle('chat:list', () => store.listChats())
  ipcMain.handle('chat:messages', (_e, chatId: number) => store.getMessages(chatId))

  ipcMain.handle('chat:send', async (_e, { chatId, text }: { chatId: number; text: string }) => {
    const token = auth.getToken()
    if (!token) return { ok: false, error: 'no-token' }
    const chat = store.listChats().find((c) => c.id === chatId)
    if (!chat) return { ok: false, error: 'chat-not-found' }
    // Refuse before any write, so a rejected turn leaves no trace.
    if (inFlight.has(chatId)) return { ok: false, error: 'busy' }
    inFlight.add(chatId)

    store.addMessage(chatId, 'user', text)
    if (chat.title === 'New chat') store.setChatTitle(chatId, text.slice(0, 40))
    const assistant = store.addMessage(chatId, 'assistant', '')
    let acc = ''

    return await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      let settled = false
      // The only path that clears the in-flight guard, so a chat can never get
      // wedged: every exit (done, error, or an agent that rejects outright)
      // releases it exactly once.
      const finish = (result: { ok: boolean; error?: string }): void => {
        if (settled) return
        settled = true
        inFlight.delete(chatId)
        resolve(result)
      }

      agent
        .sendMessage(
          {
            prompt: text,
            model: chat.model,
            token,
            resume: store.getChatSessionId(chatId) ?? undefined
          },
          {
            onDelta: (t) => {
              acc += t
              store.updateMessageContent(assistant.id, acc) // crash-safe partial
              safeSend('chat:delta', { chatId, messageId: assistant.id, text: t })
            },
            onDone: (full, sessionId) => {
              store.updateMessageContent(assistant.id, full)
              if (sessionId) store.setChatSessionId(chatId, sessionId)
              safeSend('chat:done', { chatId, messageId: assistant.id, content: full })
              finish({ ok: true })
            },
            onError: (message) => {
              safeSend('chat:error', { chatId, message })
              finish({ ok: false, error: message })
            }
          }
        )
        .catch((e: unknown) => {
          // Backstop: agent.sendMessage catches internally, but if it ever
          // rejects without calling a handler the turn must still resolve.
          const message = e instanceof Error ? e.message : String(e)
          safeSend('chat:error', { chatId, message })
          finish({ ok: false, error: message })
        })
    })
  })
}
