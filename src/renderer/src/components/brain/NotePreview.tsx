// src/renderer/src/components/brain/NotePreview.tsx
import { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import 'highlight.js/styles/github-dark.css'
import { api } from '../../lib/api'

interface Props {
  path: string
  onClose: () => void
}

/** Right-side slide-over rendering a vault note's raw markdown in-app — no "open in Obsidian" (design spec §6: the user doesn't have Obsidian installed, and staying in-app is simpler regardless). */
export function NotePreview({ path, onClose }: Props): React.JSX.Element {
  const [content, setContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setLoading(true)
      setError(null)
      setContent(null)
      try {
        const text = await api.brainReadNote(path)
        if (!alive) return
        if (text === null) setError('This note could not be found.')
        else setContent(text)
      } catch (e) {
        if (!alive) return
        setError(e instanceof Error ? e.message : 'Could not load this note.')
      } finally {
        if (alive) setLoading(false)
      }
    })
    return () => {
      alive = false
    }
  }, [path])

  return (
    <aside className="flex h-screen w-[480px] shrink-0 flex-col border-l border-line bg-panel">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-5">
        <span className="font-display text-sm font-medium text-primary">Note preview</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close note preview"
          className="text-sm text-muted hover:text-primary"
        >
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {loading ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : error ? (
          <p className="text-sm text-muted">{error}</p>
        ) : (
          <div className="selectable axon-prose text-sm text-primary">
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
              {content ?? ''}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </aside>
  )
}
