import { useEffect, useState } from 'react'
import { api, type Chat } from './api'

/**
 * Fetches every chat across every section, once, on mount.
 * Shared by HistoryScreen and AddContextModal, which both need the full
 * cross-section chat list to group by section / search by title.
 */
export function useAllChats(): { chats: Chat[]; loading: boolean; error: string | null } {
  const [chats, setChats] = useState<Chat[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    api
      .chatList()
      .then((list) => {
        if (!alive) return
        setChats(list)
        setLoading(false)
      })
      .catch((e: unknown) => {
        if (!alive) return
        setError(e instanceof Error ? e.message : 'Could not load chats.')
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  return { chats, loading, error }
}
