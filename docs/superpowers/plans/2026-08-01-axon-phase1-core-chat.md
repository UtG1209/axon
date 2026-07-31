# Axon Phase 1 — Core Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working Axon desktop app: Electron shell with its own icon, auth setup for the user's Claude Code subscription token, streaming chat with per-chat model picker, all transcripts persisted in SQLite.

**Architecture:** Electron (main process = Node) hosts three modules — auth (safeStorage-encrypted OAuth token), store (better-sqlite3), agent service (`@anthropic-ai/claude-agent-sdk`, one SDK session per chat, resumed per turn). React + Tailwind renderer talks to main over a typed IPC bridge; assistant tokens stream main → renderer as IPC events.

**Tech Stack:** Electron + electron-vite, TypeScript, React 18, Tailwind CSS, better-sqlite3, @anthropic-ai/claude-agent-sdk, Vitest.

## Global Constraints

- Project root: `~/cursor/axon` (NEW repo — this is a standalone project, NOT inside AI Dashboard).
- **No git commits without the user's explicit approval** (standing user rule). At every commit checkpoint: stop, ask the user, commit only on "yes".
- Spec: `~/cursor/AI Dashboard/docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md`. Phase 1 scope only — no sections, no vault, no artifacts pane, no brain graph.
- Auth: token from `claude setup-token`, stored via Electron `safeStorage`, passed to SDK as `CLAUDE_CODE_OAUTH_TOKEN`. Never write the token to disk unencrypted, never log it.
- Models in picker (exact IDs): Opus = `claude-opus-5`, Sonnet = `claude-sonnet-5`, Haiku = `claude-haiku-4-5-20251001`. Default: Sonnet.
- Design quality bar (spec §12): no Inter-default look — Phase 1 sets Axon's type system and brand tokens (Task 7); every screen ships loading, empty, and error states.
- Phase 1 chats are chat-only: SDK sessions run with **no file/bash tools** (`allowedTools: []`, plus `disallowedTools: ["Bash", "Read", "Write", "Edit", "Glob", "Grep", "WebFetch", "WebSearch"]`).
- All main-process modules are plain TS units testable without Electron running (Electron APIs injected/mocked).

## File Structure

```
axon/
├── package.json               scripts: dev, build, test
├── electron.vite.config.ts    main/preload/renderer builds
├── tsconfig.json / tsconfig.node.json
├── tailwind.config.js, postcss.config.js
├── resources/icon.png         app icon (placeholder logo Phase 1)
├── src/
│   ├── main/
│   │   ├── index.ts           app entry: window, wiring modules → ipc
│   │   ├── auth.ts            token save/load via safeStorage (injected)
│   │   ├── store.ts           better-sqlite3: chats + messages CRUD
│   │   ├── agent.ts           SDK streaming session per chat
│   │   └── ipc.ts             registers IPC handlers (pure function, testable)
│   ├── preload/index.ts       contextBridge → window.axon
│   └── renderer/
│       ├── index.html
│       └── src/
│           ├── main.tsx
│           ├── App.tsx        routes: AuthSetup vs ChatView
│           ├── theme.css      design tokens (Task 7)
│           ├── lib/api.ts     typed window.axon accessor
│           └── components/
│               ├── AuthSetup.tsx
│               ├── ChatSidebar.tsx    chat list + New Chat
│               ├── ChatView.tsx       messages + composer
│               ├── MessageList.tsx
│               ├── Composer.tsx       input + send
│               └── ModelPicker.tsx
└── tests/
    ├── store.test.ts
    ├── auth.test.ts
    ├── agent.test.ts
    └── ipc.test.ts
```

---

### Task 1: Scaffold the Axon app

**Files:**
- Create: entire `~/cursor/axon` skeleton via `npm create @quick-start/electron` (electron-vite), then add Tailwind + Vitest.

**Interfaces:**
- Produces: running dev app (`npm run dev` opens an Electron window), `npm test` runs Vitest, `npm run build` passes.

- [ ] **Step 1: Scaffold electron-vite project**

