import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

export interface ParsedNote {
  path: string
  sectionName: string
  title: string
  body: string
  topics: string[]
  visuals: string[]
  pdfs: string[]
}

interface FileRef {
  absPath: string
  relPath: string
}

/** Recursively lists every .md file under `dir`, `relPath` given relative to `vaultPath`. Missing directories yield an empty list, not an error — a vault deleted since app startup is tolerated the same way `vault.ts` already tolerates it (parent spec §9). */
async function listMarkdownFilesRecursive(dir: string, vaultPath: string): Promise<FileRef[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const results: FileRef[] = []
  for (const entry of entries) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...(await listMarkdownFilesRecursive(abs, vaultPath)))
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push({ absPath: abs, relPath: relative(vaultPath, abs) })
    }
  }
  return results
}

/**
 * Splits `---\n...\n---\n` frontmatter from the body, mirroring the exact
 * format vaultSync.ts's formatVaultNote writes. Returns null (caller skips
 * the file) if the file doesn't start with a frontmatter block at all —
 * this project never writes a note without one, but "never crash on a bad
 * file" is cheap general robustness (design spec §2), not manual-edit
 * support.
 */
function splitFrontmatter(
  raw: string
): { frontmatter: Record<string, string>; body: string } | null {
  if (!raw.startsWith('---\n')) return null
  const end = raw.indexOf('\n---\n', 4)
  if (end === -1) return null
  const fmBlock = raw.slice(4, end)
  const body = raw.slice(end + 5)
  const frontmatter: Record<string, string> = {}
  for (const line of fmBlock.split('\n')) {
    const idx = line.indexOf(':')
    if (idx === -1) continue
    frontmatter[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  }
  return { frontmatter, body }
}

// Negative lookbehind excludes `![[Visuals/...]]` embeds (they also contain
// `[[`) from being double-counted as topic wikilinks. `[^\]|#]+` stops at a
// `|` alias or `#` heading-link, matching only the link target itself.
const WIKILINK_RE = /(?<!!)\[\[([^\]|#\n]+)\]\]/g
const EMBED_RE = /!\[\[Visuals\/([^\]]+)\]\]/g
// Mirrors EMBED_RE exactly — a PDF the agent saved to PDFs/Generated/ only
// becomes a graph node/edge if the note body actually embeds it this way
// (matching the Visuals/ convention already established, not a directory
// scan of PDFs/Generated/ itself — every other node type in this graph is
// derived from note content, not bare filesystem listings, and PDFs stay
// consistent with that rather than introducing a second discovery mechanism).
const PDF_EMBED_RE = /!\[\[PDFs\/Generated\/([^\]]+)\]\]/g

function extractWikilinks(body: string): string[] {
  const seen = new Set<string>()
  WIKILINK_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = WIKILINK_RE.exec(body))) seen.add(m[1].trim())
  return [...seen]
}

function extractVisualEmbeds(body: string): string[] {
  const seen = new Set<string>()
  EMBED_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = EMBED_RE.exec(body))) seen.add(m[1].trim())
  return [...seen]
}

function extractPdfEmbeds(body: string): string[] {
  const seen = new Set<string>()
  PDF_EMBED_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = PDF_EMBED_RE.exec(body))) seen.add(m[1].trim())
  return [...seen]
}

/**
 * Parses every note under `<vaultPath>/Notes/**` into a `ParsedNote`. Runs
 * fresh on every call — no caching, no watcher (design spec §2). A file
 * that fails to parse for any reason (missing frontmatter, missing title
 * heading, an unexpected read error) is skipped and counted, never fatal to
 * the rest of the scan (design spec §9).
 */
export async function parseVaultNotes(
  vaultPath: string
): Promise<{ notes: ParsedNote[]; skipped: number }> {
  const files = await listMarkdownFilesRecursive(join(vaultPath, 'Notes'), vaultPath)
  const notes: ParsedNote[] = []
  let skipped = 0
  for (const file of files) {
    try {
      const raw = await readFile(file.absPath, 'utf8')
      const split = splitFrontmatter(raw)
      if (!split) {
        skipped += 1
        continue
      }
      const titleMatch = /^# (.+)$/m.exec(split.body)
      if (!titleMatch) {
        skipped += 1
        continue
      }
      notes.push({
        path: file.relPath,
        sectionName: split.frontmatter.section ?? 'Unknown',
        title: titleMatch[1].trim(),
        body: split.body,
        topics: extractWikilinks(split.body),
        visuals: extractVisualEmbeds(split.body),
        pdfs: extractPdfEmbeds(split.body)
      })
    } catch {
      skipped += 1
    }
  }
  return { notes, skipped }
}

export type NodeType = 'chat-note' | 'topic' | 'visual' | 'pdf'
export interface GraphNode {
  id: string
  type: NodeType
  label: string
  sectionName?: string
}
export interface GraphEdge {
  source: string
  target: string
}
export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/**
 * Builds the node/edge graph from parsed notes. IDs are prefixed by type
 * (`note:`, `topic:`, `visual:`, `pdf:`) so a topic that happens to share
 * text with a chat title, or a visual/PDF filename, can never collide with
 * it. Edges are always chat-note → topic, chat-note → visual, or
 * chat-note → pdf (design spec §4) — never topic-to-topic or similar,
 * since nothing in the current note format produces those relationships.
 */
export function buildGraph(notes: ParsedNote[]): Graph {
  const nodes = new Map<string, GraphNode>()
  const edges: GraphEdge[] = []

  for (const note of notes) {
    const noteId = `note:${note.path}`
    nodes.set(noteId, {
      id: noteId,
      type: 'chat-note',
      label: note.title,
      sectionName: note.sectionName
    })

    for (const topic of note.topics) {
      const topicId = `topic:${topic}`
      if (!nodes.has(topicId)) nodes.set(topicId, { id: topicId, type: 'topic', label: topic })
      edges.push({ source: noteId, target: topicId })
    }

    for (const visual of note.visuals) {
      const visualId = `visual:${visual}`
      if (!nodes.has(visualId)) nodes.set(visualId, { id: visualId, type: 'visual', label: visual })
      edges.push({ source: noteId, target: visualId })
    }

    for (const pdf of note.pdfs) {
      const pdfId = `pdf:${pdf}`
      if (!nodes.has(pdfId)) nodes.set(pdfId, { id: pdfId, type: 'pdf', label: pdf })
      edges.push({ source: noteId, target: pdfId })
    }
  }

  return { nodes: [...nodes.values()], edges }
}
