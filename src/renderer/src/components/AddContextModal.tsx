import { useState } from 'react'
import { api, relativeTime, type Chat, type Section } from '../lib/api'
import { groupChatsBySection, filterChatsByTitle } from '../lib/chatGrouping'
import { formatContextBlock } from '../lib/formatContext'
import { useAllChats } from '../lib/useAllChats'

interface Props {
  sections: Section[]
  onClose: () => void
  onInsert: (block: string) => void
}

export function AddContextModal({ sections, onClose, onInsert }: Props): React.JSX.Element {
  const { chats, loading, error } = useAllChats()
  const [query, setQuery] = useState('')
  const [inserting, setInserting] = useState<number | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)

  async function pick(chat: Chat): Promise<void> {
    setInserting(chat.id)
    setPickError(null)
    try {
      const messages = await api.chatMessages(chat.id)
      onInsert(formatContextBlock(chat.title, messages))
      onClose()
    } catch (e) {
      setPickError(e instanceof Error ? e.message : 'Could not add this chat as context.')
    } finally {
      setInserting(null)
    }
  }

  const groups = groupChatsBySection(filterChatsByTitle(chats, query), sections)

  return (
    <div
      className="fixed inset-0 z-10 grid place-items-center bg-surface/80 px-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="axon-rise max-h-[70vh] w-full max-w-md overflow-y-auto rounded-lg border border-line bg-panel p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-medium tracking-tight text-primary">
            Add context
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-sm text-muted hover:text-primary"
          >
            ✕
          </button>
        </div>

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search chats…"
          className="mt-4 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
        />

        {pickError && <p className="mt-2 px-1 text-sm text-muted">{pickError}</p>}

        <div className="mt-3">
          {loading ? (
            <p className="px-1 text-sm text-muted">Loading…</p>
          ) : error ? (
            <p className="px-1 text-sm text-muted">Could not load chats. {error}</p>
          ) : groups.length === 0 ? (
            <p className="px-1 text-sm text-muted">
              {chats.length === 0 ? 'No past chats yet.' : 'No chats match your search.'}
            </p>
          ) : (
            groups.map(({ section, chats: sectionChats }) => (
              <div key={section.id} className="mb-3">
                <h3 className="px-1 pb-1 font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
                  {section.name}
                </h3>
                <ul className="space-y-0.5">
                  {sectionChats.map((chat) => (
                    <li key={chat.id}>
                      <button
                        type="button"
                        onClick={() => void pick(chat)}
                        disabled={inserting !== null}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-base text-primary hover:bg-surface/50 disabled:opacity-50"
                      >
                        <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                        <span className="shrink-0 font-display text-2xs tabular-nums text-muted">
                          {relativeTime(chat.updatedAt)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