```bash
cd ~/cursor
npm create @quick-start/electron@latest axon -- --template react-ts
cd axon && npm install
```

- [ ] **Step 2: Add deps**

```bash
npm install better-sqlite3 @anthropic-ai/claude-agent-sdk
npm install -D vitest @types/better-sqlite3 tailwindcss postcss autoprefixer
npx tailwindcss init -p
```

- [ ] **Step 3: Wire Tailwind**

`tailwind.config.js` content: `["./src/renderer/index.html", "./src/renderer/src/**/*.{ts,tsx}"]`. Create `src/renderer/src/theme.css` with `@tailwind base; @tailwind components; @tailwind utilities;` and import it in `main.tsx`.

- [ ] **Step 4: Wire Vitest**

Add to `package.json` scripts: `"test": "vitest run"`. Create `vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } })
```

- [ ] **Step 5: Verify**

Run: `npm run dev` → Electron window opens with template UI. `npm test` → "no test files found" is OK. `npm run build` → succeeds.

- [ ] **Step 6: Checkpoint** — ask user before any commit (standing rule).

---

### Task 2: SQLite store (chats + messages)

**Files:**
- Create: `src/main/store.ts`
- Test: `tests/store.test.ts`

**Interfaces:**
- Produces (used by ipc.ts):

```ts
export interface Chat { id: number; title: string; model: string; createdAt: string; updatedAt: string }
export interface Message { id: number; chatId: number; role: 'user' | 'assistant'; content: string; createdAt: string }
export function createStore(dbPath: string): Store
export interface Store {
  createChat(model: string): Chat                    // title starts as 'New chat'
  listChats(): Chat[]                                // newest updatedAt first
  getMessages(chatId: number): Message[]             // oldest first
  addMessage(chatId: number, role: 'user' | 'assistant', content: string): Message
  updateMessageContent(id: number, content: string): void   // used for streaming persistence
  setChatTitle(chatId: number, title: string): void
  setChatSessionId(chatId: number, sessionId: string): void // SDK resume id
  getChatSessionId(chatId: number): string | null
  close(): void
}
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/store.test.ts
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
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: cannot find `../src/main/store`.

- [ ] **Step 3: Implement**

```ts
// src/main/store.ts
import Database from 'better-sqlite3'

export interface Chat { id: number; title: string; model: string; createdAt: string; updatedAt: string }
export interface Message { id: number; chatId: number; role: 'user' | 'assistant'; content: string; createdAt: string }
export interface Store { /* as in Interfaces block above */ 
  createChat(model: string): Chat
  listChats(): Chat[]
  getMessages(chatId: number): Message[]
  addMessage(chatId: number, role: 'user' | 'assistant', content: string): Message
  updateMessageContent(id: number, content: string): void
  setChatTitle(chatId: number, title: string): void
  setChatSessionId(chatId: number, sessionId: string): void
  getChatSessionId(chatId: number): string | null
  close(): void
}

