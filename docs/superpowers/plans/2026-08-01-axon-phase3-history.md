# Axon Phase 3 — History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A History screen (browse every chat across every section, read-only transcript preview, jump back into it) and "+ Add context" in the composer (pull a past chat's transcript into a new chat's first message).

**Architecture:** Renderer-only — `store.listChats()` (no `sectionId` arg) already returns every chat across every section, and `store.getMessages()` already returns full transcripts, so nothing in `src/main/` or `src/preload/` changes. Two new pure helper modules (chat grouping/filtering, transcript formatting) back two new screens (`HistoryScreen`, `AddContextModal`) that both consume the same grouping logic. `App.tsx` gains a `historyOpen` mode that swaps the sidebar+chat-view pair for `HistoryScreen`; `ChatView.tsx` gains an "+ Add context" control alongside the existing `ModelPicker`.

**Tech Stack:** Same as Phases 1-2 (React 18, Tailwind CSS, TypeScript). No new dependencies.

## Global Constraints

- Project root: `~/cursor/axon`. Phase 3 of the existing app — no new scaffold.
- **No git commits without the user's explicit approval** (standing user rule). At every commit checkpoint: stop, ask the user, commit only on "yes".
- Design spec for this phase: `docs/superpowers/specs/2026-08-01-axon-phase3-history-design.md`. Parent product spec: `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§4 screens 2 & 5, §11 phase 3).
- Current renderer code being extended: `src/renderer/src/App.tsx`, `src/renderer/src/components/ChatSidebar.tsx`, `src/renderer/src/components/ChatView.tsx`, `src/renderer/src/lib/api.ts`. Read each as it currently stands before touching it — Phase 2 shipped a fix wave after its own plan was written, so the real files have diverged slightly from any earlier plan text (e.g. `ChatView`'s `NO_WRITE_ERRORS` now includes `'section-not-found'`, `SectionBuilder` has a post-creation `createdSection`/retry state). This plan's diffs are written against the actual current files.
- **Test policy for this phase, narrower than "no renderer tests":** the two new files in `src/renderer/src/lib/` (`chatGrouping.ts`, `formatContext.ts`) are pure, DOM-free functions — they get real Vitest coverage in `tests/`, same as `src/main/toolPolicy.ts` did in Phase 2, because nothing about testing them requires a DOM/testing-library setup this project doesn't have. The new *components* (`HistoryScreen.tsx`, `AddContextModal.tsx`) and the modified ones (`App.tsx`, `ChatSidebar.tsx`, `ChatView.tsx`) get no automated tests — matches Phase 1/2 precedent (design spec §10: UI verified manually).
- Design quality bar (parent spec §12, unchanged): no Inter, no template-card look, every new screen/state ships loading, empty, and error states. Reuse the existing tokens in `theme.css`/`tailwind.config.js` — this phase introduces no new tokens.
- All main-process modules stay untouched this phase — there is nothing to keep Electron-free or dependency-injected here, since nothing in `src/main/` changes.

## File Structure

```
axon/
├── src/renderer/src/
│   ├── lib/
│   │   ├── chatGrouping.ts      CREATE: groupChatsBySection, filterChatsByTitle
│   │   └── formatContext.ts     CREATE: formatContextBlock
│   ├── App.tsx                  MODIFY: historyOpen mode, onContinueChat
│   └── components/
│       ├── ChatSidebar.tsx      MODIFY: onOpenHistory entry point
│       ├── ChatView.tsx         MODIFY: "+ Add context" control + modal wiring
│       ├── HistoryScreen.tsx    CREATE: browse + read-only preview + continue
│       └── AddContextModal.tsx  CREATE: picker, formats + inserts into draft
└── tests/
    ├── chatGrouping.test.ts     CREATE
    └── formatContext.test.ts    CREATE
