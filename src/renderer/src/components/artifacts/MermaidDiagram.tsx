import { useCallback, useEffect, useRef, useState } from 'react'
import mermaid from 'mermaid'

// securityLevel: 'strict' guards against script/tag injection via node labels
// — mermaid's parser treats the diagram text as a declarative graph
// description either way, never executable code, so no iframe sandbox is
// needed here unlike ArtifactFrame (design spec §3).
mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'dark' })

let renderCount = 0

const MIN_ZOOM = 0.5
const MAX_ZOOM = 4
// Mouse-wheel notches report deltaY in the ~100s; trackpad scroll/pinch
// gestures report much smaller per-frame deltas — this constant gives a
// mouse-wheel notch roughly a 10-15% zoom step and trackpad scroll/pinch a
// smooth continuous one. Chromium reports trackpad pinch-to-zoom as a wheel
// event too (with ctrlKey: true), so it's handled by this same listener
// with no special-casing needed.
const ZOOM_STEP = 0.0015

interface Props {
  content: string
}

/** Renders mermaid diagram text directly to SVG. A parse/render error shows a fallback with the raw source — never a blank pane. */
export function MermaidDiagram({ content }: Props): React.JSX.Element {
  const [svg, setSvg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setSvg(null)
      setError(null)
      setZoom(1)
      const id = `axon-mermaid-${++renderCount}`
      try {
        const result = await mermaid.render(id, content)
        if (alive) setSvg(result.svg)
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Could not render diagram.')
      }
    })
    return () => {
      alive = false
    }
  }, [content])

  // React's onWheel prop is passive by default, so preventDefault() inside
  // it is a silent no-op — without a native listener here, zooming would
  // also scroll the container underneath it on every wheel/pinch event.
  // Depends on [svg] so it (re-)attaches once the real container — not the
  // "Rendering…"/error placeholder — is actually mounted.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z - e.deltaY * ZOOM_STEP)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [svg])

  const resetZoom = useCallback(() => setZoom(1), [])

  if (error) {
    return (
      <div className="p-4 text-sm text-muted">
        <p className="mb-2 text-danger">Couldn&apos;t render diagram.</p>
        <pre className="whitespace-pre-wrap break-words rounded-md border border-line bg-panel p-3 text-xs">
          {content}
        </pre>
      </div>
    )
  }

  if (!svg) {
    return <div className="grid h-full place-items-center text-sm text-muted">Rendering…</div>
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-auto p-4">
      {zoom !== 1 && (
        <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-full border border-line bg-panel/90 px-2 py-0.5 font-display text-2xs text-muted">
          {Math.round(zoom * 100)}%
        </span>
      )}
      <div
        className="flex min-h-full min-w-full items-center justify-center"
        style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}
        onDoubleClick={resetZoom}
        title="Scroll or pinch to zoom, double-click to reset"
        // svg is mermaid's own trusted render output (securityLevel: 'strict'),
        // not raw model/user-controlled markup — safe to inject directly.
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  )
}
