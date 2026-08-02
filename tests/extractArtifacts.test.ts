import { describe, it, expect } from 'vitest'
import { extractArtifacts, deriveArtifacts } from '../src/renderer/src/lib/extractArtifacts'

describe('extractArtifacts', () => {
  it('extracts a single html fence, titled "HTML 1"', () => {
    const md = 'Here is a page:\n```html\n<p>hi</p>\n```\nDone.'
    expect(extractArtifacts(md)).toEqual([{ kind: 'html', title: 'HTML 1', content: '<p>hi</p>' }])
  })

  it('extracts multiple fences of mixed kinds in document order, numbering sequentially', () => {
    const md = ['```mermaid', 'graph TD; A-->B;', '```', 'some text', '```svg', '<svg></svg>', '```'].join(
      '\n'
    )
    expect(extractArtifacts(md)).toEqual([
      { kind: 'mermaid', title: 'Diagram 1', content: 'graph TD; A-->B;' },
      { kind: 'svg', title: 'SVG 2', content: '<svg></svg>' }
    ])
  })

  it('continues numbering from startIndex, for artifacts already counted earlier in the chat', () => {
    const md = '```html\n<b>x</b>\n```'
    expect(extractArtifacts(md, 3)).toEqual([{ kind: 'html', title: 'HTML 4', content: '<b>x</b>' }])
  })

  it('is case-insensitive on the fence language tag', () => {
    expect(extractArtifacts('```HTML\n<b>x</b>\n```')).toEqual([
      { kind: 'html', title: 'HTML 1', content: '<b>x</b>' }
    ])
  })

  it('ignores fences in other languages', () => {
    expect(extractArtifacts('```python\nprint(1)\n```')).toEqual([])
  })

  it('ignores an empty or whitespace-only fenced block', () => {
    expect(extractArtifacts('```html\n   \n```')).toEqual([])
  })

  it('returns nothing for markdown with no fences', () => {
    expect(extractArtifacts('just plain text')).toEqual([])
  })

  it('returns nothing for an unterminated fence (no closing ```)', () => {
    expect(extractArtifacts('```html\n<p>unfinished')).toEqual([])
  })

  it('does not leak match state across calls (global regex lastIndex)', () => {
    const md = '```html\n<p>a</p>\n```'
    expect(extractArtifacts(md)).toEqual(extractArtifacts(md))
  })
})

describe('deriveArtifacts', () => {
  it('derives artifacts only from assistant messages, in message order, with chat-wide sequential titles', () => {
    const messages = [
      { role: 'user', content: '```html\n<p>ignored, user turn</p>\n```' },
      { role: 'assistant', content: '```mermaid\ngraph TD; A-->B;\n```' },
      { role: 'user', content: 'ok' },
      { role: 'assistant', content: 'no artifact here, then:\n```svg\n<svg/>\n```' }
    ]
    expect(deriveArtifacts(messages)).toEqual([
      { kind: 'mermaid', title: 'Diagram 1', content: 'graph TD; A-->B;' },
      { kind: 'svg', title: 'SVG 2', content: '<svg/>' }
    ])
  })

  it('returns an empty list for messages with no artifacts', () => {
    expect(deriveArtifacts([{ role: 'assistant', content: 'just text' }])).toEqual([])
  })

  it('returns an empty list for no messages', () => {
    expect(deriveArtifacts([])).toEqual([])
  })
})