```

---

### Task 1: Chat grouping and context-formatting helpers

**Files:**
- Create: `src/renderer/src/lib/chatGrouping.ts`, `src/renderer/src/lib/formatContext.ts`
- Test: `tests/chatGrouping.test.ts`, `tests/formatContext.test.ts`

**Interfaces:**
- Consumes: `Chat`, `Section`, `Message` types from `src/renderer/src/lib/api.ts` (already exist, unchanged by this phase).
- Produces (used by Task 2 and Task 3):

```ts
export interface ChatGroup { section: Section; chats: Chat[] }
export function groupChatsBySection(chats: Chat[], sections: Section[]): ChatGroup[]
export function filterChatsByTitle(chats: Chat[], query: string): Chat[]
```

```ts
export function formatContextBlock(title: string, messages: Message[]): string
```

- [ ] **Step 1: Write failing tests**

```ts
// tests/chatGrouping.test.ts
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
```

```ts
// tests/formatContext.test.ts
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
    expect(formatContextBlock('Empty', [])).toBe('--- Context from "Empty" ---\n\n--- end context ---\n\n')
  })
})
```

- [ ] **Step 2: Run to verify fail** — `npm test` → FAIL: `chatGrouping`/`formatContext` modules not found.

- [ ] **Step 3: Implement**

```ts
// src/renderer/src/lib/chatGrouping.ts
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
    .map((section) => ({ section, chats: bySection.get(section.id)! }))
}

/** Case-insensitive substring filter over chat titles. */
export function filterChatsByTitle(chats: Chat[], query: string): Chat[] {
  const q = query.trim().toLowerCase()
  if (!q) return chats
  return chats.filter((c) => c.title.toLowerCase().includes(q))
}
```

```ts
// src/renderer/src/lib/formatContext.ts
import type { Message } from './api'

/** Formats a past chat's transcript as a delimited block for insertion into a draft. */
export function formatContextBlock(title: string, messages: Message[]): string {
  const lines = messages.map((m) => `${m.role}: ${m.content}`)
  return `--- Context from "${title}" ---\n${lines.join('\n')}\n--- end context ---\n\n`
}
```

- [ ] **Step 4: Run to verify pass** — `npm test` → all `chatGrouping`/`formatContext` tests PASS, full suite still green (51 existing + these new ones).
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 2: History screen + sidebar entry point

**Files:**
- Create: `src/renderer/src/components/HistoryScreen.tsx`
- Modify: `src/renderer/src/App.tsx`, `src/renderer/src/components/ChatSidebar.tsx`

**Interfaces:**
- Consumes: `groupChatsBySection`/`filterChatsByTitle` (Task 1), `api.chatList()`/`api.chatMessages()` (existing, unchanged), `MessageList` (existing, already supports a read-only shape via `streamingId={null}` — no changes needed there).
- Produces: `HistoryScreen` props:

```ts
interface HistoryScreenProps {
  sections: Section[]
  onContinueChat: (chat: Chat) => void
  onClose: () => void
}
```

No automated test for this task (renderer component, matches Phase 1/2 precedent) — verified manually in Task 4.

- [ ] **Step 1: Create `HistoryScreen.tsx`**

```tsx
// src/renderer/src/components/HistoryScreen.tsx
import { useEffect, useState } from 'react'
import { api, relativeTime, type Chat, type Message, type Section } from '../lib/api'
import { groupChatsBySection, filterChatsByTitle } from '../lib/chatGrouping'
import { MessageList } from './MessageList'

interface Props {
  sections: Section[]
  onContinueChat: (chat: Chat) => void
  onClose: () => void
}

