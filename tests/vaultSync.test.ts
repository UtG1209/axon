import { describe, it, expect } from 'vitest'
import { embedArtifactsInMessage, formatVaultNote } from '../src/main/vaultSync'

describe('embedArtifactsInMessage', () => {
  it('replaces an html fence with a Visuals embed link and returns the artifact with a fileName', () => {
    const { text, artifacts } = embedArtifactsInMessage(
      'Here:\n```html\n<p>hi</p>\n```\nDone.',
      'my-chat',
      0
    )
    expect(text).toBe('Here:\n![[Visuals/my-chat-html-1.html]]\nDone.')
    expect(artifacts).toEqual([
      { kind: 'html', title: 'HTML 1', content: '<p>hi</p>', fileName: 'my-chat-html-1.html' }
    ])
  })

  it('replaces an svg fence the same way, with a .svg filename', () => {
    const { text, artifacts } = embedArtifactsInMessage('```svg\n<svg></svg>\n```', 'my-chat', 0)
    expect(text).toBe('![[Visuals/my-chat-svg-1.svg]]')
    expect(artifacts[0].fileName).toBe('my-chat-svg-1.svg')
  })

  it('leaves a mermaid fence exactly as-is (Obsidian renders it natively) and reports no fileName', () => {
    const md = 'A diagram:\n```mermaid\ngraph TD; A-->B;\n```\nEnd.'
    const { text, artifacts } = embedArtifactsInMessage(md, 'my-chat', 0)
    expect(text).toBe(md)
    expect(artifacts).toEqual([
      { kind: 'mermaid', title: 'Diagram 1', content: 'graph TD; A-->B;', fileName: null }
    ])
  })

  it('numbers multiple fences sequentially starting from startIndex', () => {
    const md = '```html\n<p>a</p>\n```\n```mermaid\ngraph TD; A-->B;\n```'
    const { artifacts } = embedArtifactsInMessage(md, 'my-chat', 3)
    expect(artifacts.map((a) => a.title)).toEqual(['HTML 4', 'Diagram 5'])
    expect(artifacts[0].fileName).toBe('my-chat-html-4.html')
  })

  it('leaves non-artifact fences and plain text untouched', () => {
    const md = 'Some ```python\nprint(1)\n``` code and text.'
    const { text, artifacts } = embedArtifactsInMessage(md, 'my-chat', 0)
    expect(text).toBe(md)
    expect(artifacts).toEqual([])
  })
})

describe('formatVaultNote', () => {
  it('includes frontmatter, title, transcript, and a Topics section when topics exist', () => {
    const note = formatVaultNote({
      sectionName: 'Deep Research',
      chatTitle: 'Some Chat',
      model: 'claude-sonnet-5',
      createdAt: '2026-08-02 10:00:00',
      messageBlocks: ['**You:** hi', '**Axon:** hello'],
      topics: ['transformers', 'attention']
    })
    expect(note).toBe(
      '---\n' +
        'section: Deep Research\n' +
        'date: 2026-08-02\n' +
        'model: claude-sonnet-5\n' +
        'tags: [transformers, attention]\n' +
        '---\n\n' +
        '# Some Chat\n\n' +
        '**You:** hi\n\n**Axon:** hello\n\n' +
        '## Topics\n\n' +
        '[[transformers]] [[attention]]\n'
    )
  })

  it('omits the tags frontmatter line and the Topics section entirely when there are no topics', () => {
    const note = formatVaultNote({
      sectionName: 'Uncategorized',
      chatTitle: 'hi',
      model: 'claude-haiku-4-5-20251001',
      createdAt: '2026-08-02 10:00:00',
      messageBlocks: ['**You:** hi', '**Axon:** hello'],
      topics: []
    })
    expect(note).toBe(
      '---\n' +
        'section: Uncategorized\n' +
        'date: 2026-08-02\n' +
        'model: claude-haiku-4-5-20251001\n' +
        '---\n\n' +
        '# hi\n\n' +
        '**You:** hi\n\n**Axon:** hello\n'
    )
  })
})
