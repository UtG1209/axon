import { describe, it, expect } from 'vitest'
import { groupChatsBySection, filterChatsByTitle } from '../src/renderer/src/lib/chatGrouping'
import type { Chat, Section } from '../src/renderer/src/lib/api'

function chat(id: number, sectionId: number, title: string): Chat {
  return {
    id,
    sectionId,
    title,
    model: 'claude-sonnet-5',
    createdAt: '2026-08-01 00:00:00',
    updatedAt: '2026-08-01 00:00:00'
  }
}

function section(id: number, name: string, sortOrder: number): Section {
  return {
    id,
    slug: name.toLowerCase(),
    name,
    icon: '',
    color: '#000',
    toolPolicy: { readFiles: false, writeFiles: false, runCode: false, web: false },
    extraStartupPrompt: '',
    defaultModel: 'claude-sonnet-5',
    sortOrder,
    createdAt: '2026-08-01 00:00:00'
  }
}

describe('groupChatsBySection', () => {
  it('groups chats under their section, ordered by section sortOrder, preserving chat order within a group', () => {
    const sections = [section(2, 'B', 1), section(1, 'A', 0), section(3, 'Empty', 2)]
    const chats = [chat(10, 1, 'hi'), chat(11, 2, 'hey'), chat(12, 1, 'yo')]
    const groups = groupChatsBySection(chats, sections)
    expect(groups.map((g) => g.section.name)).toEqual(['A', 'B'])
    expect(groups[0].chats.map((c) => c.id)).toEqual([10, 12])
    expect(groups[1].chats.map((c) => c.id)).toEqual([11])
  })

  it('omits sections with no chats entirely', () => {
    const sections = [section(1, 'A', 0), section(2, 'B', 1)]
    const groups = groupChatsBySection([chat(10, 1, 'hi')], sections)
    expect(groups.map((g) => g.section.name)).toEqual(['A'])
  })

  it('returns no groups when there are no chats', () => {
    expect(groupChatsBySection([], [section(1, 'A', 0)])).toEqual([])
  })
})

describe('filterChatsByTitle', () => {
  it('filters case-insensitively by substring', () => {
    const chats = [chat(1, 1, 'Trip planning'), chat(2, 1, 'Recipe ideas')]
    expect(filterChatsByTitle(chats, 'trip').map((c) => c.id)).toEqual([1])
  })

  it('returns everything for an empty or whitespace-only query', () => {
    const chats = [chat(1, 1, 'a'), chat(2, 1, 'b')]
    expect(filterChatsByTitle(chats, '  ')).toEqual(chats)
  })

  it('returns nothing when no title matches', () => {
    expect(filterChatsByTitle([chat(1, 1, 'a')], 'zzz')).toEqual([])
  })
})
