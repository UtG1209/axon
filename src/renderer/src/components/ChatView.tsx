import { useCallback, useEffect, useRef, useState } from 'react'
import {
  api,
  CAVEMAN_SOURCE_URL,
  modelLabel,
  type Chat,
  type Message,
  type Section
} from '../lib/api'
import { AddContextModal } from './AddContextModal'
import { ArtifactsPane } from './artifacts/ArtifactsPane'
import { Composer } from './Composer'
import { deriveArtifacts } from '../lib/extractArtifacts'
import { MessageList } from './MessageList'
import { ModelPicker } from './ModelPicker'

interface Props {
  /** null = a chat that has not been created yet */
  chatId: number | null
  /** row for chatId once the sidebar has caught up; may lag by one refresh */
  chat: Chat | null
  /** the section this chat view is scoped to — supplies the default model and id for chat:create */
  section: Section
  /** every section, for the "+ Add context" picker's cross-section chat list */
  allSections: Section[]
  onChatCreated: (id: number) => void
  refreshChats: () => Promise<void>
}

/** Draft key for the not-yet-created chat. Real chat ids start at 1. */
const NEW_CHAT = 0

/** Refusals from chat:send that persist nothing — the turn must be rolled back. */
const NO_WRITE_ERRORS: Record<string, string> = {
  'no-token': 'No token stored. Add a token before sending.',
  'chat-not-found': 'This chat is no longer available.',
  'section-not-found': "This chat's section no longer exists."
}

