import { useEffect, useState } from 'react'
import mermaid from 'mermaid'

// securityLevel: 'strict' guards against script/tag injection via node labels
// — mermaid's parser treats the diagram text as a declarative graph
// description either way, never executable code, so no iframe sandbox is
// needed here unlike ArtifactFrame (design spec §3).
mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'dark' })

let renderCount = 0

interface Props {
  content: string
}

/** Renders mermaid diagram text directly to SVG. A parse/render error shows a fallback with the raw source — never a blank pane. */
export function MermaidDiagram({ content }: Props): React.JSX.Element {
  const [svg, setSvg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setSvg(null)
      setError(null)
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
    <div className="h-full w-full overflow-auto p-4">
      <div
        className="flex min-h-full min-w-full items-center justify-center"
        // svg is mermaid's own trusted render output (securityLevel: 'strict'),
        // not raw model/user-controlled markup — safe to inject directly.
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  )
}
