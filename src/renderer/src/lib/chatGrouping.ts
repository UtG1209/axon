import type { Chat, Section } from './api'

export interface ChatGroup {
  section: Section
  chats: Chat[]
}

/** Groups chats by section, in section sortOrder, omitting sections with no chats. */
export function groupChatsBySection(chats: Chat[], sections: Section[]): ChatGroup[] {
  const bySection = new Map<number, Chat[]>()
  for (const chat of chats) {
    const list = bySection.get(chat.sectionId)
    if (list) list.push(chat)
    else bySection.set(chat.sectionId, [chat])
  }
  return sections
    .filter((s) => bySection.has(s.id))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((section) => ({ section, chats: bySection.get(section.id)! }))
}

/** Case-insensitive substring filter over chat titles. */
export function filterChatsByTitle(chats: Chat[], query: string): Chat[] {
  const q = query.trim().toLowerCase()
  if (!q) return chats
  return chats.filter((c) => c.title.toLowerCase().includes(q))
}
