# Axon — Phase 3: History — Design Spec

**Date:** 2026-08-01
**Status:** Approved design, ready for implementation plan
**Parent spec:** `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§4 screens 2 & 5, §11 phase 3)

## 1. What This Phase Delivers

Two related capabilities from the parent spec: a **History** screen (browse every
chat across every section, read-only transcript preview, jump back into it) and
**"+ Add context"** in the composer (pull a past chat's transcript into a new
chat's first message). Phase 2's per-section nested chat list in the sidebar is
**not replaced** — it stays as the fast, in-section way to continue a recent
chat. History is an additional, cross-section browsing screen layered on top.

## 2. No Backend Changes

Both features are read views over data the store already exposes:

- `store.listChats()` (no `sectionId` argument) already returns every chat
  across every section, newest-first — this is History's data source.
- `store.getMessages(chatId)` already returns a full transcript — this backs
  both History's read-only preview and the "+ Add context" picker's transcript
  formatting.
- The renderer already holds the full `sections` array in `App.tsx` state, so
  grouping chats by section name for display is a local lookup, not a new
  join or IPC call.

No new `Store` methods, no new IPC channels, no new preload bridge methods.
This phase is renderer-only — the existing test suite (main-process: store,
toolPolicy, agent, skillManager, ipc) needs no new coverage; nothing on the
main-process side changes.

## 3. History Screen

**Entry point.** A small "History" link/icon in the sidebar header, next to the
Axon wordmark — always visible, one click from anywhere.

**Layout.** Replaces the sidebar + chat-view area (same slot `ChatSidebar` +
`ChatView` occupy today) while active — a mode `App.tsx` toggles, not a modal.
Two panes:
- Left: every chat, grouped by section (section name as a heading, chats
  listed newest-first beneath it — same relative-time formatting the sidebar
  already uses), with a search input filtering by chat title across all
  groups (client-side substring filter over the already-loaded chat list — no
  new backend search needed at this scale).
- Right: the selected chat's transcript, rendered via the existing
  `MessageList` component in its already-supported read-only shape
  (`streamingId={null}`, no `Composer` alongside it — `MessageList` has no
  send affordance built in, so this needs zero changes to that component).

**Actions.** A "Continue this chat" button above the transcript preview exits
History mode and returns to normal chat view with that chat's section and
chat both made active (mirrors what clicking a chat in the sidebar already
does) — so History is a browsing/finding tool, not a dead end.

**States.** Loading (initial chat-list fetch), empty (no chats anywhere yet —
unreachable in practice since the Uncategorized section always exists, but
still a real state to design for per the design bar), a selected-group with
no chats (shouldn't happen since we only render groups that have chats, but
guard it), and "no transcript selected yet" (right pane's default state
before any chat is picked).

## 4. "+ Add context"

**Where.** A new control in `Composer`, shown only when `showPicker` is true
in `ChatView` (i.e. only for a chat that hasn't sent its first message yet —
the same lifecycle `ModelPicker` already uses, for the same reason: once a
chat exists, its content is what it is, there's no "add context" that makes
sense mid-conversation). Rendered alongside `ModelPicker` in the composer's
leading slot.

**Picker.** Clicking "+ Add context" opens a small modal (visual family
matches `SectionBuilder`'s dialog) listing every chat grouped by section
(same data/grouping as History — a shared list-building helper, not
duplicated logic) with the same title-search filter. No transcript preview
inside the picker — just pick a chat by title/section/time.

**Injection mechanic.** Picking a chat closes the picker and inserts a
clearly-delimited, formatted block into the composer's current draft text:

```
--- Context from "<chat title>" ---
<role>: <content>
<role>: <content>
...
--- end context ---

```

(a blank line after, cursor left ready for the user's actual message). This
is plain draft-text manipulation — no new SDK option, no hidden system
prompt, nothing invisible. The user sees exactly what's being sent because
it's the same text they'd have typed themselves, and can edit or delete any
part of it before hitting send. This was chosen over a hidden
`systemPrompt`-based injection specifically for transparency: the chat's own
SQLite transcript then shows exactly what context the model had, with no
discrepancy between "what's stored" and "what was actually sent."

**Multiple contexts.** Adding a second past chat while one is already staged
in the draft simply appends another delimited block — no dedup, no limit for
v1 (YAGNI: nothing in the spec asks for this, and the draft textarea is
already user-editable if it gets unwieldy).

## 5. Testing

No automated tests for renderer components in this project (matches Phase 1
and Phase 2 precedent — design spec §10, "UI/feature testing done manually").
Verification is manual: `npm run typecheck`/`npm run lint`/`npm run build`
staying clean, plus the existing main-process suite staying green untouched
(no main-process files are modified in this phase).

## 6. Error Handling

- History's chat-list fetch reuses `api.chatList()`, which cannot itself
  fail in a way the renderer needs to handle beyond the existing
  loading-then-populated pattern already used elsewhere (`App.tsx`'s
  `refreshChats`) — no new error states to design.
- If a chat selected in History or the Add-context picker has since been
  deleted within the same session (the only way to reach this — single-window
  app, no external mutation), `api.chatMessages(deletedId)` returns `[]` (a
  SQL query against a missing id yields no rows, not an error) — the
  transcript pane simply renders its existing empty-transcript state. This
  needs no new error handling, just confirming the empty state already reads
  sensibly for "no messages" rather than assuming a chat is mid-composition.
