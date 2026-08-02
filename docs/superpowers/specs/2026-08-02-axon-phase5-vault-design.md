# Axon — Phase 5: Vault — Design Spec

**Date:** 2026-08-02
**Status:** Approved design, ready for implementation plan
**Parent spec:** `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§7, §11 phase 5)

## 1. What This Phase Delivers

An Obsidian vault, auto-created on first run, and a "Sync to vault" action that
writes every chat as a wikilinked markdown note plus its artifacts as real
files. The vault is a *projection* of SQLite (parent spec §6): SQLite stays
the source of truth, sync is idempotent and re-runnable, and deleting a chat
in Axon deletes its vault note too.

Out of scope, explicit: PDF export (parent spec §4 screen 3 — tied to the
Learn section, which doesn't exist until Phase 7, so nothing would consume a
generated PDF yet), the brain graph screen (Phase 6), and chat archiving (a
real, separate feature raised during this phase's brainstorm — hiding chats
from the active list without deleting them — deferred to its own design so it
doesn't get bolted onto vault sync).

## 2. Vault Creation

Auto-created at `~/AssistantVault` on app startup if the directory doesn't
already exist — no Settings screen, no path picker (none exists yet in Axon;
adding one for a single fixed default almost nobody would change is scope
nothing in this phase needs). Structure created up front:

```
AssistantVault/
├── .obsidian/       empty — its mere existence is what makes Obsidian
│                    recognize and open the folder as a vault; Obsidian
│                    populates its own contents on first real open
├── Notes/           <Section>/<chat-slug>.md, created per-section as needed
├── Visuals/         html/svg artifact files
└── PDFs/
    └── Generated/   empty — created now so Phase 7's Learn section doesn't
                      need its own directory-creation step
```

`ensureVault(vaultPath)` (new, `src/main/vault.ts`) is idempotent — safe to
call on every app startup, mirrors the existing `ensureSectionWorkspace`
pattern in `skillManager.ts`.

## 3. Storage

Two new columns on `chats`, added via the existing guarded
`PRAGMA table_info`-checked migration pattern (an `ALTER TABLE` on an
existing table, same shape as Phase 2's `chats.section_id` migration):

```sql
ALTER TABLE chats ADD COLUMN vault_synced_at TEXT;
ALTER TABLE chats ADD COLUMN vault_note_path TEXT;
```

`vault_synced_at` (nullable, `NULL` = never synced) is compared against
`updated_at` to decide which chats need re-syncing. `vault_note_path` is the
exact relative path (from the vault root) the note was last written to —
stored so re-sync always overwrites the same file even if some future
feature changes the chat's title, and so delete knows exactly what to remove
without re-deriving a slug that might no longer match.

**Phase 4's `artifacts` table is removed** (`src/main/store.ts`:
`recordArtifacts`; `src/main/ipc.ts`: `artifact:record`; `src/preload/index.ts`:
`artifactRecord`; the `ChatView.tsx` call site that fires it), along with its
one Vitest coverage block. Confirmed unused by two phases in a row — Phase 4
re-derives artifacts from message content for its own rendering
(`deriveArtifacts`), and this phase's export does the same. Removing the
table now (rather than carrying a write path nothing reads) is a `DROP TABLE
IF EXISTS artifacts` in `store.ts`'s schema setup — idempotent via its own
`IF EXISTS`, no `PRAGMA table_info` guard needed (that pattern is only for
`ALTER TABLE ADD COLUMN`, which has no `IF NOT EXISTS` equivalent in SQLite).

## 4. Sync Mechanism

**Entry point.** A "Sync to vault" button in `ChatSidebar.tsx`'s header, next
to the existing "History" link. One click.

**Scope.** Iterates every chat across every section
(`store.listChats()`, no `sectionId` arg — same call `HistoryScreen` already
uses) where `vault_synced_at IS NULL OR updated_at > vault_synced_at`.
Everything else is skipped — re-clicking with nothing changed does no work,
no LLM calls, no file writes.

**Per changed chat:**
1. Load its messages (`store.getMessages`).
2. Run topic extraction: a single, non-streaming one-shot call (new
   `src/main/vaultSync.ts`, using the same `@anthropic-ai/claude-agent-sdk`
   `query()` the chat agent already uses, but on `claude-haiku-4-5-20251001`
   regardless of the chat's own model — this is a short, structured
   extraction task, not a conversation, and doesn't need a capable/expensive
   model) against the transcript, asking for a plain JSON array of
   topics/concepts/papers mentioned. A failure or empty result here is
   non-fatal — the note still syncs with no `## Topics` section rather than
   blocking on it (see §7).
3. Compute the note's stable path: `vault_note_path` if already set (a
   re-sync), else `Notes/<section-slug>/<chat-title-slug>.md` with the same
   filesystem-uniqueness-on-collision approach `store.ts`'s `uniqueSlug`
   already uses for DB slugs, adapted to check file existence instead of a
   DB query.
