# Axon — Phase 6: Brain Graph — Design Spec

**Date:** 2026-08-04
**Status:** Approved design, ready for implementation plan
**Parent spec:** `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§4 screen 6, §7, §11 phase 6)

## 1. What This Phase Delivers

A "Brain graph" screen: an interactive force-directed graph of the Obsidian
vault Phase 5 writes to — chat notes and the topics they're wikilinked to —
with search-to-highlight and topic filtering. Reached from a new sidebar
link, same full-screen mode-swap pattern History already uses.

Out of scope, explicit: manual-Obsidian-edit support (no live file-watching,
no tolerant-parsing design beyond "never crash" — v1 only needs to make
sense of what Axon itself writes), a "jump back into this chat" link from a
graph node back into live chat state (History already owns that job), and
anything PDF/Paper-Summarizer-related (Phase 7 doesn't exist yet, so those
node types will simply have no data to show).

## 2. Vault Parsing

New `src/main/vaultGraph.ts` — Electron-free, dependency-injected, matching
every other main-process module (`store.ts`, `skillManager.ts`, `vault.ts`,
`vaultSync.ts`).

**When it runs:** on demand, once, whenever the Brain graph screen opens —
no background watcher, no continuous re-indexing. If the vault changes while
the screen is open (e.g. a sync happens in another window — not actually
possible today since Axon is single-window, but the principle holds), the
graph is stale until the screen is reopened. Acceptable: the vault only
changes when Axon itself syncs, which only happens on an explicit button
click, and "reopen the screen to refresh" is a fine v1 answer.

**What it reads:** every `Notes/**/*.md` file under the vault path. For
each:
1. Split frontmatter (between the two `---` lines) from body, same
   hand-rolled line-based parsing Phase 5's `formatVaultNote` used to
   *write* this format — no new YAML dependency, symmetric with that
   choice.
2. Extract `section`, `date`, `model`, `tags` from frontmatter.
3. Extract every `[[wikilink]]` from the body via regex — these become
   topic-node edges.
4. Extract every `![[Visuals/<file>]]` embed from the body — these become
   visual-node edges.

**Never crashes on a bad file.** A note with missing/malformed frontmatter,
or that fails to parse for any reason, is skipped and logged — not fatal to
the rest of the scan. This is cheap, general robustness, not scope creep
toward manual-edit support: any file in `Notes/` could in principle be
absent a frontmatter block (Axon itself never writes one, but nothing stops
a future bug from doing so), and one bad file must never blank the whole
graph.

## 3. Storage: FTS Index

A new SQLite FTS5 virtual table in `axon.db` (not a separate index file —
keeps "SQLite is the source of truth, backup = copy one file" intact,
parent spec §6). Rebuilt on every parse: `DELETE FROM vault_fts` then
re-insert one row per note (title, body text, tags) — cheap enough at
personal-vault scale that a full rebuild beats incremental-update
complexity for a set of files that only changes when the user clicks Sync.

## 4. Node / Edge Model

```ts
type NodeType = 'chat-note' | 'topic' | 'visual' | 'pdf'
interface GraphNode { id: string; type: NodeType; label: string; sectionName?: string }
interface GraphEdge { source: string; target: string }
```

- **`chat-note`** — one per parsed `Notes/**/*.md` file. `id` = the note's
  vault-relative path (stable, matches what `vaultSync.ts` already tracks).
- **`topic`** — one per distinct wikilink target seen across the whole
  vault (deduped: `[[Feynman Technique]]` in two different notes is one
  topic node with two edges in).
- **`visual`** — one per distinct `![[Visuals/...]]` embed target.
- **`pdf`** — supported in the type system per parent spec §7's full
  taxonomy, but nothing produces PDFs yet (Phase 7's Learn/Interview Prep
  sections don't exist) — this type will have zero nodes in practice until
  a later phase ships something into `PDFs/`. Not a placeholder to remove
  later; just an honest reflection of what exists today.
- Edges are always `chat-note → topic` or `chat-note → visual`, never
  topic-to-topic or visual-to-visual (nothing in the current note format
  produces those relationships).

## 5. Rendering

`react-force-graph-2d` (new dependency) — a canvas-based force-directed
graph component that handles physics simulation, zoom/pan, and click
interaction out of the box, so this phase doesn't hand-roll any of that.
Styled entirely with Axon's existing dark tokens (`theme.css`/
`tailwind.config.js`) — node colors per `NodeType`, never the library's
default palette (design bar, CLAUDE.md hard rule #4). A brand-new
capability with no existing code to reuse or extend, unlike every other
dependency this project has added, which is why a real library is the
right call here rather than continuing the "hand-roll it" pattern Phase 5
used for frontmatter.

## 6. Search-to-Highlight

A search input queries the FTS table (`SELECT ... FROM vault_fts WHERE
vault_fts MATCH ?`). Matching node ids get a highlighted style in the
graph; everything else dims (lower opacity, not hidden — keeps the whole
structure visible while drawing the eye to matches). A side panel lists
matching notes by title, click to open a **preview** — rendered in-app via
`react-markdown` (already a Phase 4 dependency, reused as-is, same
remark-gfm/rehype-highlight pipeline chat messages already use) reading the
note file's raw content directly off disk. No "open in Obsidian" — the
user doesn't have it installed, and staying in-app is simpler and more
consistent regardless.

## 7. Topic Filtering

Clicking a topic node in the graph, or picking one from a plain rendered
list of every distinct topic (sorted alphabetically, shown alongside the
graph), isolates that topic's cluster: the clicked topic and every
`chat-note`/`visual` connected to it stay full-opacity, everything else
dims — same visual language as search-to-highlight, not a second
mechanism.

## 8. Entry Point

A new "Brain" link in `ChatSidebar.tsx`'s header, alongside the existing
History and Sync-to-vault controls. Clicking it swaps out sidebar+chat-view
for the full-screen Brain graph screen, same mode-swap `App.tsx` already
does for History — not a new architectural pattern, an extension of an
existing one.

## 9. Error Handling

- Empty vault (no notes yet, e.g. before the first sync) — a real empty
  state ("No notes yet — sync a chat to see it here"), not a blank canvas.
- A vault directory that doesn't exist yet (shouldn't happen — `ensureVault`
  runs at startup — but if it's been deleted since) is treated the same as
  "zero notes found," not an error screen; matches the existing "vault
  moved/deleted" tolerance from Phase 5 (parent spec §9).
- A malformed note file is skipped per §2, not surfaced as a per-file error
  to the user — the graph just doesn't include it. A summary count
  ("N notes parsed, M skipped") is enough visibility; no need for a
  per-file error list in v1.
- FTS query syntax errors (a user typing something SQLite's FTS5 query
  syntax rejects, e.g. an unescaped special character) are caught and
  treated as "no matches" rather than crashing the search box.

## 10. Testing

- Vitest: `vaultGraph.ts`'s pure parsing functions (frontmatter extraction,
  wikilink/visual-embed extraction, node/edge graph-building from a set of
  parsed notes, malformed-file skip behavior) against real temp files on
  disk (matching `vault.test.ts`'s `mkdtempSync` pattern) — no mocked
  filesystem. The FTS rebuild/query logic gets Vitest coverage against a
  real temp SQLite db (matching `store.test.ts`'s pattern) — no live app
  needed.
- No renderer component tests (established precedent since Phase 1) — the
  graph screen itself, search-highlight interaction, and topic-click
  filtering are verified manually.

## 11. New Dependencies

`react-force-graph-2d` (MIT) for graph rendering. No other new
dependencies — frontmatter/wikilink parsing is hand-rolled (matching Phase
5), note preview reuses `react-markdown` (already present since Phase 4),
search reuses SQLite's built-in FTS5 (no external search library).