export function HistoryScreen({ sections, onContinueChat, onClose }: Props): React.JSX.Element {
  const [chats, setChats] = useState<Chat[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [selectedChatId, setSelectedChatId] = useState<number | null>(null)
  const [transcript, setTranscript] = useState<Message[]>([])
  const [transcriptLoading, setTranscriptLoading] = useState(false)

  useEffect(() => {
    let alive = true
    api.chatList().then((list) => {
      if (!alive) return
      setChats(list)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (selectedChatId === null) return
    let alive = true
    setTranscriptLoading(true)
    api.chatMessages(selectedChatId).then((ms) => {
      if (!alive) return
      setTranscript(ms)
      setTranscriptLoading(false)
    })
    return () => {
      alive = false
    }
  }, [selectedChatId])

  const groups = groupChatsBySection(filterChatsByTitle(chats, query), sections)
  const selectedChat = chats.find((c) => c.id === selectedChatId) ?? null

  return (
    <div className="flex h-screen flex-1 bg-surface font-body text-primary">
      <div className="flex w-[320px] shrink-0 flex-col border-r border-line bg-panel">
        <div className="flex items-center justify-between px-5 pb-3 pt-6">
          <h1 className="font-display text-lg font-medium tracking-tight">History</h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="text-sm text-muted hover:text-primary"
          >
            ✕
          </button>
        </div>
        <div className="px-3 pb-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats…"
            className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
          />
        </div>
        <nav aria-label="All chats" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {loading ? (
            <ul className="space-y-1 px-2" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="h-4 rounded bg-line/60" style={{ opacity: 1 - i * 0.3 }} />
              ))}
            </ul>
          ) : groups.length === 0 ? (
            <p className="px-2 pt-1 text-sm text-muted">
              {chats.length === 0 ? 'No chats yet.' : 'No chats match your search.'}
            </p>
          ) : (
            groups.map(({ section, chats: sectionChats }) => (
              <div key={section.id} className="mb-4">
                <h2 className="px-2 pb-1.5 font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
                  {section.name}
                </h2>
                <ul className="space-y-0.5">
                  {sectionChats.map((chat) => {
                    const active = chat.id === selectedChatId
                    return (
                      <li key={chat.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedChatId(chat.id)}
                          aria-current={active ? 'true' : undefined}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-base transition-colors ${
                            active
                              ? 'bg-surface text-primary'
                              : 'text-muted hover:bg-surface/50 hover:text-primary'
                          }`}
                        >
                          <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                          <span className="shrink-0 font-display text-2xs tabular-nums text-muted">
                            {relativeTime(chat.updatedAt)}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))
          )}
        </nav>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        {selectedChat ? (
          <>
            <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-8">
              <h2 className="truncate font-display text-base font-medium tracking-tight text-primary">
                {selectedChat.title}
              </h2>
              <button
                type="button"
                onClick={() => onContinueChat(selectedChat)}
                className="shrink-0 rounded-md border border-line px-3 py-1.5 font-display text-sm text-primary hover:bg-panel"
              >
                Continue this chat
              </button>
            </header>
            {transcriptLoading ? (
              <div className="grid flex-1 place-items-center text-sm text-muted">Loading…</div>
            ) : (
              <MessageList messages={transcript} streamingId={null} />
            )}
          </>
        ) : (
          <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
            Select a chat to preview it.
          </div>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Add the History entry point to `ChatSidebar.tsx`**

```tsx
// src/renderer/src/components/ChatSidebar.tsx — diff
interface Props {
  sections: Section[]
  sectionsLoading: boolean
  activeSectionId: number | null
  onSelectSection: (id: number) => void
  onOpenBuilder: () => void
+  onOpenHistory: () => void
  chats: Chat[]
  chatsLoading: boolean
  activeChatId: number | null
  onSelectChat: (id: number) => void
  onNewChat: () => void
  onDeleteChat: (id: number) => void
}
```

```tsx
export function ChatSidebar({
  sections,
  sectionsLoading,
  activeSectionId,
  onSelectSection,
  onOpenBuilder,
+  onOpenHistory,
  chats,
  chatsLoading,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat
}: Props): React.JSX.Element {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const composing = activeChatId === null

  return (
    <aside className="flex h-screen w-[260px] shrink-0 flex-col border-r border-line bg-panel">
-      <div className="flex items-baseline gap-2 px-5 pb-4 pt-6">
-        <span className="font-display text-lg font-medium tracking-tight">Axon</span>
-        <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
-      </div>
+      <div className="flex items-baseline justify-between gap-2 px-5 pb-4 pt-6">
+        <div className="flex items-baseline gap-2">
+          <span className="font-display text-lg font-medium tracking-tight">Axon</span>
+          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
+        </div>
+        <button
+          type="button"
+          onClick={onOpenHistory}
+          className="font-display text-2xs font-medium uppercase tracking-[0.1em] text-muted hover:text-primary"
+        >
+          History
+        </button>
+      </div>
```

(Everything else in `ChatSidebar.tsx` — the sections list, New Chat button, per-section chat list with delete — is unchanged.)

- [ ] **Step 3: Wire History mode into `App.tsx`**

```tsx
// src/renderer/src/App.tsx — full new content
import { useCallback, useEffect, useState } from 'react'
import { AuthSetup } from './components/AuthSetup'
import { ChatSidebar } from './components/ChatSidebar'
import { ChatView } from './components/ChatView'
import { HistoryScreen } from './components/HistoryScreen'
import { SectionBuilder } from './components/SectionBuilder'
import { api, type Chat, type Section } from './lib/api'

function App(): React.JSX.Element {
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [sections, setSections] = useState<Section[]>([])
  const [sectionsLoading, setSectionsLoading] = useState(true)
  const [activeSectionId, setActiveSectionId] = useState<number | null>(null)
  const [activeChatId, setActiveChatId] = useState<number | null>(null)
  const [chats, setChats] = useState<Chat[]>([])
  const [chatsLoading, setChatsLoading] = useState(true)
  const [builderOpen, setBuilderOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  const refreshSections = useCallback(async (): Promise<Section[]> => {
    const list = await api.sectionList()
    setSections(list)
    setSectionsLoading(false)
    return list
  }, [])

  const refreshChats = useCallback(async (sectionId: number) => {
    setChatsLoading(true)
    const list = await api.chatList(sectionId)
    setChats(list)
    setChatsLoading(false)
  }, [])

  useEffect(() => {
    let alive = true
    api.authStatus().then(async (s) => {
      if (!alive) return
      setAuthed(s.hasToken)
      if (s.hasToken) {
        const list = await refreshSections()
        if (alive && list.length > 0) setActiveSectionId(list[0].id)
      }
    })
    return () => {
      alive = false
    }
  }, [refreshSections])

  useEffect(() => {
    if (activeSectionId === null) return
    let alive = true
    void Promise.resolve().then(async () => {
      if (!alive) return
      await refreshChats(activeSectionId)
    })
    return () => {
      alive = false
    }
  }, [activeSectionId, refreshChats])

  const onAuthed = useCallback(async () => {
    setAuthed(true)
    const list = await refreshSections()
    if (list.length > 0) setActiveSectionId(list[0].id)
  }, [refreshSections])

  const onSectionCreated = useCallback(
    async (section: Section) => {
      await refreshSections()
      setActiveSectionId(section.id)
      setActiveChatId(null)
      setBuilderOpen(false)
    },
    [refreshSections]
  )

  const onDeleteChat = useCallback(
    async (chatId: number) => {
      const res = await api.chatDelete(chatId)
      if (!res.ok) return
      if (activeChatId === chatId) setActiveChatId(null)
      if (activeSectionId !== null) void refreshChats(activeSectionId)
    },
    [activeChatId, activeSectionId, refreshChats]
  )

  const onContinueChat = useCallback((chat: Chat) => {
    setActiveSectionId(chat.sectionId)
    setActiveChatId(chat.id)
    setHistoryOpen(false)
  }, [])

  if (authed === null) {
    return (
      <div className="grid h-screen place-items-center bg-surface">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-xl font-medium tracking-tight text-primary">Axon</span>
          <span className="axon-node-pulse h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        </div>
      </div>
    )
  }

  if (!authed) return <AuthSetup onDone={onAuthed} />

  const activeSection = sections.find((s) => s.id === activeSectionId) ?? null

  return (
    <div className="flex h-screen bg-surface font-body text-primary">
      {historyOpen ? (
        <HistoryScreen
          sections={sections}
          onContinueChat={onContinueChat}
          onClose={() => setHistoryOpen(false)}
        />
      ) : (
        <>
          <ChatSidebar
            sections={sections}
            sectionsLoading={sectionsLoading}
            activeSectionId={activeSectionId}
            onSelectSection={(id) => {
              setActiveSectionId(id)
              setActiveChatId(null)
            }}
            onOpenBuilder={() => setBuilderOpen(true)}
            onOpenHistory={() => setHistoryOpen(true)}
            chats={chats}
            chatsLoading={chatsLoading}
            activeChatId={activeChatId}
            onSelectChat={setActiveChatId}
            onNewChat={() => setActiveChatId(null)}
            onDeleteChat={onDeleteChat}
          />
          {activeSection ? (
            // Remounts on section switch: ChatView keeps per-chat draft/stream state in
            // refs keyed by chat id, and "new chat" drafts are keyed by 0/negative
            // placeholder ids that are only unique within one section's session.
            <ChatView
              key={activeSection.id}
              section={activeSection}
              allSections={sections}
              chatId={activeChatId}
              chat={chats.find((c) => c.id === activeChatId) ?? null}
              onChatCreated={setActiveChatId}
              refreshChats={() => refreshChats(activeSection.id)}
            />
          ) : (
            <div className="grid flex-1 place-items-center px-8 text-center text-sm text-muted">
              {sectionsLoading ? 'Loading…' : 'Create a section to start chatting.'}
            </div>
          )}
        </>
      )}
      {builderOpen && (
        <SectionBuilder onClose={() => setBuilderOpen(false)} onCreated={onSectionCreated} />
      )}
    </div>
  )
}

export default App
```

(`allSections={sections}` on `ChatView` is consumed by Task 3 — `ChatView` doesn't have that prop yet at the end of this task, so `npm run typecheck:web` will show one expected error here, `ChatView` not accepting `allSections`, until Task 3 lands. This mirrors the same kind of intentional one-task lag Phase 2 had between Tasks 7 and 8 — not a defect, don't try to fix `ChatView.tsx` in this task.)

- [ ] **Step 4: Verify** — `npm run typecheck:web` shows exactly one error (`ChatView` missing `allSections` prop, expected, resolved by Task 3). `npm test` still green (no main-process files touched). `npm run lint` — 0 errors in the files this task touched.
- [ ] **Step 5: Checkpoint** — ask user before commit.

---

### Task 3: "+ Add context" picker + Composer wiring

**Files:**
- Create: `src/renderer/src/components/AddContextModal.tsx`
- Modify: `src/renderer/src/components/ChatView.tsx`

**Interfaces:**
- Consumes: `groupChatsBySection`/`filterChatsByTitle`, `formatContextBlock` (Task 1); `allSections` prop added to `ChatView` by Task 2's `App.tsx` change (already passed in, `ChatView` just needs to accept and forward it).
- Produces: `AddContextModal` props:

```ts
interface AddContextModalProps {
  sections: Section[]
  onClose: () => void
  onInsert: (block: string) => void
}
```

No automated test for this task (renderer components) — verified manually in Task 4.

- [ ] **Step 1: Create `AddContextModal.tsx`**

```tsx
// src/renderer/src/components/AddContextModal.tsx
import { useEffect, useState } from 'react'
import { api, relativeTime, type Chat, type Section } from '../lib/api'
import { groupChatsBySection, filterChatsByTitle } from '../lib/chatGrouping'
import { formatContextBlock } from '../lib/formatContext'

interface Props {
  sections: Section[]
  onClose: () => void
  onInsert: (block: string) => void
}

export function AddContextModal({ sections, onClose, onInsert }: Props): React.JSX.Element {
  const [chats, setChats] = useState<Chat[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [inserting, setInserting] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    api.chatList().then((list) => {
      if (!alive) return
      setChats(list)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  async function pick(chat: Chat): Promise<void> {
    setInserting(chat.id)
    const messages = await api.chatMessages(chat.id)
    onInsert(formatContextBlock(chat.title, messages))
    onClose()
  }

  const groups = groupChatsBySection(filterChatsByTitle(chats, query), sections)

  return (
    <div
      className="fixed inset-0 z-10 grid place-items-center bg-surface/80 px-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="axon-rise max-h-[70vh] w-full max-w-md overflow-y-auto rounded-lg border border-line bg-panel p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-medium tracking-tight text-primary">
            Add context
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-sm text-muted hover:text-primary"
          >
            ✕
          </button>
        </div>

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search chats…"
          className="mt-4 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-primary outline-none placeholder:text-muted/50 focus:border-accent/60"
        />

        <div className="mt-3">
          {loading ? (
            <p className="px-1 text-sm text-muted">Loading…</p>
          ) : groups.length === 0 ? (
            <p className="px-1 text-sm text-muted">
              {chats.length === 0 ? 'No past chats yet.' : 'No chats match your search.'}
            </p>
          ) : (
            groups.map(({ section, chats: sectionChats }) => (
              <div key={section.id} className="mb-3">
                <h3 className="px-1 pb-1 font-display text-2xs font-medium uppercase tracking-[0.14em] text-muted">
                  {section.name}
                </h3>
                <ul className="space-y-0.5">
                  {sectionChats.map((chat) => (
                    <li key={chat.id}>
                      <button
                        type="button"
                        onClick={() => void pick(chat)}
                        disabled={inserting !== null}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-base text-primary hover:bg-surface/50 disabled:opacity-50"
                      >
                        <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                        <span className="shrink-0 font-display text-2xs tabular-nums text-muted">
                          {relativeTime(chat.updatedAt)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Wire it into `ChatView.tsx`**

```tsx
// src/renderer/src/components/ChatView.tsx — diff
- import { api, modelLabel, type Chat, type Message, type Section } from '../lib/api'
+ import { api, modelLabel, type Chat, type Message, type Section } from '../lib/api'
+ import { AddContextModal } from './AddContextModal'

interface Props {
  /** null = a chat that has not been created yet */
  chatId: number | null
  /** row for chatId once the sidebar has caught up; may lag by one refresh */
  chat: Chat | null
  /** the section this chat view is scoped to — supplies the default model and id for chat:create */
  section: Section
+  /** every section, for the "+ Add context" picker's cross-section chat list */
+  allSections: Section[]
  onChatCreated: (id: number) => void
  refreshChats: () => Promise<void>
}
```

```tsx
export function ChatView({
  chatId,
  chat,
  section,
+  allSections,
  onChatCreated,
  refreshChats
}: Props): React.JSX.Element {
  const [transcript, setTranscript] = useState<{ chatId: number | null; messages: Message[] }>({
    chatId: null,
    messages: []
  })
  const [model, setModel] = useState(section.defaultModel)
+  const [addContextOpen, setAddContextOpen] = useState(false)
  const [drafts, setDrafts] = useState<Record<number, string>>({})
```

(Everything from `streaming`/`errors`/`busyHint` state down through the `send`/`onSubmit`/`onRetry`/`dismissError` callbacks and the `appendDelta`/`settleMessage` helpers is unchanged — this task only touches the props, the one new piece of state, and the JSX below.)

```tsx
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
-            <ModelPicker value={model} onChange={setModel} disabled={isStreaming} />
+            <>
+              <ModelPicker value={model} onChange={setModel} disabled={isStreaming} />
+              <button
+                type="button"
+                onClick={() => setAddContextOpen(true)}
+                className="font-display text-sm text-muted hover:text-primary"
+              >
+                + Add context
+              </button>
+            </>
          ) : undefined
        }
      />
+      {addContextOpen && (
+        <AddContextModal
+          sections={allSections}
+          onClose={() => setAddContextOpen(false)}
+          onInsert={(block) => setDraft(draft + block)}
+        />
+      )}
    </main>
  )
}
```

(`setDraft(draft + block)` is safe against a stale `draft` closure here: this JSX — and the inline `onInsert` callback it creates — is rebuilt fresh on every render, and `draft` is derived at the top of the component from the current `drafts`/`draftKey` state on that same render, so the closure always captures the draft text as of the render that's currently on screen when the user opens the picker.)

- [ ] **Step 3: Verify** — `npm run typecheck:web` fully clean (zero errors — this was the last piece Task 2 left dangling). `npm run lint` — 0 errors in touched files. `npm test` still green (no main-process files touched).
- [ ] **Step 4: Checkpoint** — ask user before commit.

---

### Task 4: Manual verification + build gate

**Files:** none new.

- [ ] **Step 1: Full test suite** — `npm test` → all green (51 pre-existing + the new `chatGrouping`/`formatContext` tests from Task 1).
- [ ] **Step 2: Build gate** — `npm run build` → zero errors, zero warnings. Fix and re-run until clean.
- [ ] **Step 3: Manual walkthrough** — `npm run dev`:
  - Click "History" in the sidebar header → the sidebar+chat-view area is replaced by the History screen; every existing chat appears, grouped by section, newest-first within each group.
  - Type into the search box → the list narrows to matching titles across all groups; clear it → full list returns.
  - Click a chat → its transcript renders read-only on the right (no composer, no way to type).
  - Click "Continue this chat" → History closes, that chat's section becomes active in the sidebar, and that chat is open and sendable again exactly as before.
  - Click "✕" in History's header → returns to whatever section/chat was active before opening History.
  - Start a brand-new chat (not yet sent) in any section → "+ Add context" appears next to the model picker; send the first message → it disappears (matches `ModelPicker`'s existing pre-send-only behavior).
  - Click "+ Add context" → picker opens with the same grouped/searchable list; pick a chat with some messages → picker closes and the draft now contains the formatted `--- Context from "..." ---` block; edit/trim it, then send — confirm the actual sent message includes whatever's left in the draft.
  - Confirm no regressions in Phase 1/2 flows: create a section, send a message, delete a chat, all still work.
- [ ] **Step 4: Checkpoint** — ask user; if approved, this is the Phase 3 milestone commit.
