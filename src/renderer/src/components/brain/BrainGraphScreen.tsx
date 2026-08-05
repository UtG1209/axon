// src/renderer/src/components/brain/BrainGraphScreen.tsx — full replacement of Task 4's version
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph2D from 'react-force-graph-2d'
import { api, type GraphEdge, type GraphNode, type NodeType, type SearchHit } from '../../lib/api'
import { NotePreview } from './NotePreview'

interface Props {
  onClose: () => void
}

type Graph = { nodes: GraphNode[]; edges: GraphEdge[] }

// Canvas 2D drawing colors — not Tailwind/theme.css tokens, since
// ctx.fillStyle cannot resolve CSS custom properties. --accent itself is
// reused only for the highlight ring below (CLAUDE.md hard rule #4 lists
// "active chat node" among --accent's allowed meanings) — no node type is
// permanently colored with it.
const NODE_COLORS: Record<NodeType, string> = {
  'chat-note': '#7dd3fc',
  topic: '#fbbf24',
  visual: '#c4b5fd',
  pdf: '#94a3b8'
}
const ACCENT = '#5eead4'
const TEXT_PRIMARY = '#e6eaf2'
const DIM_ALPHA = 0.15

function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function useContainerSize(): [React.RefObject<HTMLDivElement>, { width: number; height: number }] {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, size]
}

/** The topic node itself plus every chat-note/visual directly connected to it (design spec §7). */
function clusterForTopic(graph: Graph, topicId: string): Set<string> {
  const ids = new Set<string>([topicId])
  for (const e of graph.edges) {
    if (e.source === topicId) ids.add(e.target)
    if (e.target === topicId) ids.add(e.source)
  }
  return ids
}

/**
 * Full-screen force-directed graph of the vault's chat notes, topics, and
 * visuals. Parses fresh from disk every time this screen opens (design spec
 * §2). Search highlights matching note nodes and dims everything else
 * (design spec §6); clicking a topic node or picking one from the list
 * isolates its cluster the same way (design spec §7) — both share one
 * `highlightedIds` state so the dim/highlight visual language never drifts
 * between the two.
 */
