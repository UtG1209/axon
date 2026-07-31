import type { AxonApi } from '../../../preload/index'

declare global {
  interface Window {
    axon: AxonApi
  }
}

/** The preload bridge. Every main-process call in the renderer goes through here. */
export const api = window.axon

export interface Chat {
  id: number
  title: string
  model: string
  createdAt: string
  updatedAt: string
}

export interface Message {
  id: number
  chatId: number
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

export interface ModelOption {
  id: string
  label: string
}

/** Fixed per chat at creation — a chat cannot change model afterwards. */
export const MODELS: ModelOption[] = [
  { id: 'claude-opus-5', label: 'Opus' },
  { id: 'claude-sonnet-5', label: 'Sonnet' },
  { id: 'claude-haiku-4-5-20251001', label: 'Haiku' }
]

export const DEFAULT_MODEL = 'claude-sonnet-5'

export function modelLabel(id: string): string {
  return MODELS.find((m) => m.id === id)?.label ?? id
}

/** SQLite stores `datetime('now')` — UTC without a zone marker. */
function parseUtc(ts: string): number {
  const iso = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z'
  return new Date(iso).getTime()
}

/** Compact relative time for sidebar rows: now, 4m, 3h, 2d, then a date. */
export function relativeTime(ts: string, now: number = Date.now()): string {
  const then = parseUtc(ts)
  if (Number.isNaN(then)) return ''
  const secs = Math.max(0, Math.round((now - then) / 1000))
  if (secs < 45) return 'now'
  const mins = Math.round(secs / 60)
  if (mins < 60) return `${Math.max(1, mins)}m`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d`
  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
