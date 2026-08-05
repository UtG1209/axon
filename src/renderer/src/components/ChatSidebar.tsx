import { useCallback, useEffect, useRef, useState } from 'react'
import { type Chat, type Section, modelLabel, relativeTime } from '../lib/api'
import { api } from '../lib/api'

interface Props {
  sections: Section[]
  sectionsLoading: boolean
  activeSectionId: number | null
  onSelectSection: (id: number) => void
  onOpenBuilder: () => void
  onOpenHistory: () => void
  onOpenBrain: () => void
  chats: Chat[]
  chatsLoading: boolean
  activeChatId: number | null
  onSelectChat: (id: number) => void
  onNewChat: () => void
  onDeleteChat: (id: number) => void
}

/**
 * Fixed 260px rail, two levels: a sections list up top, and the active
 * section's chat list beneath it (nested, not a separate History screen —
 * History doesn't ship until Phase 3).
 */
export function ChatSidebar({
  sections,
  sectionsLoading,
  activeSectionId,
  onSelectSection,
  onOpenBuilder,
  onOpenHistory,
  onOpenBrain,
  chats,
  chatsLoading,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat
}: Props): React.JSX.Element {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [syncState, setSyncState] = useState<
    | { status: 'idle' }
    | { status: 'syncing'; completed: number; total: number }
    | { status: 'done'; synced: number; skipped: number; failedCount: number }
  >({ status: 'idle' })
  const composing = activeChatId === null
  // Mirrors ChatView.tsx's busyTimerRef/flashBusy pattern — the "done" state
  // is a transient confirmation, not a permanent label; without this it was
  // reported to stay "Synced to vault" forever until the next manual click.
  const syncResultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (syncResultTimerRef.current) clearTimeout(syncResultTimerRef.current)
    }
  }, [])

  useEffect(() => {
    return api.onVaultSyncProgress(({ completed, total }) => {
      setSyncState({ status: 'syncing', completed, total })
    })
  }, [])

  const onSyncToVault = useCallback(() => {
    if (syncResultTimerRef.current) clearTimeout(syncResultTimerRef.current)
    setSyncState({ status: 'syncing', completed: 0, total: 0 })
    void api
      .vaultSync()
      .then((result) => {
        setSyncState({
          status: 'done',
          synced: result.synced,
          skipped: result.skipped,
          failedCount: result.failed.length
        })
        syncResultTimerRef.current = setTimeout(() => setSyncState({ status: 'idle' }), 4000)
      })
      .catch((e: unknown) => {
        // ipcRenderer.invoke rejects on any main-process throw (GOTCHAS.md) —
        // without this, a rejection would leave the button stuck disabled on
        // "Syncing…" forever with no way to retry.
        console.error('vault:sync failed', e)
        setSyncState({ status: 'idle' })
      })
  }, [])

  return (
    <aside className="flex h-screen w-[260px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex items-baseline justify-between gap-2 px-5 pb-4 pt-6">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-lg font-medium tracking-tight">Axon</span>
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onSyncToVault}
            disabled={syncState.status === 'syncing'}
            title={
              syncState.status === 'done'
                ? `${syncState.synced} synced, ${syncState.skipped} already up to date${syncState.failedCount > 0 ? `, ${syncState.failedCount} failed` : ''}`
                : undefined
            }
            className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {syncState.status === 'syncing'
              ? syncState.total > 0
                ? `Syncing… (${syncState.completed}/${syncState.total})`
                : 'Syncing…'
              : syncState.status === 'done'
                ? syncState.failedCount > 0
                  ? `Synced (${syncState.failedCount} failed)`
                  : 'Synced to vault'
                : 'Sync to vault'}
          </button>
          <button
            type="button"
            onClick={onOpenHistory}
            className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary"
          >
            History
          </button>
          <button
            type="button"
            onClick={onOpenBrain}
            className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary"
          >
            Brain
          </button>
        </div>
      </div>

      <nav aria-label="Sections" className="shrink-0 px-3">
        <div className="flex items-center justify-between px-2 pb-1.5">
          <h2 className="font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
            Sections
          </h2>
          <button
            type="button"
            onClick={onOpenBuilder}
            aria-label="New section"
            className="font-display text-base leading-none text-accent hover:opacity-80"
          >
            +
          </button>
        </div>

        {sectionsLoading ? (
          <ul className="space-y-1 px-2 pb-2" aria-hidden="true">
            {[0, 1].map((i) => (
              <li key={i} className="h-4 rounded bg-line/60" style={{ opacity: 1 - i * 0.3 }} />
            ))}
          </ul>
        ) : sections.length === 0 ? (
          <p className="px-2 pb-2 text-sm text-muted">No sections yet — create one.</p>
        ) : (
          <ul className="space-y-0.5 pb-2">
            {sections.map((s) => {
              const active = s.id === activeSectionId
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onSelectSection(s.id)}
                    aria-current={active ? 'true' : undefined}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-base transition-colors ${
                      active
                        ? 'bg-surface text-primary'
                        : 'text-muted hover:bg-surface/50 hover:text-primary'
                    }`}
                  >
                    <span className="w-4 shrink-0 text-center" aria-hidden="true">
                      {s.icon || '·'}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </nav>

      <div className="border-t border-line px-3 pt-3">
        <button
          type="button"
          onClick={onNewChat}
          disabled={activeSectionId === null}
          className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-base transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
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

      <nav aria-label="Chats" className="mt-3 min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {chatsLoading ? (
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
              const confirming = confirmDeleteId === chat.id
              return (
                <li key={chat.id}>
                  <div
                    className={`group relative flex w-full items-center gap-2 rounded-md py-1.5 pl-3 pr-2 transition-colors ${active ? 'bg-surface text-primary' : 'text-muted hover:bg-surface/50'}`}
                  >
                    {active && (
                      <span
                        className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-accent"
                        aria-hidden="true"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectChat(chat.id)}
                      aria-current={active ? 'true' : undefined}
                      title={`${chat.title} · ${modelLabel(chat.model)}`}
                      className="min-w-0 flex-1 truncate text-left text-base group-hover:text-primary"
                    >
                      {chat.title}
                    </button>
                    {confirming ? (
                      <span className="flex shrink-0 items-center gap-1.5 font-display text-2xs">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null)
                            onDeleteChat(chat.id)
                          }}
                          className="text-danger hover:opacity-80"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-muted hover:text-primary"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <>
                        <span className="shrink-0 font-display text-2xs tabular-nums text-muted group-hover:hidden">
                          {relativeTime(chat.updatedAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(chat.id)}
                          aria-label="Delete chat"
                          className="hidden shrink-0 text-sm text-muted hover:text-danger group-hover:block"
                        >
                          ✕
                        </button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </nav>
    </aside>
  )
}