export function createStore(dbPath: string): Store {
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT 'New chat',
      model TEXT NOT NULL,
      session_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL REFERENCES chats(id),
      role TEXT NOT NULL CHECK (role IN ('user','assistant')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)
  const rowToChat = (r: any): Chat => ({ id: r.id, title: r.title, model: r.model, createdAt: r.created_at, updatedAt: r.updated_at })
  const rowToMsg = (r: any): Message => ({ id: r.id, chatId: r.chat_id, role: r.role, content: r.content, createdAt: r.created_at })
  const touch = db.prepare(`UPDATE chats SET updated_at = datetime('now') WHERE id = ?`)

  return {
    createChat(model) {
      const id = db.prepare(`INSERT INTO chats (model) VALUES (?)`).run(model).lastInsertRowid as number
      return rowToChat(db.prepare(`SELECT * FROM chats WHERE id = ?`).get(id))
    },
    listChats() {
      return db.prepare(`SELECT * FROM chats ORDER BY updated_at DESC`).all().map(rowToChat)
    },
    getMessages(chatId) {
      return db.prepare(`SELECT * FROM messages WHERE chat_id = ? ORDER BY id ASC`).all(chatId).map(rowToMsg)
    },
    addMessage(chatId, role, content) {
      const id = db.prepare(`INSERT INTO messages (chat_id, role, content) VALUES (?,?,?)`).run(chatId, role, content).lastInsertRowid as number
      touch.run(chatId)
      return rowToMsg(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id))
    },
    updateMessageContent(id, content) {
      db.prepare(`UPDATE messages SET content = ? WHERE id = ?`).run(content, id)
    },
    setChatTitle(chatId, title) {
      db.prepare(`UPDATE chats SET title = ? WHERE id = ?`).run(title, chatId); touch.run(chatId)
    },
    setChatSessionId(chatId, sessionId) {
      db.prepare(`UPDATE chats SET session_id = ? WHERE id = ?`).run(sessionId, chatId)
    },
    getChatSessionId(chatId) {
      const r = db.prepare(`SELECT session_id FROM chats WHERE id = ?`).get(chatId) as any
      return r?.session_id ?? null
    },
    close() { db.close() }
  }
}
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all store tests PASS.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 3: Auth module (safeStorage token vault)

**Files:**
- Create: `src/main/auth.ts`
- Test: `tests/auth.test.ts`

**Interfaces:**
- Consumes: nothing from other tasks. Electron's `safeStorage` is **injected** so tests run without Electron.
- Produces (used by ipc.ts and agent.ts):

```ts
export interface SafeStorageLike { encryptString(s: string): Buffer; decryptString(b: Buffer): string; isEncryptionAvailable(): boolean }
export function createAuth(filePath: string, ss: SafeStorageLike): Auth
export interface Auth {
  saveToken(token: string): void      // throws Error('encryption-unavailable') if !isEncryptionAvailable()
  getToken(): string | null
  hasToken(): boolean
  clearToken(): void
}
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/auth.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAuth, type SafeStorageLike } from '../src/main/auth'

// fake safeStorage: reversible base64 "encryption"
const fakeSS: SafeStorageLike = {
  encryptString: (s) => Buffer.from(Buffer.from(s).toString('base64')),
  decryptString: (b) => Buffer.from(b.toString(), 'base64').toString(),
  isEncryptionAvailable: () => true
}

let file: string
beforeEach(() => { file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'token.bin') })

describe('auth', () => {
  it('starts with no token', () => {
    const auth = createAuth(file, fakeSS)
    expect(auth.hasToken()).toBe(false)
    expect(auth.getToken()).toBeNull()
  })

  it('round-trips a token, encrypted at rest', () => {
    const auth = createAuth(file, fakeSS)
    auth.saveToken('sk-ant-oat-TEST')
    expect(auth.getToken()).toBe('sk-ant-oat-TEST')
    const raw = require('node:fs').readFileSync(file, 'utf8')
    expect(raw).not.toContain('sk-ant-oat-TEST')   // never plaintext on disk
  })

  it('clears the token', () => {
    const auth = createAuth(file, fakeSS)
    auth.saveToken('sk-ant-oat-TEST')
    auth.clearToken()
    expect(auth.hasToken()).toBe(false)
  })

  it('throws when encryption unavailable', () => {
    const auth = createAuth(file, { ...fakeSS, isEncryptionAvailable: () => false })
    expect(() => auth.saveToken('x')).toThrow('encryption-unavailable')
  })
})
```

- [ ] **Step 2: Run to verify fail** — FAIL: module not found.

- [ ] **Step 3: Implement**

```ts
// src/main/auth.ts
import { readFileSync, writeFileSync, existsSync, unlinkSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export interface SafeStorageLike { encryptString(s: string): Buffer; decryptString(b: Buffer): string; isEncryptionAvailable(): boolean }
export interface Auth { saveToken(t: string): void; getToken(): string | null; hasToken(): boolean; clearToken(): void }

export function createAuth(filePath: string, ss: SafeStorageLike): Auth {
  return {
    saveToken(token) {
      if (!ss.isEncryptionAvailable()) throw new Error('encryption-unavailable')
      mkdirSync(dirname(filePath), { recursive: true })
      writeFileSync(filePath, ss.encryptString(token))
    },
    getToken() {
      if (!existsSync(filePath)) return null
      try { return ss.decryptString(readFileSync(filePath)) } catch { return null }
    },
    hasToken() { return this.getToken() !== null },
    clearToken() { if (existsSync(filePath)) unlinkSync(filePath) }
  }
}
```

