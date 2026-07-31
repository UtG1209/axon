import { type Chat, modelLabel, relativeTime } from '../lib/api'

interface Props {
  chats: Chat[]
  loading: boolean
  activeChatId: number | null
  onSelect: (id: number) => void
  onNewChat: () => void
}

/**
 * Fixed 260px rail. Presentational — App owns the chat list because both the
 * sidebar and ChatView (which creates chats) need to agree on it.
 */
export function ChatSidebar({
  chats,
  loading,
  activeChatId,
  onSelect,
  onNewChat
}: Props): React.JSX.Element {
  const composing = activeChatId === null

  return (
    <aside className="flex h-screen w-[260px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex items-baseline gap-2 px-5 pb-4 pt-6">
        <span className="font-display text-lg font-medium tracking-tight">Axon</span>
        <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
      </div>

      <div className="px-3">
        <button
          type="button"
          onClick={onNewChat}
          className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-base transition-colors ${
            composing
              ? 'border-accent/25 bg-accent/[0.06] text-primary'
              : 'border-line text-muted hover:bg-surface/60 hover:text-primary'
          }`}
        >
          <span className="font-display text-lg leading-none text-accent" aria-hidden="true">
            +
          </span>
          New chat
        </button>
      </div>

      <nav aria-label="Chats" className="mt-5 min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <h2 className="px-2 pb-2 font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
          Chats
        </h2>

        {loading ? (
          <ul className="space-y-1 px-2" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-4 rounded bg-line/60" style={{ opacity: 1 - i * 0.3 }} />
            ))}
          </ul>
        ) : chats.length === 0 ? (
          <p className="px-2 pt-1 text-sm text-muted">No chats yet — start one.</p>
        ) : (
          <ul className="space-y-0.5">
            {chats.map((chat) => {
              const active = chat.id === activeChatId
              return (
                <li key={chat.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(chat.id)}
                    aria-current={active ? 'true' : undefined}
                    title={`${chat.title} · ${modelLabel(chat.model)}`}
                    className={`group relative flex w-full items-center gap-2 rounded-md py-1.5 pl-3 pr-2 text-left transition-colors ${
                      active ? 'bg-surface text-primary' : 'text-muted hover:bg-surface/50'
                    }`}
                  >
                    {active && (
                      <span
                        className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-accent"
                        aria-hidden="true"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate text-base group-hover:text-primary">
                      {chat.title}
                    </span>
                    <span className="shrink-0 font-display text-2xs tabular-nums text-muted">
                      {relativeTime(chat.updatedAt)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </nav>
    </aside>
  )
}