export function BrainGraphScreen({ onClose }: Props): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [graph, setGraph] = useState<Graph>({ nodes: [], edges: [] })
  const [notesSkipped, setNotesSkipped] = useState(0)
  const [query, setQuery] = useState('')
  const [searchHits, setSearchHits] = useState<SearchHit[]>([])
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null)
  const [previewPath, setPreviewPath] = useState<string | null>(null)
  const [containerRef, size] = useContainerSize()

  useEffect(() => {
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setLoading(true)
      setError(null)
      try {
        const result = await api.brainGraph()
        if (!alive) return
        setGraph(result.graph)
        setNotesSkipped(result.notesSkipped)
      } catch (e) {
        if (!alive) return
        setError(e instanceof Error ? e.message : 'Could not load the vault graph.')
      } finally {
        if (alive) setLoading(false)
      }
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    let alive = true
    // setSearchHits is called from inside this microtask (not synchronously
    // in the effect body) to satisfy this repo's set-state-in-effect lint
    // rule — same pattern as the graph-loading effect above. Behavior is
    // unchanged: an empty query resets hits, a non-empty one searches.
    void Promise.resolve().then(async () => {
      const trimmed = query.trim()
      if (trimmed.length === 0) {
        if (alive) setSearchHits([])
        return
      }
      try {
        const hits = await api.brainSearch(trimmed)
        if (alive) setSearchHits(hits)
      } catch {
        if (alive) setSearchHits([])
      }
    })
    return () => {
      alive = false
    }
  }, [query])

  const topics = useMemo(
    () =>
      graph.nodes
        .filter((n) => n.type === 'topic')
        .slice()
        .sort((a, b) => a.label.localeCompare(b.label)),
    [graph.nodes]
  )

  const highlightedIds = useMemo(() => {
    if (query.trim().length > 0) return new Set(searchHits.map((h) => `note:${h.path}`))
    if (selectedTopicId) return clusterForTopic(graph, selectedTopicId)
    return null
  }, [query, searchHits, selectedTopicId, graph])

  const onSelectTopic = useCallback((topicId: string) => {
    setQuery('')
    setSelectedTopicId((current) => (current === topicId ? null : topicId))
  }, [])

  const onClearFilter = useCallback(() => {
    setQuery('')
    setSelectedTopicId(null)
  }, [])

  // react-force-graph-2d types callback parameters loosely (the library
  // augments plain data objects with runtime position fields), so callbacks
  // below accept `object` and narrow via a local cast rather than depending
  // on an exact library type-export name (see this plan's Global Constraints).
  const onNodeClick = useCallback(
    (node: object) => {
      const n = node as GraphNode
      if (n.type === 'topic') onSelectTopic(n.id)
      else if (n.type === 'chat-note') setPreviewPath(n.id.slice('note:'.length))
    },
    [onSelectTopic]
  )

  const drawNode = useCallback(
    (node: object, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const n = node as GraphNode & { x?: number; y?: number }
      const highlighted = highlightedIds === null || highlightedIds.has(n.id)
      const baseColor = NODE_COLORS[n.type]
      const radius = n.type === 'chat-note' ? 5 : 3.5
      const x = n.x ?? 0
      const y = n.y ?? 0
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
      ctx.fillStyle = highlighted ? baseColor : withAlpha(baseColor, DIM_ALPHA)
      ctx.fill()
      if (highlighted && highlightedIds !== null) {
        ctx.lineWidth = 1.5 / globalScale
        ctx.strokeStyle = ACCENT
        ctx.stroke()
      }
      if (globalScale > 1.2 || (highlightedIds !== null && highlighted)) {
        const fontSize = 11 / globalScale
        ctx.font = `${fontSize}px IBM Plex Sans, system-ui, sans-serif`
        ctx.fillStyle = highlighted ? TEXT_PRIMARY : withAlpha(TEXT_PRIMARY, DIM_ALPHA)
        ctx.textAlign = 'center'
        ctx.fillText(n.label, x, y + radius + fontSize)
      }
    },
    [highlightedIds]
  )

  const linkColor = useCallback(
    (link: object) => {
      if (highlightedIds === null) return 'rgba(31, 39, 53, 0.8)'
      const l = link as { source: string | { id: string }; target: string | { id: string } }
      const sourceId = typeof l.source === 'string' ? l.source : l.source.id
      const targetId = typeof l.target === 'string' ? l.target : l.target.id
      const active = highlightedIds.has(sourceId) && highlightedIds.has(targetId)
      return active ? 'rgba(94, 234, 212, 0.6)' : 'rgba(31, 39, 53, 0.2)'
    },
    [highlightedIds]
  )

  // react-force-graph-2d (via d3-force) mutates the links array it's given in
  // place, rewriting each link's source/target from a string id into the
  // actual node object. Passing graph.edges directly would corrupt the React
  // state array that clusterForTopic depends on (it does string comparisons
  // against e.source/e.target) and would hand the library a fresh object
  // literal identity on every render, forcing a full simulation re-heat on
  // every keystroke/click. Memoizing a shallow copy keyed on `graph` fixes
  // both: the library only ever mutates copies, and identity is stable
  // across renders that don't change the underlying graph.
  const graphData = useMemo(
    () => ({
      nodes: graph.nodes.map((n) => ({ ...n })),
      links: graph.edges.map((e) => ({ ...e }))
    }),
    [graph]
  )

  return (
    <div className="flex h-screen min-w-0 flex-1 bg-surface font-body text-primary">
      <div className="flex w-[320px] shrink-0 flex-col border-r border-line bg-panel">
        <div className="flex items-center justify-between px-5 pb-3 pt-6">
          <h1 className="font-display text-lg font-medium tracking-tight">Brain</h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close brain graph"
            className="text-sm text-muted hover:text-primary"
          >
            ✕
          </button>
        </div>
        <div className="px-3 pb-3">
          <input
            value={query}
            onChange={(e) => {
              setSelectedTopicId(null)
              setQuery(e.target.value)
            }}
            placeholder="Search notes…"
            className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
          />
        </div>

        {notesSkipped > 0 && (
          // Design spec §9: a malformed note is silently excluded from the
          // graph, not surfaced as a per-file error — this summary count is
          // the only visibility into that, shown only when it's non-zero so
          // the common case (nothing skipped) stays uncluttered.
          <p className="px-5 pb-3 font-display text-2xs text-muted">
            {notesSkipped} file{notesSkipped === 1 ? '' : 's'} skipped (couldn&apos;t be parsed)
          </p>
        )}

        {highlightedIds !== null && (
          <div className="flex items-center justify-between px-5 pb-3">
            <span className="font-display text-2xs uppercase tracking-[0.1em] text-muted">
              {query.trim().length > 0 ? `${searchHits.length} match(es)` : 'Topic cluster'}
            </span>
            <button
              type="button"
              onClick={onClearFilter}
              className="font-display text-2xs uppercase tracking-[0.1em] text-accent hover:opacity-80"
            >
              Clear
            </button>
          </div>
        )}

        {query.trim().length > 0 && (
          <nav aria-label="Search results" className="min-h-0 flex-1 overflow-y-auto px-3">
            {searchHits.length === 0 ? (
              <p className="px-2 pt-1 text-sm text-muted">No matches.</p>
            ) : (
              <ul className="space-y-0.5 pb-3">
                {searchHits.map((hit) => (
                  <li key={hit.path}>
                    <button
                      type="button"
                      onClick={() => setPreviewPath(hit.path)}
                      className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-base text-muted transition-colors hover:bg-surface/50 hover:text-primary"
                    >
                      <span className="min-w-0 flex-1 truncate">{hit.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </nav>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto border-t border-line px-3 pt-3">
          <h2 className="px-2 pb-1.5 font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
            Topics
          </h2>
          {topics.length === 0 ? (
            <p className="px-2 pb-2 text-sm text-muted">No topics yet.</p>
          ) : (
            <ul className="space-y-0.5 pb-4">
              {topics.map((topic) => {
                const active = topic.id === selectedTopicId
                return (
                  <li key={topic.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTopic(topic.id)}
                      aria-current={active ? 'true' : undefined}
                      className={`flex w-full items-center rounded-md px-2 py-1.5 text-left text-base transition-colors ${
                        active
                          ? 'bg-surface text-primary'
                          : 'text-muted hover:bg-surface/50 hover:text-primary'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{topic.label}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      <div ref={containerRef} className="relative min-h-0 min-w-0 flex-1">
        {loading ? (
          <div className="grid h-full place-items-center text-sm text-muted">
            Reading the vault…
          </div>
        ) : error ? (
          <div className="grid h-full place-items-center px-8 text-center text-sm text-muted">
            Could not load the vault graph. {error}
          </div>
        ) : graph.nodes.length === 0 ? (
          <div className="grid h-full place-items-center px-8 text-center text-sm text-muted">
            No notes yet — sync a chat to see it here.
          </div>
        ) : (
          size.width > 0 && (
            <ForceGraph2D
              graphData={graphData}
              width={size.width}
              height={size.height}
              backgroundColor="transparent"
              nodeRelSize={4}
              nodeLabel="label"
              nodeCanvasObject={drawNode}
              linkColor={linkColor}
              onNodeClick={onNodeClick}
              onBackgroundClick={onClearFilter}
            />
          )
        )}
      </div>

      {previewPath && <NotePreview path={previewPath} onClose={() => setPreviewPath(null)} />}
    </div>
  )
}