- [ ] **Step 4: Run to verify pass** — all auth tests PASS.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 4: Agent service (SDK streaming per chat)

**Files:**
- Create: `src/main/agent.ts`
- Test: `tests/agent.test.ts`

**Interfaces:**
- Consumes: token string (from `Auth.getToken()`), sessionId (from `Store.getChatSessionId`).
- Produces (used by ipc.ts):

```ts
export interface TurnHandlers {
  onDelta(text: string): void          // incremental assistant text
  onDone(fullText: string, sessionId: string): void
  onError(message: string): void
}
export interface AgentDeps {           // injected; real impl wraps @anthropic-ai/claude-agent-sdk
  runQuery(opts: { prompt: string; model: string; token: string; resume?: string }): AsyncIterable<SdkEvent>
}
export type SdkEvent =
  | { type: 'system'; subtype: 'init'; session_id: string }
  | { type: 'text_delta'; text: string }
  | { type: 'result'; is_error: boolean; result: string }
export function createAgent(deps: AgentDeps): Agent
export interface Agent {
  sendMessage(args: { prompt: string; model: string; token: string; resume?: string }, h: TurnHandlers): Promise<void>
}
export function realDeps(): AgentDeps  // production wiring to the SDK
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/agent.test.ts
import { describe, it, expect } from 'vitest'
import { createAgent, type SdkEvent } from '../src/main/agent'

function fakeDeps(events: SdkEvent[], fail = false) {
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
```

- [ ] **Step 2: Run to verify fail** — FAIL: module not found.

- [ ] **Step 3: Implement**

```ts
// src/main/agent.ts
export interface TurnHandlers { onDelta(t: string): void; onDone(full: string, sessionId: string): void; onError(m: string): void }
export type SdkEvent =
  | { type: 'system'; subtype: 'init'; session_id: string }
  | { type: 'text_delta'; text: string }
  | { type: 'result'; is_error: boolean; result: string }
export interface AgentDeps { runQuery(o: { prompt: string; model: string; token: string; resume?: string }): AsyncIterable<SdkEvent> }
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
      } catch (e: any) {
        h.onError(String(e?.message ?? e))
      }
    }
  }
}

// Production wiring: adapts the real SDK's message stream to SdkEvent.
export function realDeps(): AgentDeps {
  return {
    async *runQuery({ prompt, model, token, resume }) {
      const { query } = await import('@anthropic-ai/claude-agent-sdk')
      const stream = query({
        prompt,
        options: {
          model,
          resume,
          includePartialMessages: true,
          allowedTools: [],
          disallowedTools: ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch', 'WebSearch'],
          env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: token }
        }
      })
      for await (const msg of stream as AsyncIterable<any>) {
        if (msg.type === 'system' && msg.subtype === 'init') {
          yield { type: 'system', subtype: 'init', session_id: msg.session_id }
        } else if (msg.type === 'stream_event' && msg.event?.type === 'content_block_delta' && msg.event.delta?.type === 'text_delta') {
          yield { type: 'text_delta', text: msg.event.delta.text }
        } else if (msg.type === 'result') {
          yield { type: 'result', is_error: msg.is_error === true, result: msg.result ?? '' }
        }
      }
    }
  }
}
```

**Note for implementer:** `realDeps` is exercised manually in Task 8 (needs a real token); unit tests cover `createAgent` only. If the real SDK's stream shapes differ from the adapter's expectations, fix the adapter in `realDeps` — the `SdkEvent` contract and tests stay unchanged. SDK docs: https://docs.claude.com/en/api/agent-sdk/typescript

