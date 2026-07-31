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
  interface ChatRow { id: number; title: string; model: string; session_id: string | null; created_at: string; updated_at: string }
  interface MessageRow { id: number; chat_id: number; role: 'user' | 'assistant'; content: string; created_at: string }
  const rowToChat = (r: ChatRow): Chat => ({ id: r.id, title: r.title, model: r.model, createdAt: r.created_at, updatedAt: r.updated_at })
  const rowToMsg = (r: MessageRow): Message => ({ id: r.id, chatId: r.chat_id, role: r.role, content: r.content, createdAt: r.created_at })
  const touch = db.prepare(`UPDATE chats SET updated_at = datetime('now') WHERE id = ?`)

  return {
    createChat(model) {
      const id = db.prepare(`INSERT INTO chats (model) VALUES (?)`).run(model).lastInsertRowid as number
      return rowToChat(db.prepare(`SELECT * FROM chats WHERE id = ?`).get(id) as ChatRow)
    },
    listChats() {
      return (db.prepare(`SELECT * FROM chats ORDER BY updated_at DESC`).all() as ChatRow[]).map(rowToChat)
    },
    getMessages(chatId) {
      return (db.prepare(`SELECT * FROM messages WHERE chat_id = ? ORDER BY id ASC`).all(chatId) as MessageRow[]).map(rowToMsg)
    },
    addMessage(chatId, role, content) {
      const id = db.prepare(`INSERT INTO messages (chat_id, role, content) VALUES (?,?,?)`).run(chatId, role, content).lastInsertRowid as number
      touch.run(chatId)
      return rowToMsg(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id) as MessageRow)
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
      const r = db.prepare(`SELECT session_id FROM chats WHERE id = ?`).get(chatId) as { session_id: string | null } | undefined
      return r?.session_id ?? null
    },
    close() { db.close() }
  }
}
