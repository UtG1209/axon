import { useEffect, useState } from 'react'
import type { ExtractedArtifact } from '../../lib/extractArtifacts'
import { ArtifactFrame } from './ArtifactFrame'
import { MermaidDiagram } from './MermaidDiagram'

interface Props {
  artifacts: ExtractedArtifact[]
  onCollapse: () => void
  /** Set by the parent (with a fresh requestId) each time a transcript chip is clicked, so the pane jumps to that artifact even if it's already the selected one — see ChatView/HistoryScreen's chip-click wiring. */
  jumpToTitle?: { title: string; requestId: number } | null
}

/**
 * Second panel in chat view: a tab strip over every artifact extracted so far
 * in this chat, plus the active one's live rendering. The caller must mount
 * this with `key={chatId}` (see ChatView/HistoryScreen) — its own selection
 * state is per-chat, and titles are only unique within one chat (Task 1), so
 * without a remount-on-chat-switch a stale selectedTitle from a previous chat
 * could coincidentally match an unrelated artifact in the newly opened one.
 */
export function ArtifactsPane({ artifacts, onCollapse, jumpToTitle }: Props): React.JSX.Element {
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null)
  // Falls back to the newest artifact whenever selectedTitle is unset or no
  // longer matches anything — e.g. right after this chat's first artifact
  // appears mid-stream, with nothing manually picked yet.
  const active =
    artifacts.find((a) => a.title === selectedTitle) ?? artifacts[artifacts.length - 1] ?? null

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fully synchronous, no async work anywhere in this effect (unlike the App.tsx-style cases in this codebase that wrap an async boundary) — deferring via Promise.resolve().then() would only add a microtask for no benefit, exactly the same reasoning as MessageList.tsx's existing disable-commented effect.
    if (jumpToTitle) setSelectedTitle(jumpToTitle.title)
  }, [jumpToTitle])

  return (
    <aside className="flex h-screen w-[480px] shrink-0 flex-col border-l border-line bg-panel">
      <div className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-line px-3">
        {artifacts.map((a) => (
          <button
            key={a.title}
            type="button"
            onClick={() => setSelectedTitle(a.title)}
            aria-current={a.title === active?.title ? 'true' : undefined}
            className={`shrink-0 rounded-md px-2.5 py-1.5 font-display text-sm transition-colors ${
              a.title === active?.title
                ? 'bg-surface text-primary'
                : 'text-muted hover:bg-surface/50 hover:text-primary'
            }`}
          >
            {a.title}
          </button>
        ))}
        <button
          type="button"
          onClick={onCollapse}
          aria-label="Collapse artifacts pane"
          className="ml-auto shrink-0 text-sm text-muted hover:text-primary"
        >
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {active === null ? (
          <div className="grid h-full place-items-center text-sm text-muted">
            No artifact selected.
          </div>
        ) : active.kind === 'mermaid' ? (
          <MermaidDiagram content={active.content} />
        ) : (
          <ArtifactFrame kind={active.kind} content={active.content} />
        )}
      </div>
    </aside>
  )
}