- [ ] **Step 4: Run to verify pass** — all agent tests PASS.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 5: IPC layer (main handlers + preload bridge)

**Files:**
- Create: `src/main/ipc.ts`, `src/preload/index.ts` (replace template)
- Test: `tests/ipc.test.ts`

**Interfaces:**
- Consumes: `Store` (Task 2), `Auth` (Task 3), `Agent` (Task 4).
- Produces: the renderer-facing API surface (exact channel names):

```
invoke channels                        → return
  'auth:status'                        → { hasToken: boolean, encryptionAvailable: boolean }
  'auth:save'    (token: string)       → { ok: true } | { ok: false, error: string }
  'auth:clear'                         → { ok: true }
  'chat:create'  (model: string)       → Chat
  'chat:list'                          → Chat[]
  'chat:messages' (chatId: number)     → Message[]
  'chat:send'    ({ chatId, text })    → { ok: boolean, error?: string }   // resolves when turn ends
send channels (main → renderer)
  'chat:delta'   ({ chatId, messageId, text })
  'chat:done'    ({ chatId, messageId, content })
  'chat:error'   ({ chatId, message })
```

`chat:send` behavior (the core loop): store user message → create empty assistant message → stream via agent (token from auth, sessionId from store) → on each delta, emit `chat:delta` AND persist accumulated text via `updateMessageContent` (crash-safe partials, spec §9) → on done, persist final text + session id, emit `chat:done`; if the chat's title is still `'New chat'`, set title to first user message truncated to 40 chars → on error, emit `chat:error` (partial text stays persisted).

- [ ] **Step 1: Write failing tests**

```ts
// tests/ipc.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createStore, type Store } from '../src/main/store'
import { createAgent } from '../src/main/agent'
import { createAuth } from '../src/main/auth'
import { registerIpc, type IpcMainLike, type WebContentsLike } from '../src/main/ipc'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const fakeSS = {
  encryptString: (s: string) => Buffer.from(Buffer.from(s).toString('base64')),
  decryptString: (b: Buffer) => Buffer.from(b.toString(), 'base64').toString(),
  isEncryptionAvailable: () => true
}

function harness(events: any[]) {
  const handlers = new Map<string, (...a: any[]) => any>()
  const sent: Array<{ ch: string; payload: any }> = []
  const ipcMain: IpcMainLike = { handle: (ch, fn) => handlers.set(ch, fn) }
  const wc: WebContentsLike = { send: (ch, payload) => sent.push({ ch, payload }) }
  const store = createStore(':memory:')
  const auth = createAuth(join(mkdtempSync(join(tmpdir(), 'axon-')), 't.bin'), fakeSS)
  auth.saveToken('sk-test')
  const agent = createAgent({ async *runQuery() { for (const e of events) yield e } })
  registerIpc({ ipcMain, getWebContents: () => wc, store, auth, agent, encryptionAvailable: () => true })
  const invoke = (ch: string, ...a: any[]) => handlers.get(ch)!({}, ...a)
  return { invoke, sent, store }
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
    const chat = await invoke('chat:create', 'claude-sonnet-5')
    const res = await invoke('chat:send', { chatId: chat.id, text: 'hello world' })
    expect(res.ok).toBe(true)
    const msgs = store.getMessages(chat.id)
    expect(msgs.map(m => [m.role, m.content])).toEqual([['user', 'hello world'], ['assistant', 'Hi you']])
    expect(store.getChatSessionId(chat.id)).toBe('sess-1')
    expect(store.listChats()[0].title).toBe('hello world')
    expect(sent.filter(s => s.ch === 'chat:delta').length).toBe(2)
    expect(sent.some(s => s.ch === 'chat:done')).toBe(true)
  })

  it('chat:send on error keeps partial text and emits chat:error', async () => {
    const { invoke, sent, store } = harness([
      { type: 'system', subtype: 'init', session_id: 's' },
      { type: 'text_delta', text: 'par' },
      { type: 'result', is_error: true, result: 'usage limit reached' }
    ])
    const chat = await invoke('chat:create', 'claude-sonnet-5')
    const res = await invoke('chat:send', { chatId: chat.id, text: 'q' })
    expect(res.ok).toBe(false)
    expect(store.getMessages(chat.id).find(m => m.role === 'assistant')!.content).toBe('par')
    expect(sent.some(s => s.ch === 'chat:error' && s.payload.message.includes('usage limit'))).toBe(true)
  })
})
```

