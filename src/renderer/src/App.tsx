import { useCallback, useEffect, useState } from 'react'
import { AuthSetup } from './components/AuthSetup'
import { BrainGraphScreen } from './components/brain/BrainGraphScreen'
import { ChatSidebar } from './components/ChatSidebar'
import { ChatView } from './components/ChatView'
import { HistoryScreen } from './components/HistoryScreen'
import { SectionBuilder } from './components/SectionBuilder'
import { api, type Chat, type Section } from './lib/api'

function App(): React.JSX.Element {
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [sections, setSections] = useState<Section[]>([])
  const [sectionsLoading, setSectionsLoading] = useState(true)
  const [activeSectionId, setActiveSectionId] = useState<number | null>(null)
  const [activeChatId, setActiveChatId] = useState<number | null>(null)
  const [chats, setChats] = useState<Chat[]>([])
  const [chatsLoading, setChatsLoading] = useState(true)
  const [builderOpen, setBuilderOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [brainOpen, setBrainOpen] = useState(false)

  const refreshSections = useCallback(async (): Promise<Section[]> => {
    const list = await api.sectionList()
    setSections(list)
    setSectionsLoading(false)
    return list
  }, [])

  const refreshChats = useCallback(async (sectionId: number) => {
    setChatsLoading(true)
    const list = await api.chatList(sectionId)
    setChats(list)
    setChatsLoading(false)
  }, [])

  useEffect(() => {
    let alive = true
    api.authStatus().then(async (s) => {
      if (!alive) return
      setAuthed(s.hasToken)
      if (s.hasToken) {
        const list = await refreshSections()
        if (alive && list.length > 0) setActiveSectionId(list[0].id)
      }
    })
    return () => {
      alive = false
    }
  }, [refreshSections])

  useEffect(() => {
    if (activeSectionId === null) return
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      await refreshChats(activeSectionId)
    })
    return () => {
      alive = false
    }
  }, [activeSectionId, refreshChats])

  const onAuthed = useCallback(async () => {
    setAuthed(true)
    const list = await refreshSections()
    if (list.length > 0) setActiveSectionId(list[0].id)
  }, [refreshSections])

  const onSectionCreated = useCallback(
    async (section: Section) => {
      await refreshSections()
      setActiveSectionId(section.id)
      setActiveChatId(null)
      setBuilderOpen(false)
    },
    [refreshSections]
  )

  const onDeleteChat = useCallback(
    async (chatId: number) => {
      try {
        const res = await api.chatDelete(chatId)
        if (!res.ok) {
          console.error('chat:delete refused', res.error ?? 'unknown reason')
          return
        }
      } catch (e: unknown) {
        // ipcRenderer.invoke rejects on any main-process throw — never let
        // that vanish as an unhandled rejection (see GOTCHAS.md).
        console.error('chat:delete failed', e)
        return
      }
      if (activeChatId === chatId) setActiveChatId(null)
      if (activeSectionId !== null) void refreshChats(activeSectionId)
    },
    [activeChatId, activeSectionId, refreshChats]
  )

  const onContinueChat = useCallback((chat: Chat) => {
    setActiveSectionId(chat.sectionId)
    setActiveChatId(chat.id)
    setHistoryOpen(false)
  }, [])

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

  const activeSection = sections.find((s) => s.id === activeSectionId) ?? null

  return (
    <div className="flex h-screen bg-surface font-body text-primary">
      {historyOpen ? (
        <HistoryScreen
          sections={sections}
          onContinueChat={onContinueChat}
          onClose={() => setHistoryOpen(false)}
        />
      ) : brainOpen ? (
        <BrainGraphScreen onClose={() => setBrainOpen(false)} />
      ) : (
        <>
          <ChatSidebar
            sections={sections}
            sectionsLoading={sectionsLoading}
            activeSectionId={activeSectionId}
            onSelectSection={(id) => {
              setActiveSectionId(id)
              setActiveChatId(null)
            }}
            onOpenBuilder={() => setBuilderOpen(true)}
            onOpenHistory={() => setHistoryOpen(true)}
            onOpenBrain={() => setBrainOpen(true)}
            chats={chats}
            chatsLoading={chatsLoading}
            activeChatId={activeChatId}
            onSelectChat={setActiveChatId}
            onNewChat={() => setActiveChatId(null)}
            onDeleteChat={onDeleteChat}
          />
          {activeSection ? (
            // Remounts on section switch: ChatView keeps per-chat draft/stream state in
            // refs keyed by chat id, and "new chat" drafts are keyed by 0/negative
            // placeholder ids that are only unique within one section's session.
            <ChatView
              key={activeSection.id}
              section={activeSection}
              allSections={sections}
              chatId={activeChatId}
              chat={chats.find((c) => c.id === activeChatId) ?? null}
              onChatCreated={setActiveChatId}
              refreshChats={() => refreshChats(activeSection.id)}
            />
          ) : (
            <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
              {sectionsLoading ? 'Loading…' : 'Create a section to start chatting.'}
            </div>
          )}
        </>
      )}
      {builderOpen && (
        <SectionBuilder onClose={() => setBuilderOpen(false)} onCreated={onSectionCreated} />
      )}
    </div>
  )
}

export default App
