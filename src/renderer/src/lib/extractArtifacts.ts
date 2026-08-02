export type ArtifactKind = 'html' | 'svg' | 'mermaid'

export interface ExtractedArtifact {
  kind: ArtifactKind
  title: string
  content: string
}

export const ARTIFACT_KIND_LABELS: Record<ArtifactKind, string> = {
  html: 'HTML',
  svg: 'SVG',
  mermaid: 'Diagram'
}

/** Fence languages routed to the artifacts pane instead of a code block — shared with MessageList's code renderer so the two never drift. */
export const ARTIFACT_LANGS: ReadonlySet<string> = new Set(['html', 'svg', 'mermaid'])

// This regex is stricter than MessageList's chip-trigger check (which relies
// on rehype/remark's own fence parsing + a `/language-(\w+)/` match on the
// resulting className): it requires the fence opener's info string to be
// exactly the language word, nothing else, immediately followed by a
// newline. A fence like ` ```html foo\n` would still get a clickable chip in
// the transcript (rehype tolerates trailing info-string text) but wouldn't
// be counted here, producing a title one number higher than this scans for —
// a real but low-probability divergence, mitigated by agent.ts's system
// prompt instructing the model to always emit fences in exactly this form.
const FENCE_RE = /```(\w+)\r?\n([\s\S]*?)```/g

/**
 * Scans markdown for fenced code blocks tagged html/svg/mermaid and returns
 * them as artifacts. `startIndex` is the count of artifacts already extracted
 * earlier in the same chat, so titles stay sequential across the whole chat
 * (not just this one message) — callers with multi-message context should use
 * `deriveArtifacts` instead of calling this directly with a hand-tracked count.
 */
export function extractArtifacts(markdown: string, startIndex = 0): ExtractedArtifact[] {
  const results: ExtractedArtifact[] = []
  let n = startIndex
  // Reset lastIndex explicitly: FENCE_RE is a module-level `g`-flagged regex,
  // and RegExp.exec mutates lastIndex on the object itself — without this, a
  // second call in the same tick would silently resume from the first call's
  // end position instead of scanning from the start.
  FENCE_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = FENCE_RE.exec(markdown)) !== null) {
    const lang = match[1].toLowerCase()
    if (!ARTIFACT_LANGS.has(lang)) continue
    const content = match[2].trim()
    if (!content) continue
    const kind = lang as ArtifactKind
    n += 1
    results.push({ kind, title: `${ARTIFACT_KIND_LABELS[kind]} ${n}`, content })
  }
  return results
}

/**
 * Derives every artifact across a chat's messages, in order, with chat-wide
 * sequential titles. Shared by ChatView (derived from live/loaded transcript
 * state) and HistoryScreen (derived from a loaded read-only transcript) so
 * both render identically without a separate persisted read path.
 */
export function deriveArtifacts(
  messages: { role: string; content: string }[]
): ExtractedArtifact[] {
  const all: ExtractedArtifact[] = []
  for (const m of messages) {
    if (m.role !== 'assistant') continue
    const found = extractArtifacts(m.content, all.length)
    all.push(...found)
  }
  return all
}