- [ ] **Step 2: Run to verify fail** — FAIL: `registerIpc` not found.

- [ ] **Step 3: Implement**

```ts
// src/main/ipc.ts
import type { Store } from './store'
import type { Auth } from './auth'
import type { Agent } from './agent'

export interface IpcMainLike { handle(channel: string, fn: (event: unknown, ...args: any[]) => any): void }
export interface WebContentsLike { send(channel: string, payload: any): void }

export function registerIpc(deps: {
  ipcMain: IpcMainLike
  getWebContents: () => WebContentsLike
  store: Store
  auth: Auth
  agent: Agent
  encryptionAvailable: () => boolean
}) {
  const { ipcMain, getWebContents, store, auth, agent, encryptionAvailable } = deps

  ipcMain.handle('auth:status', () => ({ hasToken: auth.hasToken(), encryptionAvailable: encryptionAvailable() }))
  ipcMain.handle('auth:save', (_e, token: string) => {
    try { auth.saveToken(token.trim()); return { ok: true } }
    catch (e: any) { return { ok: false, error: String(e?.message ?? e) } }
  })
  ipcMain.handle('auth:clear', () => { auth.clearToken(); return { ok: true } })

  ipcMain.handle('chat:create', (_e, model: string) => store.createChat(model))
  ipcMain.handle('chat:list', () => store.listChats())
  ipcMain.handle('chat:messages', (_e, chatId: number) => store.getMessages(chatId))

  ipcMain.handle('chat:send', async (_e, { chatId, text }: { chatId: number; text: string }) => {
    const token = auth.getToken()
    if (!token) return { ok: false, error: 'no-token' }
    const chat = store.listChats().find(c => c.id === chatId)
    if (!chat) return { ok: false, error: 'chat-not-found' }

    store.addMessage(chatId, 'user', text)
    if (chat.title === 'New chat') store.setChatTitle(chatId, text.slice(0, 40))
    const assistant = store.addMessage(chatId, 'assistant', '')
    let acc = ''

    return await new Promise((resolve) => {
      agent.sendMessage(
        { prompt: text, model: chat.model, token, resume: store.getChatSessionId(chatId) ?? undefined },
        {
          onDelta: (t) => {
            acc += t
            store.updateMessageContent(assistant.id, acc)   // crash-safe partial
            getWebContents().send('chat:delta', { chatId, messageId: assistant.id, text: t })
          },
          onDone: (full, sessionId) => {
            store.updateMessageContent(assistant.id, full)
            if (sessionId) store.setChatSessionId(chatId, sessionId)
            getWebContents().send('chat:done', { chatId, messageId: assistant.id, content: full })
            resolve({ ok: true })
          },
          onError: (message) => {
            getWebContents().send('chat:error', { chatId, message })
            resolve({ ok: false, error: message })
          }
        }
      )
    })
  })
}
```

- [ ] **Step 4: Preload bridge**