export function ChatView({
  chatId,
  chat,
  section,
  allSections,
  onChatCreated,
  refreshChats
}: Props): React.JSX.Element {
  // The transcript is stored with the chat it belongs to, so switching chats
  // derives an empty list instead of needing a state reset inside an effect.
  const [transcript, setTranscript] = useState<{ chatId: number | null; messages: Message[] }>({
    chatId: null,
    messages: []
  })
  const [model, setModel] = useState(section.defaultModel)
  const [caveman, setCaveman] = useState<
    | { status: 'loading' }
    | { status: 'busy' }
    | { status: 'off' }
    | { status: 'on'; skillId: number }
  >({ status: 'loading' })
  const [addContextOpen, setAddContextOpen] = useState(false)
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  /** chatId -> id of the assistant message receiving deltas (negative until adopted) */
  const [streaming, setStreaming] = useState<Record<number, number>>({})
  const [errors, setErrors] = useState<Record<number, string>>({})
  const [busyHint, setBusyHint] = useState(false)
  /** chatId -> true once the user has explicitly collapsed the pane for that chat */
  const [paneCollapsed, setPaneCollapsed] = useState<Record<number, boolean>>({})
  const [jumpToTitle, setJumpToTitle] = useState<{ title: string; requestId: number } | null>(null)

  // Set when this view creates a chat, so the load effect does not race the
  // optimistic messages by re-reading an empty table.
  const skipLoadRef = useRef<number | null>(null)
  const tempIdRef = useRef(-1)
  const lastUserTextRef = useRef<Record<number, string>>({})
  const busyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /**
   * chatId -> id of the placeholder assistant row the CURRENT turn created.
   * A turn that errors before its first delta leaves its placeholder in the
   * transcript, so "the last negative-id assistant row" is not a safe target:
   * adoption must name the exact row this turn is responsible for.
   */
  const placeholderRef = useRef<Record<number, number>>({})
  /** Bumped on every artifact-chip click so a repeat click of the same title still forces a jump (see onArtifactChipClick). */
  const jumpRequestIdRef = useRef(0)
  /**
   * Held across the chat:create round-trip. Without it two fast Enters on a
   * fresh chat both see chatId === null and create two chats.
   */
  const sendingRef = useRef(false)

  const draftKey = chatId ?? NEW_CHAT
  const draft = drafts[draftKey] ?? ''
  const streamingId = chatId !== null ? (streaming[chatId] ?? null) : null
  const isStreaming = streamingId !== null
  const error = chatId !== null ? (errors[chatId] ?? null) : null
  const messages = transcript.chatId === chatId ? transcript.messages : []
  const loading = chatId !== null && transcript.chatId !== chatId
  const artifacts = deriveArtifacts(messages)
  const paneVisible = artifacts.length > 0 && !(chatId !== null && paneCollapsed[chatId])

  const setDraft = useCallback(
    (v: string) => setDrafts((d) => ({ ...d, [draftKey]: v })),
    [draftKey]
  )

  /** Update the transcript of a specific chat; a stale target is a no-op. */
  const updateMessages = useCallback((cid: number, fn: (prev: Message[]) => Message[]) => {
    setTranscript((t) => (t.chatId === cid ? { chatId: cid, messages: fn(t.messages) } : t))
  }, [])

  // --- transcript loading -------------------------------------------------
  useEffect(() => {
    if (chatId === null || skipLoadRef.current === chatId) {
      skipLoadRef.current = null
      return
    }
    let alive = true
    api.chatMessages(chatId).then((ms: Message[]) => {
      if (alive) setTranscript({ chatId, messages: ms })
    })
    return () => {
      alive = false
    }
  }, [chatId])

  // --- caveman toggle: reflects this section's current attachment state ---
  useEffect(() => {
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      setCaveman({ status: 'loading' })
      try {
        const skills = await api.skillListForSection(section.id)
        if (!alive) return
        const found = skills.find((s) => s.sourceUrl === CAVEMAN_SOURCE_URL)
        setCaveman(found ? { status: 'on', skillId: found.id } : { status: 'off' })
      } catch {
        if (alive) setCaveman({ status: 'off' })
      }
    })
    return () => {
      alive = false
    }
  }, [section.id])

  const onToggleCaveman = useCallback(async () => {
    if (caveman.status === 'loading' || caveman.status === 'busy') return
    const previous = caveman
    setCaveman({ status: 'busy' })
    try {
      if (previous.status === 'on') {
        await api.skillDetach(section.id, previous.skillId)
        setCaveman({ status: 'off' })
      } else {
        // skillInstall dedupes by sourceUrl — if caveman is already installed
        // for a different section, this resolves instantly with that same
        // row instead of re-downloading (same behavior Section Builder's
        // own skill-add flow already relies on).
        const skill = await api.skillInstall({ name: 'caveman', sourceUrl: CAVEMAN_SOURCE_URL })
        if (skill.status !== 'installed') {
          setCaveman({ status: 'off' })
          return
        }
        const res = await api.skillAttach(section.id, skill.id)
        setCaveman(res.ok ? { status: 'on', skillId: skill.id } : { status: 'off' })
      }
    } catch (e: unknown) {
      // ipcRenderer.invoke rejects on any main-process throw (GOTCHAS.md) —
      // fall back to the pre-toggle state rather than leaving the button
      // stuck on 'busy' forever.
      console.error('caveman toggle failed', e)
      setCaveman(previous)
    }
  }, [caveman, section.id])

  // --- stream subscriptions (registered once) ------------------------------
  useEffect(() => {
    const offDelta = api.onDelta(({ chatId: cid, messageId, text }) => {
      // Track the real message id as soon as main assigns one.
      setStreaming((s) => (s[cid] === messageId ? s : { ...s, [cid]: messageId }))
      const placeholder = placeholderRef.current[cid] ?? null
      updateMessages(cid, (prev) => appendDelta(prev, cid, messageId, text, placeholder))
      // Adopted (or already keyed by the real id): the placeholder is spent.
      delete placeholderRef.current[cid]
    })

    const offDone = api.onDone(({ chatId: cid, messageId, content }) => {
      setStreaming((s) => {
        if (!(cid in s)) return s
        const next = { ...s }
        delete next[cid]
        return next
      })
      const placeholder = placeholderRef.current[cid] ?? null
      updateMessages(cid, (prev) => settleMessage(prev, cid, messageId, content, placeholder))
      delete placeholderRef.current[cid]
      void refreshChats()
    })

    const offError = api.onError(({ chatId: cid, message }) => {
      // The partial assistant text is already persisted; leave it on screen.
      setStreaming((s) => {
        if (!(cid in s)) return s
        const next = { ...s }
        delete next[cid]
        return next
      })
      setErrors((e) => ({ ...e, [cid]: message }))
      void refreshChats()
    })

    return () => {
      offDelta()
      offDone()
      offError()
    }
  }, [refreshChats, updateMessages])

  useEffect(() => {
    return () => {
      if (busyTimerRef.current) clearTimeout(busyTimerRef.current)
    }
  }, [])

  const flashBusy = useCallback(() => {
    setBusyHint(true)
    if (busyTimerRef.current) clearTimeout(busyTimerRef.current)
    busyTimerRef.current = setTimeout(() => setBusyHint(false), 2600)
  }, [])

  // --- sending ------------------------------------------------------------
  const send = useCallback(
    async (text: string, keepDraft: boolean) => {
      const body = text.trim()
      if (!body) return

      // Everything up to and including the chatSend call is a critical section:
      // chat:create is a round-trip, and a second Enter inside it would create a
      // second chat. The guard is a ref so it takes effect synchronously, and it
      // is released before the turn is awaited so other chats stay sendable.
      if (sendingRef.current) {
        flashBusy()
        return
      }
      sendingRef.current = true

      const started = await (async () => {
        try {
          let targetId: number
          if (chatId === null) {
            const created = await api.chatCreate(model, section.id)
            targetId = created.id as number
            skipLoadRef.current = targetId
            onChatCreated(targetId)
            void refreshChats()
          } else {
            targetId = chatId
          }

          if (streaming[targetId] !== undefined) {
            flashBusy()
            return null
          }

          const userTemp = tempIdRef.current--
          const assistantTemp = tempIdRef.current--
          const now = new Date().toISOString()
          lastUserTextRef.current[targetId] = body
          placeholderRef.current[targetId] = assistantTemp

          setErrors((e) => {
            if (!(targetId in e)) return e
            const next = { ...e }
            delete next[targetId]
            return next
          })
          // Seeds the transcript when this send is what created the chat.
          setTranscript((t) => ({
            chatId: targetId,
            messages: [
              ...(t.chatId === targetId ? t.messages : []),
              { id: userTemp, chatId: targetId, role: 'user', content: body, createdAt: now },
              {
                id: assistantTemp,
                chatId: targetId,
                role: 'assistant',
                content: '',
                createdAt: now
              }
            ]
          }))
          setStreaming((s) => ({ ...s, [targetId]: assistantTemp }))
          if (!keepDraft) setDrafts((d) => ({ ...d, [targetId]: '', [NEW_CHAT]: '' }))

          // Fire the list refresh without awaiting the turn: main writes the user
          // message and the derived title synchronously before it starts streaming,
          // and IPC preserves the order these two invokes were issued in.
          const turn = api.chatSend({ chatId: targetId, text: body })
          void refreshChats()
          return { targetId, userTemp, assistantTemp, turn }
        } finally {
          sendingRef.current = false
        }
      })()

      if (!started) return
      const { targetId, userTemp, assistantTemp, turn } = started
      const res = await turn
      if (res.ok) return

      const reason = res.error ?? 'Send failed.'
      if (reason === 'busy' || reason in NO_WRITE_ERRORS) {
        // Nothing was persisted: undo the optimistic turn and give the text back.
        updateMessages(targetId, (prev) =>
          prev.filter((m) => m.id !== userTemp && m.id !== assistantTemp)
        )
        delete placeholderRef.current[targetId]
        setStreaming((s) => {
          const next = { ...s }
          delete next[targetId]
          return next
        })
        setDrafts((d) => ({ ...d, [targetId]: d[targetId] ? d[targetId] : body }))
        if (reason === 'busy') flashBusy()
        else setErrors((e) => ({ ...e, [targetId]: NO_WRITE_ERRORS[reason] }))
        return
      }
      // Real failure: chat:error already set the banner and kept the partial.
      setErrors((e) => ({ ...e, [targetId]: e[targetId] ?? reason }))
    },
    [chatId, model, streaming, onChatCreated, refreshChats, flashBusy, updateMessages]
  )

  const onSubmit = useCallback(() => {
    if (isStreaming) {
      flashBusy()
      return
    }
    void send(draft, false)
  }, [draft, isStreaming, send, flashBusy])

  const onRetry = useCallback(() => {
    if (chatId === null) return
    const text = lastUserTextRef.current[chatId]
    if (!text) return
    setErrors((e) => {
      const next = { ...e }
      delete next[chatId]
      return next
    })
    void send(text, true)
  }, [chatId, send])

  const dismissError = useCallback(() => {
    if (chatId === null) return
    setErrors((e) => {
      const next = { ...e }
      delete next[chatId]
      return next
    })
  }, [chatId])

  // Toggles the pane's collapsed state for the active chat. Reused both by the
  // pane's own "✕" and the header "Artifacts (N)" button — the "✕" is only
  // ever rendered/clickable while the pane is visible (i.e. not collapsed), so
  // toggling from "visible" always collapses there, preserving its old
  // always-collapse behavior.
  const onCollapsePane = useCallback(() => {
    if (chatId === null) return
    setPaneCollapsed((c) => ({ ...c, [chatId]: !(c[chatId] ?? false) }))
  }, [chatId])

  const onArtifactChipClick = useCallback(
    (title: string) => {
      if (chatId === null) return
      setPaneCollapsed((c) => ({ ...c, [chatId]: false }))
      jumpRequestIdRef.current += 1
      setJumpToTitle({ title, requestId: jumpRequestIdRef.current })
    },
    [chatId]
  )

  const unstarted = chatId === null || (!loading && messages.length === 0)
  // The model is fixed the moment the chat row exists, so the picker is offered
  // only while there is no chat yet — an empty existing chat already has one.
  const showPicker = chatId === null
  const activeModel = chat?.model ?? model

  return (
    <div className="flex h-screen min-w-0 flex-1">
      <main className="flex h-screen min-w-0 flex-1 flex-col bg-surface">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-8">
          <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4">
            <h1 className="truncate font-display text-base font-medium tracking-tight text-primary">
              {chat?.title ?? 'New chat'}
            </h1>
            <div className="flex shrink-0 items-center gap-4">
              <span className="font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
                {modelLabel(activeModel)}
              </span>
              {caveman.status !== 'loading' && (
                <button
                  type="button"
                  onClick={() => void onToggleCaveman()}
                  disabled={caveman.status === 'busy'}
                  title="Toggle terse (caveman) replies for this section"
                  className={`font-display text-2xs font-medium uppercase tracking-[0.14em] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    caveman.status === 'on' ? 'text-accent' : 'text-muted hover:text-primary'
                  }`}
                >
                  Caveman {caveman.status === 'on' ? 'On' : 'Off'}
                </button>
              )}
              {artifacts.length > 0 && (
                <button
                  type="button"
                  onClick={onCollapsePane}
                  className="font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted hover:text-primary"
                >
                  Artifacts ({artifacts.length})
                </button>
              )}
            </div>
          </div>
        </header>

        {loading ? (
          <div className="grid flex-1 place-items-center text-sm text-muted">Loading chat…</div>
        ) : unstarted ? (
          <div className="grid flex-1 place-items-center px-8">
            <div className="axon-rise max-w-sm text-center">
              <div className="mx-auto mb-4 flex h-px w-16 items-center justify-center bg-line">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              </div>
              <p className="font-display text-lg font-medium tracking-tight text-primary">
                Start a conversation
              </p>
              <p className="mt-1.5 text-sm text-muted">
                {showPicker
                  ? 'Pick a model, then type below. The model is fixed once the chat starts.'
                  : `This chat runs on ${modelLabel(activeModel)}. Type below to start it.`}
              </p>
            </div>
          </div>
        ) : (
          <MessageList
            messages={messages}
            streamingId={streamingId}
            onArtifactChipClick={onArtifactChipClick}
          />
        )}

        <Composer
          value={draft}
          onChange={setDraft}
          onSubmit={onSubmit}
          streaming={isStreaming}
          busyHint={busyHint}
          error={error}
          onRetry={onRetry}
          onDismissError={dismissError}
          leading={
            showPicker ? (
              <>
                <ModelPicker value={model} onChange={setModel} disabled={isStreaming} />
                <button
                  type="button"
                  onClick={() => setAddContextOpen(true)}
                  className="font-display text-sm text-muted hover:text-primary"
                >
                  + Add context
                </button>
              </>
            ) : undefined
          }
        />
        {addContextOpen && (
          <AddContextModal
            sections={allSections}
            onClose={() => setAddContextOpen(false)}
            onInsert={(block) => setDraft(draft + block)}
          />
        )}
      </main>
      {paneVisible && (
        <ArtifactsPane
          key={chatId}
          artifacts={artifacts}
          onCollapse={onCollapsePane}
          jumpToTitle={jumpToTitle}
        />
      )}
    </div>
  )
}

