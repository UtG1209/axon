import type { Message } from './api'

/** Formats a past chat's transcript as a delimited block for insertion into a draft. */
export function formatContextBlock(title: string, messages: Message[]): string {
  const lines = messages.map((m) => `${m.role}: ${m.content}`)
  return `--- Context from "${title}" ---\n${lines.join('\n')}\n--- end context ---\n\n`
}