```ts
// src/preload/index.ts
import { contextBridge, ipcRenderer } from 'electron'

const api = {
  authStatus: () => ipcRenderer.invoke('auth:status'),
  authSave: (token: string) => ipcRenderer.invoke('auth:save', token),
  authClear: () => ipcRenderer.invoke('auth:clear'),
  chatCreate: (model: string) => ipcRenderer.invoke('chat:create', model),
  chatList: () => ipcRenderer.invoke('chat:list'),
  chatMessages: (chatId: number) => ipcRenderer.invoke('chat:messages', chatId),
  chatSend: (args: { chatId: number; text: string }) => ipcRenderer.invoke('chat:send', args),
  onDelta: (fn: (p: { chatId: number; messageId: number; text: string }) => void) => {
    const l = (_: unknown, p: any) => fn(p); ipcRenderer.on('chat:delta', l)
    return () => ipcRenderer.removeListener('chat:delta', l)
  },
  onDone: (fn: (p: { chatId: number; messageId: number; content: string }) => void) => {
    const l = (_: unknown, p: any) => fn(p); ipcRenderer.on('chat:done', l)
    return () => ipcRenderer.removeListener('chat:done', l)
  },
  onError: (fn: (p: { chatId: number; message: string }) => void) => {
    const l = (_: unknown, p: any) => fn(p); ipcRenderer.on('chat:error', l)
    return () => ipcRenderer.removeListener('chat:error', l)
  }
}
contextBridge.exposeInMainWorld('axon', api)
export type AxonApi = typeof api
```

