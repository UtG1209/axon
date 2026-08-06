import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseVaultNotes, buildGraph, type ParsedNote } from '../src/main/vaultGraph'

function freshVaultPath(): string {
  return join(mkdtempSync(join(tmpdir(), 'axon-vaultgraph-')), 'AssistantVault')
}

function writeNote(vaultPath: string, relPath: string, content: string): void {
  const abs = join(vaultPath, relPath)
  mkdirSync(join(abs, '..'), { recursive: true })
  writeFileSync(abs, content)
}

const NOTE_A =
  '---\n' +
  'section: Deep Research\n' +
  'date: 2026-08-04\n' +
  'model: claude-sonnet-5\n' +
  'tags: [Transformers, Attention]\n' +
  '---\n\n' +
  '# Note A\n\n' +
  '**You:** hi\n\n' +
  '**Axon:** discussing [[Transformers]] and [[Attention]]. See ![[Visuals/note-a-html-1.html]] ' +
  'and the full writeup ![[PDFs/Generated/note-a-summary.pdf]]\n\n' +
  '## Topics\n\n' +
  '[[Transformers]] [[Attention]]\n'

describe('parseVaultNotes', () => {
  it('extracts title, section, deduped topics, visual embeds, and PDF embeds from a real note', async () => {
    const vaultPath = freshVaultPath()
    writeNote(vaultPath, 'Notes/deep-research/note-a.md', NOTE_A)
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(skipped).toBe(0)
    expect(notes).toEqual([
      {
        path: 'Notes/deep-research/note-a.md',
        sectionName: 'Deep Research',
        title: 'Note A',
        body: notes[0].body, // assembled below — assert its shape via topics/visuals instead
        topics: ['Transformers', 'Attention'],
        visuals: ['note-a-html-1.html'],
        pdfs: ['note-a-summary.pdf']
      }
    ])
    expect(notes[0].body).toContain('discussing [[Transformers]]')
  })

  it('dedupes a PDF embedded more than once in the same note body', async () => {
    const vaultPath = freshVaultPath()
    writeNote(
      vaultPath,
      'Notes/a/dup-pdf.md',
      '---\nsection: A\ndate: 2026-08-04\nmodel: claude-sonnet-5\n---\n\n' +
        '# Note With Repeated PDF\n\n' +
        '**Axon:** here it is ![[PDFs/Generated/report.pdf]], and again for reference ' +
        '![[PDFs/Generated/report.pdf]]\n'
    )
    const { notes } = await parseVaultNotes(vaultPath)
    expect(notes[0].pdfs).toEqual(['report.pdf'])
  })

  it('scans Notes/ recursively across section subdirectories', async () => {
    const vaultPath = freshVaultPath()
    writeNote(vaultPath, 'Notes/deep-research/a.md', NOTE_A)
    writeNote(
      vaultPath,
      'Notes/uncategorized/b.md',
      '---\nsection: Uncategorized\ndate: 2026-08-04\nmodel: claude-haiku-4-5-20251001\n---\n\n# Note B\n\nplain text, no topics\n'
    )
    const { notes } = await parseVaultNotes(vaultPath)
    expect(notes.map((n) => n.path).sort()).toEqual([
      'Notes/deep-research/a.md',
      'Notes/uncategorized/b.md'
    ])
    expect(notes.find((n) => n.path === 'Notes/uncategorized/b.md')?.topics).toEqual([])
  })

  it('skips a file with no frontmatter delimiters instead of throwing', async () => {
    const vaultPath = freshVaultPath()
    writeNote(vaultPath, 'Notes/a/broken.md', 'Not a real note, just some text.')
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(notes).toEqual([])
    expect(skipped).toBe(1)
  })

  it('skips a file with frontmatter but no title heading instead of throwing', async () => {
    const vaultPath = freshVaultPath()
    writeNote(vaultPath, 'Notes/a/no-title.md', '---\nsection: A\n---\n\nJust some body text.\n')
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(notes).toEqual([])
    expect(skipped).toBe(1)
  })

  it('returns zero notes, not an error, when the Notes directory does not exist yet', async () => {
    const vaultPath = freshVaultPath() // never created on disk at all
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(notes).toEqual([])
    expect(skipped).toBe(0)
  })

  it('does not extract an unterminated [[ (no closing ]]) as a topic', async () => {
    const vaultPath = freshVaultPath()
    writeNote(
      vaultPath,
      'Notes/a/array-syntax.md',
      '---\nsection: A\ndate: 2026-08-04\nmodel: claude-sonnet-5\n---\n\n' +
        '# Note About Arrays\n\n' +
        '**You:** how do I index a[[i] in this language?\n'
    )
    const { notes, skipped } = await parseVaultNotes(vaultPath)
    expect(skipped).toBe(0)
    expect(notes[0].topics).toEqual([])
  })
})

describe('buildGraph', () => {
  const noteA: ParsedNote = {
    path: 'Notes/a/note-a.md',
    sectionName: 'A',
    title: 'Note A',
    body: '',
    topics: ['Transformers'],
    visuals: ['note-a-html-1.html'],
    pdfs: ['note-a-summary.pdf']
  }
  const noteB: ParsedNote = {
    path: 'Notes/a/note-b.md',
    sectionName: 'A',
    title: 'Note B',
    body: '',
    topics: ['Transformers', 'Attention'],
    visuals: [],
    pdfs: ['note-a-summary.pdf']
  }

  it('creates one node per note, one deduped node per distinct topic/visual/pdf, and edges from notes to them', () => {
    const graph = buildGraph([noteA, noteB])
    const ids = graph.nodes.map((n) => n.id).sort()
    expect(ids).toEqual([
      'note:Notes/a/note-a.md',
      'note:Notes/a/note-b.md',
      'pdf:note-a-summary.pdf',
      'topic:Attention',
      'topic:Transformers',
      'visual:note-a-html-1.html'
    ])
    expect(graph.nodes.find((n) => n.id === 'topic:Transformers')?.type).toBe('topic')
    expect(graph.nodes.find((n) => n.id === 'pdf:note-a-summary.pdf')?.type).toBe('pdf')
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        { source: 'note:Notes/a/note-a.md', target: 'topic:Transformers' },
        { source: 'note:Notes/a/note-a.md', target: 'visual:note-a-html-1.html' },
        { source: 'note:Notes/a/note-a.md', target: 'pdf:note-a-summary.pdf' },
        { source: 'note:Notes/a/note-b.md', target: 'topic:Transformers' },
        { source: 'note:Notes/a/note-b.md', target: 'topic:Attention' },
        { source: 'note:Notes/a/note-b.md', target: 'pdf:note-a-summary.pdf' }
      ])
    )
    // Transformers is shared: exactly one topic node, two edges into it.
    expect(graph.edges.filter((e) => e.target === 'topic:Transformers')).toHaveLength(2)
    // Same PDF referenced by both notes: exactly one pdf node, two edges into it.
    expect(graph.nodes.filter((n) => n.id === 'pdf:note-a-summary.pdf')).toHaveLength(1)
    expect(graph.edges.filter((e) => e.target === 'pdf:note-a-summary.pdf')).toHaveLength(2)
  })

  it('returns an empty graph for an empty note list', () => {
    expect(buildGraph([])).toEqual({ nodes: [], edges: [] })
  })
})
