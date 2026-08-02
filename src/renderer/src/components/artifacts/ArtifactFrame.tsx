interface Props {
  kind: 'html' | 'svg'
  content: string
}

// No allow-same-origin: this frame can never read window.axon, the app's
// storage, or its parent document, no matter what script the artifact runs.
// default-src 'none' + no http(s) in any -src blocks every network fetch the
// artifact's own markup/script might attempt (design spec §3 — deliberate:
// an artifact that assumes a CDN renders broken, not silently phones home).
const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:"

function wrapHtml(body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>html,body{margin:0;height:100%;}</style></head><body>${body}</body></html>`
}

/** Renders html/svg artifacts in an isolated sandboxed frame — see CSP above. */
export function ArtifactFrame({ kind, content }: Props): React.JSX.Element {
  const doc =
    kind === 'html'
      ? wrapHtml(content)
      : wrapHtml(
          `<div style="display:flex;align-items:center;justify-content:center;height:100%;">${content}</div>`
        )

  return (
    <iframe
      title="Artifact preview"
      srcDoc={doc}
      sandbox="allow-scripts"
      className="h-full w-full border-0 bg-white"
    />
  )
}