- [ ] **Step 5: Run to verify pass** — `npm test` → ipc tests PASS (preload not unit-tested; it's a thin bridge).
- [ ] **Step 6: Checkpoint** — ask user before commit.

---

### Task 6: Main process entry (wire everything)

**Files:**
- Modify: `src/main/index.ts` (replace electron-vite template body)

**Interfaces:**
- Consumes: `createStore` (`userData/axon.db`), `createAuth` (`userData/token.bin`, real `safeStorage`), `createAgent(realDeps())`, `registerIpc`.

- [ ] **Step 1: Implement**

```ts
// src/main/index.ts
import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { createStore } from './store'
import { createAuth } from './auth'
import { createAgent, realDeps } from './agent'
import { registerIpc } from './ipc'

let win: BrowserWindow | null = null

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 800, minWidth: 900, minHeight: 600,
    title: 'Axon',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false }
  })
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  const dataDir = app.getPath('userData')
  const store = createStore(join(dataDir, 'axon.db'))
  const auth = createAuth(join(dataDir, 'token.bin'), safeStorage)
  const agent = createAgent(realDeps())
  registerIpc({
    ipcMain,
    getWebContents: () => win!.webContents,
    store, auth, agent,
    encryptionAvailable: () => safeStorage.isEncryptionAvailable()
  })
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
```

- [ ] **Step 2: Verify** — `npm run dev` → window opens (renderer still template; replaced in Task 7). `npm test` still green.
- [ ] **Step 3: Checkpoint** — ask user before commit.

---

### Task 7: Renderer UI (auth screen + chat + model picker + design tokens)

**Files:**
- Create: `src/renderer/src/lib/api.ts`, `components/AuthSetup.tsx`, `components/ChatSidebar.tsx`, `components/ChatView.tsx`, `components/MessageList.tsx`, `components/Composer.tsx`, `components/ModelPicker.tsx`
- Modify: `src/renderer/src/App.tsx`, `theme.css`

**Interfaces:**
- Consumes: `window.axon` (Task 5 preload API, typed via `AxonApi`).

**Design (spec §12 quality bar):** Before coding, load the six design skills (UI/UX Pro Max, Taste, Frontend Design, Transitions, Web Artifacts Builder, Brand Guidelines) and research direction on Mobbin/Awwwards/Cosmos. Hard rules: NOT Inter — pick a deliberate pairing (e.g. a grotesk display + humanist body, chosen during design research); dark-first palette with one signature accent (Axon = neuron: electric signal color on deep neutral); chat ≠ generic card grid. Define ALL states: auth (empty form / saving / error), sidebar (no chats yet), chat (empty "start typing", streaming indicator, error banner with retry), send disabled while streaming.

- [ ] **Step 1: Typed API accessor**

```ts
// src/renderer/src/lib/api.ts
import type { AxonApi } from '../../../preload/index'
declare global { interface Window { axon: AxonApi } }
export const api = window.axon
```

- [ ] **Step 2: App shell — auth gate**

```tsx
// src/renderer/src/App.tsx
import { useEffect, useState } from 'react'
import { AuthSetup } from './components/AuthSetup'
import { ChatSidebar } from './components/ChatSidebar'
import { ChatView } from './components/ChatView'
import { api } from './lib/api'

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null)   // null = loading state
  const [activeChatId, setActiveChatId] = useState<number | null>(null)
  useEffect(() => { api.authStatus().then(s => setAuthed(s.hasToken)) }, [])
  if (authed === null) return <div className="grid h-screen place-items-center text-muted">Loading…</div>
  if (!authed) return <AuthSetup onDone={() => setAuthed(true)} />
  return (
    <div className="flex h-screen bg-surface text-primary">
      <ChatSidebar activeChatId={activeChatId} onSelect={setActiveChatId} />
      <ChatView chatId={activeChatId} onChatCreated={setActiveChatId} />
    </div>
  )
}
```

- [ ] **Step 3: AuthSetup** — full-screen first-run: Axon wordmark, one-line explainer ("Paste the token from `claude setup-token`"), password-type input, Save button with saving state, error line (shows `auth:save` error, incl. `encryption-unavailable` message "System keychain unavailable — cannot store token securely"). Calls `api.authSave(token)`; on `{ok:true}` → `onDone()`.

- [ ] **Step 4: ChatSidebar** — `api.chatList()` on mount + after chat creation; renders chat titles newest-first, active highlighted; "New Chat" button calls parent's flow (Task 7 Step 6); empty state: "No chats yet — start one."

- [ ] **Step 5: MessageList / Composer / ModelPicker**

- `ModelPicker`: dropdown, options exactly `[{id:'claude-opus-5',label:'Opus'},{id:'claude-sonnet-5',label:'Sonnet'},{id:'claude-haiku-4-5-20251001',label:'Haiku'}]`, default Sonnet. Visible only before a chat's first message (model is fixed per chat at creation).
- `MessageList`: user right-aligned, assistant left; assistant message currently streaming shows a subtle pulse cursor; auto-scrolls to bottom on delta.
- `Composer`: textarea, Enter = send (Shift+Enter newline), disabled + spinner while a turn streams; error banner above with "Retry" (re-sends last user text).

- [ ] **Step 6: ChatView wiring**

```tsx
// core logic sketch (implementer writes full component):
// - chatId null → empty state with ModelPicker + Composer; first send: 
//     const chat = await api.chatCreate(selectedModel); onChatCreated(chat.id); then send.
// - on mount / chatId change: api.chatMessages(chatId) → local state.
// - subscribe once: api.onDelta(p => append p.text to message p.messageId if p.chatId === current)
//                   api.onDone(p => finalize content)
//                   api.onError(p => show error banner, keep partial text visible)
// - send: optimistic user message + empty assistant bubble, then api.chatSend(...)
```

- [ ] **Step 7: Design tokens in `theme.css`** — CSS variables consumed by Tailwind config (`colors: { surface: 'var(--surface)', ... }`): `--surface` (deep neutral), `--panel`, `--primary` (text), `--muted`, `--accent` (signal color), font-face declarations for the two chosen fonts (self-hosted woff2 in `resources/fonts/`). Exact values chosen during the design-research step with the design skills.

- [ ] **Step 8: Verify manually** — `npm run dev`: fresh run shows AuthSetup; paste a junk token → saves (validity is checked at first send); New Chat → pick Haiku → send "hi" → streaming text appears; kill app mid-stream, reopen → partial assistant text present in the chat (crash-safe persistence proof). All empty/loading/error states reachable.

- [ ] **Step 9: Checkpoint** — ask user before commit.

---

### Task 8: Live end-to-end check + build gate

**Files:** none new.

- [ ] **Step 1: Real token smoke test** — user supplies real `claude setup-token` output (do NOT log it). Send one message on Haiku; verify streamed reply, then a second message in the same chat; verify context retained (SDK `resume` works: ask "what did I just say?").
- [ ] **Step 2: Full test suite** — `npm test` → all green.
- [ ] **Step 3: Build gate** — `npm run build` → zero errors, zero warnings (spec workflow step 4). Fix and re-run until clean.
- [ ] **Step 4: Checkpoint** — ask user; if approved, this is the Phase 1 milestone commit.
