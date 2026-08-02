import { useCallback, useEffect, useRef, useState } from 'react'
import { api, relativeTime, type Chat, type Message, type Section } from '../lib/api'
import { groupChatsBySection, filterChatsByTitle } from '../lib/chatGrouping'
import { deriveArtifacts } from '../lib/extractArtifacts'
import { useAllChats } from '../lib/useAllChats'
import { ArtifactsPane } from './artifacts/ArtifactsPane'
import { MessageList } from './MessageList'

interface Props {
  sections: Section[]
  onContinueChat: (chat: Chat) => void
  onClose: () => void
}

export function HistoryScreen({ sections, onContinueChat, onClose }: Props): React.JSX.Element {
  const { chats, loading, error } = useAllChats()
  const [query, setQuery] = useState('')
  const [selectedChatId, setSelectedChatId] = useState<number | null>(null)
  const [transcript, setTranscript] = useState<Message[]>([])
  const [transcriptLoading, setTranscriptLoading] = useState(false)
  const [transcriptError, setTranscriptError] = useState<string | null>(null)
  const [paneCollapsed, setPaneCollapsed] = useState(false)
  const [jumpToTitle, setJumpToTitle] = useState<{ title: string; requestId: number } | null>(null)
  const jumpRequestIdRef = useRef(0)

  const onArtifactChipClick = useCallback((title: string) => {
    setPaneCollapsed(false)
    jumpRequestIdRef.current += 1
    setJumpToTitle({ title, requestId: jumpRequestIdRef.current })
  }, [])

  const onTogglePane = useCallback(() => setPaneCollapsed((c) => !c), [])

  useEffect(() => {
    if (selectedChatId === null) return
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setTranscript([])
      setPaneCollapsed(false)
      setTranscriptLoading(true)
      setTranscriptError(null)
      try {
        const ms = await api.chatMessages(selectedChatId)
        if (!alive) return
        setTranscript(ms)
      } catch (e) {
        if (!alive) return
        setTranscriptError(e instanceof Error ? e.message : 'Could not load this chat.')
      } finally {
        if (alive) setTranscriptLoading(false)
      }
    })
    return () => {
      alive = false
    }
  }, [selectedChatId])

  const groups = groupChatsBySection(filterChatsByTitle(chats, query), sections)
  const selectedChat = chats.find((c) => c.id === selectedChatId) ?? null
  const artifacts = deriveArtifacts(transcript)
  const paneVisible = artifacts.length > 0 && !paneCollapsed

  return (
    <div className="flex h-screen flex-1 bg-surface font-body text-primary">
      <div className="flex w-[320px] shrink-0 flex-col border-r border-line bg-panel">
        <div className="flex items-center justify-between px-5 pb-3 pt-6">
          <h1 className="font-display text-lg font-medium tracking-tight">History</h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="text-sm text-muted hover:text-primary"
          >
            ✕
          </button>
        </div>
        <div className="px-3 pb-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats…"
            className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
          />
        </div>
        <nav aria-label="All chats" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {loading ? (
            <ul className="space-y-1 px-2" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="h-4 rounded bg-line/60" style={{ opacity: 1 - i * 0.3 }} />
              ))}
            </ul>
          ) : error ? (
            <p className="px-2 pt-1 text-sm text-muted">Could not load chats. {error}</p>
          ) : groups.length === 0 ? (
            <p className="px-2 pt-1 text-sm text-muted">
              {chats.length === 0 ? 'No chats yet.' : 'No chats match your search.'}
            </p>
          ) : (
            groups.map(({ section, chats: sectionChats }) => (
              <div key={section.id} className="mb-4">
                <h2 className="px-2 pb-1.5 font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
                  {section.name}
                </h2>
                <ul className="space-y-0.5">
                  {sectionChats.map((chat) => {
                    const active = chat.id === selectedChatId
                    return (
                      <li key={chat.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedChatId(chat.id)}
                          aria-current={active ? 'true' : undefined}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-base transition-colors ${
                            active
                              ? 'bg-surface text-primary'
                              : 'text-muted hover:bg-surface/50 hover:text-primary'
                          }`}
                        >
                          <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                          <span className="shrink-0 font-display text-2xs tabular-nums text-muted">
                            {relativeTime(chat.updatedAt)}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))
          )}
        </nav>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        {selectedChat ? (
          <>
            <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-8">
              <h2 className="truncate font-display text-base font-medium tracking-tight text-primary">
                {selectedChat.title}
              </h2>
              <div className="flex shrink-0 items-center gap-4">
                {artifacts.length > 0 && (
                  <button
                    type="button"
                    onClick={onTogglePane}
                    className="shrink-0 font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted hover:text-primary"
                  >
                    Artifacts ({artifacts.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onContinueChat(selectedChat)}
                  className="shrink-0 rounded-md border border-line px-3 py-1.5 font-display text-sm text-primary hover:bg-panel"
                >
                  Continue this chat
                </button>
              </div>
            </header>
            {transcriptLoading ? (
              <div className="grid flex-1 place-items-center text-sm text-muted">Loading…</div>
            ) : transcriptError ? (
              <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
                Could not load this chat. {transcriptError}
              </div>
            ) : transcript.length === 0 ? (
              <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
                No messages in this chat yet.
              </div>
            ) : (
              <MessageList
                messages={transcript}
                streamingId={null}
                onArtifactChipClick={onArtifactChipClick}
              />
            )}
          </>
        ) : (
          <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
            Select a chat to preview it.
          </div>
        )}
      </div>
      {paneVisible && (
        <ArtifactsPane
          key={selectedChatId}
          artifacts={artifacts}
          onCollapse={onTogglePane}
          jumpToTitle={jumpToTitle}
        />
      )}
    </div>
  )
}
