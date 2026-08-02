import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import 'highlight.js/styles/github-dark.css'
import type { Message } from '../lib/api'
import {
  extractArtifacts,
  ARTIFACT_LANGS,
  ARTIFACT_KIND_LABELS,
  type ArtifactKind
} from '../lib/extractArtifacts'

interface Props {
  messages: Message[]
  /** id of the assistant message currently receiving deltas, if any */
  streamingId: number | null
  /** Called when a transcript chip for an artifact is clicked — the caller (ChatView/HistoryScreen) should un-collapse its pane and select this title. */
  onArtifactChipClick?: (title: string) => void
}

const STICK_THRESHOLD_PX = 48

/**
 * The transcript. Owns its scroll container so it can implement stick-to-bottom:
 * follow new text only while the reader is already at the bottom, so scrolling up
 * to re-read mid-stream is never yanked back.
 */
export function MessageList({
  messages,
  streamingId,
  onArtifactChipClick
}: Props): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)
  const [atBottom, setAtBottom] = useState(true)

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior })
  }, [])

  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const stuck = distance <= STICK_THRESHOLD_PX
    stickRef.current = stuck
    setAtBottom(stuck)
  }, [])

  // Runs on every delta (content changes identity of `messages`).
  useLayoutEffect(() => {
    if (stickRef.current) scrollToBottom()
  }, [messages, scrollToBottom])

  // A newly opened chat always starts pinned to the latest turn. This syncs
  // React to a DOM measurement that only the effect can make (the container has
  // just been re-populated), so the setState is deliberate: without it a reader
  // who had scrolled up in the previous chat keeps a stale "jump to latest".
  const firstId = messages[0]?.id
  useEffect(() => {
    stickRef.current = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
    setAtBottom(true)
    scrollToBottom()
  }, [firstId, scrollToBottom])

  // Prefix-sum of per-message artifact counts, via an accumulator array push
  // (never a `let` reassignment, so this stays compiler-safe). startIndexes[i]
  // is the count of artifacts already extracted earlier in the chat, before
  // message i's own — matching deriveArtifacts' running total exactly.
  const artifactCounts = messages.map((m) =>
    m.role === 'assistant' ? extractArtifacts(m.content).length : 0
  )
  const startIndexes = artifactCounts.reduce<number[]>((acc, _count, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + artifactCounts[i - 1])
    return acc
  }, [])

  return (
    <div className="relative min-h-0 flex-1">
      {/* px-8 sits on the scroll container so the column width matches the composer exactly */}
      <div ref={scrollRef} onScroll={onScroll} className="h-full overflow-y-auto px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 pb-10 pt-8">
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <UserTurn key={m.id} content={m.content} />
            ) : (
              <AssistantTurn
                key={m.id}
                content={m.content}
                streaming={m.id === streamingId}
                startIndex={startIndexes[i]}
                onArtifactChipClick={onArtifactChipClick}
              />
            )
          )}
        </div>
      </div>

      {!atBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel px-3 py-1 font-display text-xs text-muted shadow-lg shadow-black/30 transition-colors hover:text-primary"
        >
          Jump to latest ↓
        </button>
      )}
    </div>
  )
}

function UserTurn({ content }: { content: string }): React.JSX.Element {
  return (
    <div className="flex justify-end">
      <p className="selectable max-w-[85%] whitespace-pre-wrap break-words rounded-lg rounded-br-sm bg-panel px-3.5 py-2.5 text-base text-primary">
        {content}
      </p>
    </div>
  )
}

/**
 * Signature element: every assistant turn hangs off a hairline conductor — the
 * axon. While the turn streams, a signal travels down it and the node pulses.
 *
 * A fenced block tagged html/svg/mermaid renders as a clickable chip pointing
 * to the artifacts pane instead of a code block. This component does not pass
 * along the block's content — ChatView/HistoryScreen derive the pane's actual
 * artifact list independently, straight from raw message content via
 * `deriveArtifacts` (see extractArtifacts.ts), so there is exactly one place
 * that logic lives. The chip's title is computed here from `startIndex` (the
 * count of artifacts before this message, supplied by MessageList) using the
 * same numbering/label scheme as `deriveArtifacts`, so the two never drift.
 */
function AssistantTurn({
  content,
  streaming,
  startIndex,
  onArtifactChipClick
}: {
  content: string
  streaming: boolean
  startIndex: number
  onArtifactChipClick?: (title: string) => void
}): React.JSX.Element {
  // A mutable object (property mutation, never a `let` reassignment — stays
  // compiler-safe) tracking how many artifact fences this render of the
  // markdown tree has seen so far, so each chip's title matches exactly what
  // deriveArtifacts computes for the whole chat.
  const chip = { index: startIndex }
  const components: Components = {
    code({ className, children, ...rest }) {
      const lang = /language-(\w+)/.exec(className ?? '')?.[1]?.toLowerCase()
      if (lang && ARTIFACT_LANGS.has(lang)) {
        chip.index += 1
        const kind = lang as ArtifactKind
        const title = `${ARTIFACT_KIND_LABELS[kind]} ${chip.index}`
        return (
          <button
            type="button"
            onClick={() => onArtifactChipClick?.(title)}
            className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-accent"
          >
            → shown in Artifacts pane
          </button>
        )
      }
      return (
        <code className={className} {...rest}>
          {children}
        </code>
      )
    }
  }
  return (
    // The rail hangs in the gutter so the prose aligns with the composer edge.
    <div className="relative -ml-5 pl-5">
      <div
        className="absolute bottom-1 left-0 top-1.5 w-px overflow-hidden bg-line"
        aria-hidden="true"
      >
        {streaming && (
          <div className="axon-rail-signal h-8 w-px bg-gradient-to-b from-transparent via-accent to-transparent" />
        )}
      </div>
      <span
        className={`absolute left-[-2.5px] top-2 h-1.5 w-1.5 rounded-full ${
          streaming ? 'axon-node-pulse bg-accent' : 'bg-line'
        }`}
        aria-hidden="true"
      />

      <div className="selectable axon-prose text-base text-primary">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeHighlight]}
          components={components}
        >
          {content}
        </ReactMarkdown>
        {streaming && (
          <span
            className="axon-caret ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] bg-accent"
            aria-hidden="true"
          />
        )}
      </div>
      {streaming && content.length === 0 && (
        <span className="sr-only" role="status">
          Responding
        </span>
      )}
    </div>
  )
}