4. Derive artifacts via `deriveArtifacts(messages)` (Phase 4's existing pure
   function, reused as-is — no new read path). For each `html`/`svg`
   artifact, write its raw content to `Visuals/<chat-slug>-<artifact-title-
   slug>.<ext>` (`.html`/`.svg` respectively — the content is already
   complete markup, no rendering step). `mermaid` artifacts are NOT written
   as separate files — see §5, they embed directly in the note.
5. Write/overwrite the note (format in §5).
6. `store.setChatVaultSync(chatId, notePath, nowTimestamp)`.

**Progress.** The main process sends `vault:sync-progress` events
(`{completed, total, chatTitle}`) after each chat, mirroring the existing
`chat:delta`/`chat:done` event pattern — no new mechanism invented. The
sidebar shows "Syncing… (3/12)" while a sync is in flight, disables the
button, and shows a completion summary (`N synced, M skipped, K failed` —
failures don't stop the loop, they're collected and reported at the end,
same "one bad item doesn't block the rest" philosophy Phase 2's skill
installer and Phase 4's fix-wave error handling already established).

## 5. Note Format

`Notes/<section-slug>/<chat-title-slug>.md`:

```markdown
---
section: <Section Name>
date: <chat's created_at, ISO date only>
model: <chat's model id>
tags: [topic-one, topic-two]
---

# <chat title>

**You:** <user message content>

**Axon:** <assistant message content>

...

## Topics

[[topic-one]] [[topic-two]]
```

(`## Topics` section and frontmatter `tags` both omitted entirely — not left
empty — when extraction returned nothing.) Artifacts appear inline where
they occurred in the transcript: an `html`/`svg` artifact becomes
`![[Visuals/<filename>]]` (Obsidian's embed syntax — renders the SVG inline,
links the HTML file); a `mermaid` artifact becomes a literal ` ```mermaid `
fenced block with its original source, which Obsidian's own markdown
renderer displays as a diagram natively — no server-side rendering needed,
which also sidesteps mermaid.js requiring a DOM (unavailable in the main
process).

## 6. Delete Cascade

`store.deleteChat` (already modified once this project, for Phase 4's FK
fix — see `GOTCHAS.md`) gains one more step: if `vault_note_path` is set,
delete that file and any `Visuals/` files this chat owned. The chat-slug
component of a `Visuals/` filename (§4 step 4) is always the same slug used
as the note's basename, so it's recovered from `vault_note_path` itself
(strip the `Notes/<section-slug>/` prefix and `.md` suffix) — no new column
needed, glob `Visuals/<that-slug>-*` at delete time. A missing
file (already manually deleted by the user in Obsidian, or the vault
directory moved) is not an error — delete is idempotent, matching this
project's established "vault moved/deleted" tolerance (parent spec §9).

## 7. Error Handling

- Topic extraction failing (network, token, malformed JSON response) is
  logged and treated as "no topics" — the note still syncs. Never blocks a
  sync over an LLM call that isn't the core value of this feature.
- A single chat's sync failing entirely (extraction *and* write both fail,
  or a filesystem error) is caught per-chat inside the sync loop, recorded
  in the failure summary, and does not stop the remaining chats.
- `ensureVault` failing at startup (e.g. `~` unwritable) is logged; the app
  still starts — vault sync becomes unavailable until fixed, but chat
  features are unaffected (SQLite is the source of truth regardless, per
  parent spec §9's existing "vault moved/deleted" tolerance — the same
  tolerance extends naturally to "vault never created").
- `vault:sync` with nothing to sync (all chats already current) returns
  immediately with `{synced: 0, skipped: total, failed: []}` — no spinner
  flash, no wasted LLM calls.

## 8. Testing

- Vitest: `src/main/vault.ts` (`ensureVault` idempotency, directory
  structure created), `src/main/vaultSync.ts`'s pure parts (note-content
  formatting given a chat/messages/topics/artifacts — a
  `formatVaultNote(...)` function analogous to the renderer's existing
  `formatContext.ts`, kept pure and separately testable from the actual file
  I/O and LLM call), the migration (new columns present, idempotent,
  `artifacts` table gone, existing rows unaffected), `store.ts`'s new
  `setChatVaultSync`/updated `deleteChat` methods, and the "only changed
  chats" selection logic. The LLM extraction call itself is tested against a
  mocked `query()`, same pattern `tests/agent.test.ts` already uses — no
  live network calls in the suite.
- No renderer component tests (established precedent) — the sidebar's
  "Syncing… (N/M)" progress display and completion summary are verified
  manually.

## 9. New Dependencies

None. File writes use Node's built-in `fs/promises`; frontmatter is hand-
rolled (a small, fixed set of fields — not worth a YAML library); the LLM
call reuses `@anthropic-ai/claude-agent-sdk`, already a dependency since
Phase 1.