/**
 * Append streamed text, adopting this turn's placeholder on the first delta.
 * `placeholderId` names the exact row the current turn created — an abandoned
 * placeholder from an earlier failed turn must never be adopted.
 */
function appendDelta(
  prev: Message[],
  chatId: number,
  messageId: number,
  text: string,
  placeholderId: number | null
): Message[] {
  const idx = prev.findIndex((m) => m.id === messageId)
  if (idx !== -1) {
    const next = prev.slice()
    next[idx] = { ...next[idx], content: next[idx].content + text }
    return next
  }
  const pending = placeholderId === null ? -1 : prev.findIndex((m) => m.id === placeholderId)
  if (pending !== -1) {
    const next = prev.slice()
    next[pending] = { ...next[pending], id: messageId, content: next[pending].content + text }
    return next
  }
  return [
    ...prev,
    {
      id: messageId,
      chatId,
      role: 'assistant',
      content: text,
      createdAt: new Date().toISOString()
    }
  ]
}

/** Replace the streamed text with the authoritative final content. */
function settleMessage(
  prev: Message[],
  chatId: number,
  messageId: number,
  content: string,
  placeholderId: number | null
): Message[] {
  const idx = prev.findIndex((m) => m.id === messageId)
  if (idx !== -1) {
    const next = prev.slice()
    next[idx] = { ...next[idx], content }
    return next
  }
  const pending = placeholderId === null ? -1 : prev.findIndex((m) => m.id === placeholderId)
  if (pending !== -1) {
    const next = prev.slice()
    next[pending] = { ...next[pending], id: messageId, content }
    return next
  }
  return [
    ...prev,
    { id: messageId, chatId, role: 'assistant', content, createdAt: new Date().toISOString() }
  ]
}
