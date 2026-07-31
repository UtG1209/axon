import { useCallback, useEffect, useState } from 'react'
import { AuthSetup } from './components/AuthSetup'
import { ChatSidebar } from './components/ChatSidebar'
import { ChatView } from './components/ChatView'
import { api, type Chat } from './lib/api'

function App(): React.JSX.Element {
  const [authed, setAuthed] = useState<boolean | null>(null) // null = still checking
  const [activeChatId, setActiveChatId] = useState<number | null>(null)
  const [chats, setChats] = useState<Chat[]>([])
  const [chatsLoading, setChatsLoading] = useState(true)

  // App owns the chat list: the sidebar renders it and ChatView appends to it.
  const refreshChats = useCallback(async () => {
    const list = await api.chatList()
    setChats(list)
    setChatsLoading(false)
  }, [])

  useEffect(() => {
    let alive = true
    api.authStatus().then((s) => {
      if (!alive) return
      setAuthed(s.hasToken)
      if (s.hasToken) void refreshChats()
    })
    return () => {
      alive = false
    }
  }, [refreshChats])

  const onAuthed = useCallback(() => {
    setAuthed(true)
    void refreshChats()
  }, [refreshChats])

  if (authed === null) {
    return (
      <div className="grid h-screen place-items-center bg-surface">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-xl font-medium tracking-tight text-primary">Axon</span>
          <span className="axon-node-pulse h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        </div>
      </div>
    )
  }

  if (!authed) return <AuthSetup onDone={onAuthed} />

  return (
    <div className="flex h-screen bg-surface font-body text-primary">
      <ChatSidebar
        chats={chats}
        loading={chatsLoading}
        activeChatId={activeChatId}
        onSelect={setActiveChatId}
        onNewChat={() => setActiveChatId(null)}
      />
      <ChatView
        chatId={activeChatId}
        chat={chats.find((c) => c.id === activeChatId) ?? null}
        onChatCreated={setActiveChatId}
        refreshChats={refreshChats}
      />
    </div>
  )
}

export default App
