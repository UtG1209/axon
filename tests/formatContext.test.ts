import { describe, it, expect } from 'vitest'
import { formatContextBlock } from '../src/renderer/src/lib/formatContext'
import type { Message } from '../src/renderer/src/lib/api'

function msg(id: number, role: 'user' | 'assistant', content: string): Message {
  return { id, chatId: 1, role, content, createdAt: '2026-08-01 00:00:00' }
}

describe('formatContextBlock', () => {
  it('wraps the transcript in delimiters with role-prefixed lines and a trailing blank line', () => {
    const block = formatContextBlock('Trip planning', [
      msg(1, 'user', 'Where should I go?'),
      msg(2, 'assistant', 'Japan in spring.')
    ])
    expect(block).toBe(
      '--- Context from "Trip planning" ---\n' +
        'user: Where should I go?\n' +
        'assistant: Japan in spring.\n' +
        '--- end context ---\n\n'
    )
  })

  it('handles an empty transcript', () => {
    expect(formatContextBlock('Empty', [])).toBe(
      '--- Context from "Empty" ---\n\n--- end context ---\n\n'
    )
  })
})
