# Axon — Phase 4: Artifacts Pane — Design Spec

**Date:** 2026-08-02
**Status:** Approved design, ready for implementation plan
**Parent spec:** `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§4 screen 3, §11 phase 4)

## 1. What This Phase Delivers

A second panel in chat view that renders HTML artifacts, SVG figures, and mermaid
diagrams live instead of as raw code blocks — plus general markdown rendering for
chat text, which the same parsing pass makes essentially free to add and which
closes a known Phase 1 gap (chat has rendered plain text, backticks and all, since
Phase 1). Artifacts persist with their chat so History's read-only preview can show
them too, and so Phase 5 (vault) has a structured place to read from later.

Out of scope for this phase: actually exporting anything to the vault (the vault
doesn't exist until Phase 5 — this phase only shapes the storage so that phase can
read from it), PDF export (tied to the Learn section, which doesn't exist until
Phase 7 — no consumer to build or test against yet), and live-executing
React/JSX artifacts (see §7 for the reasoning).

## 2. Artifact Detection

**Mechanism: parse fenced code blocks out of assistant markdown, not a new SDK
tool.** A new pure function, `extractArtifacts(markdown: string)` in
`src/renderer/src/lib/extractArtifacts.ts` (same shape as Phase 3's
`chatGrouping.ts`/`formatContext.ts` — no DOM, no Node, Vitest-testable), scans a
message for fenced blocks tagged `html`, `svg`, or `mermaid` (case-insensitive
language tag) and returns `{kind: 'html' | 'svg' | 'mermaid', title: string,
content: string}[]` in document order. Everything else — other languages, plain
text — is left for the general markdown renderer.

This was chosen over giving the agent a dedicated "write artifact" tool because it
requires no change to the per-section tool-policy model (CLAUDE.md hard rule #3):
it works identically in every section regardless of `readFiles`/`writeFiles`/
`runCode`/`web` flags, including chat-only ones. A dedicated tool would need a
fifth capability flag and system-prompt coaching, and still wouldn't work in
chat-only sections without redefining what "chat-only" means.

**Titles.** Sequential per chat, not per message: `"${KindLabel} ${n}"` where
`KindLabel` is `HTML` / `SVG` / `Diagram` (mermaid → `Diagram`) and `n` increments
across every artifact extracted so far in that chat. No magic title comments, no
per-artifact naming UI — YAGNI for v1.

## 3. Rendering

Two different rendering paths, because `html`/`svg` and `mermaid` have different
risk profiles:

**`html` / `svg` → sandboxed iframe.** New `ArtifactFrame.tsx` renders the
content via `<iframe srcdoc>` with `sandbox="allow-scripts"` only — no
`allow-same-origin`, so the frame can never reach `window.axon`, the app's
storage, or its parent document, no matter what script runs inside it. The
`srcdoc` document also carries a strict inline CSP meta tag blocking all network
access: `default-src 'none'; script-src 'unsafe-inline'; style-src
'unsafe-inline'; img-src data:; font-src data:`. An artifact that assumes a CDN
script or a remote image will render broken — acceptable: matches Axon's
runs-entirely-on-your-Mac, no-telemetry design principle (CLAUDE.md), and nothing
in the near-term section use cases (HTML explainers, figures) needs it.

**`mermaid` → rendered directly, no sandbox.** New `MermaidDiagram.tsx` calls the
`mermaid` package's `render()` in the normal renderer process with
`securityLevel: 'strict'` to produce SVG markup, which is then displayed as
trusted output. This is safe without iframe isolation because mermaid's parser
treats the diagram text as a declarative graph description, not executable code —
`strict` mode additionally guards against script/tag injection via node labels. A
render error (malformed mermaid syntax) is caught and shown as an inline "Couldn't
render diagram" fallback with the raw source still visible — never a blank pane.

## 4. Markdown Rendering

`AssistantTurn` (`MessageList.tsx`) switches from raw text to `react-markdown` +
`remark-gfm` (bold/italic/lists/headings/tables/inline code) + `rehype-highlight`
(syntax-highlighted fences for languages other than html/svg/mermaid). A custom
code-block renderer intercepts the three artifact languages: instead of a code
block, it registers the block with the artifacts pane (via a callback prop
threaded down from `ChatView`) and renders a small inline chip
("→ shown in Artifacts pane") in its place.

**Deliberately not adding `rehype-raw`.** Literal HTML typed inline in a chat
message — outside an explicit fenced block — stays escaped text, never executed.
Only content inside an explicit ` ```html ` (or `svg`) fence goes through the
sandboxed rendering path in §3. This is the main XSS-relevant decision in this
phase: react-markdown's default (no raw HTML passthrough) is exactly the
behavior wanted here, and `rehype-raw` would be the wrong plugin to reach for.

## 5. Storage

```sql
CREATE TABLE artifacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL REFERENCES chats(id),
  message_id INTEGER NOT NULL REFERENCES messages(id),
  kind TEXT NOT NULL CHECK (kind IN ('html', 'svg', 'mermaid')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

New `Store` method: `recordArtifacts(chatId, messageId, artifacts: {kind, title,
content}[])` (batch insert, only called when extraction found at least one
artifact — rows insert in extraction order, so the autoincrement `id` alone
gives correct whole-chat order, no separate sort column needed). New IPC
channel `artifact:record`, mirroring the existing 1:1 IPC-to-store pattern.

**Write-only from this phase's perspective — no `listArtifactsForChat`/
`artifact:list`.** `extractArtifacts` is a pure, deterministic function of a
message's already-persisted `content`, and every chat's full message content is
already loaded into the renderer wherever the pane would render (`ChatView`'s
`transcript.messages`, `HistoryScreen`'s loaded `transcript`). Re-deriving the
artifact list by running `extractArtifacts` across a chat's assistant messages
(threading a running count for sequential titles) is therefore both sufficient
and simpler than reading persisted rows back: no extra round-trip, no
"what if `artifact:record` silently failed" drift between what's displayed and
what's stored, and it works identically for a chat that's mid-stream (where
nothing has been persisted to `artifacts` yet) and one loaded from History. The
`artifacts` table exists purely so Phase 5's future vault-export job has a
queryable, per-artifact record without re-parsing every message's markdown at
export time — a write path with no reader is intentional here, not dead code.
(This is a refinement made during planning from what was originally discussed —
the earlier draft of this section had `listArtifactsForChat`/`artifact:list`
feeding the pane directly; dropped once it became clear re-derivation already
covers every case that would have needed it.)

**Extraction stays renderer-only — no main-process markdown awareness.** When a
streamed message settles (`ChatView`'s existing `onDone` handler, where the final
content is already known), the renderer runs `extractArtifacts` on the final
content and calls `artifact:record` if it found anything — fire-and-forget,
per §8's error handling. Nothing reads this back inside Phase 4.

**No backfill needed for rendering — pane derivation is pure re-derivation, not a
migration.** Because the pane's artifact list comes from re-running
`extractArtifacts` over already-loaded message content rather than reading a
persisted table (see §5), a chat from Phases 1-3 that happens to contain a
fenced html/svg/mermaid block renders it in the pane exactly like a new one —
no migration, no special-casing "old" vs "new" chats. The one real gap: the
`artifacts` table itself has no rows for messages persisted before this phase
shipped (`artifact:record` was never called for them), so Phase 5's future
vault-export job — which does read that table — won't see pre-Phase-4
artifacts unless it adds its own backfill. That's a Phase 5 concern to note in
that phase's own design, not something Phase 4 needs to solve.

## 6. UI / Pane Behavior

`ChatView` splits into two columns the first time an artifact appears — including
mid-stream: the pane's artifact list is a derived value, recomputed from
`transcript.messages` on every render (`extractArtifacts` over each assistant
message in order, threading a running count so titles stay sequential across
the whole chat) — not separate state to keep in sync. This is cheap enough to
recompute on every delta (same tick `MessageList`'s existing scroll-stick effect
already runs on), so the pane can open before the message even finishes.
Persistence to the `artifacts` table via `artifact:record` happens once at
`onDone`, from the same derived list computed against the final content — a
side effect for Phase 5's benefit, not a data source for the pane itself.

New `ArtifactsPane.tsx`: a tab strip across the top listing every artifact in the
chat by title (newest first is NOT the order — chat order, since titles are
sequential per §2), click to switch the active one; a collapse toggle returns
`ChatView` to full-width. Once opened, the pane stays open for the rest of that
chat session (state lives in `ChatView`, resets per chat like `drafts`/`streaming`
already do).

**Fixed width, no resize handle** — v1 simplification, YAGNI; can add a drag
divider later if it's missed in practice.

`HistoryScreen` reuses `ArtifactsPane` the same way — `extractArtifacts` over
its already-loaded `transcript` state, same derivation as `ChatView`, no
`artifact:list` call — for its read-only transcript preview. Same component,
consistent with History already reusing `MessageList` as-is.

## 7. Out of Scope: React/JSX Artifacts

The parent spec's design-skills list (§12) mentions Anthropic's "Web Artifacts
Builder" skill, which supports elaborate multi-component HTML/React artifacts —
but that skill governs how *this session* builds Axon's own UI, not what
Axon's rendering pipeline must support. Live-executing React/JSX would require
bundling a JS transpiler (e.g. Babel standalone, ~2MB) into the sandboxed frame
for a use case no current or near-term section (Paper Summarizer, Deep Research)
actually needs — they produce HTML explainers and diagrams, not React components.
v1 supports `html`/`svg`/`mermaid` only; a `jsx`/`react`-tagged fence falls
through to §4's ordinary syntax-highlighted code block, not a blank/broken pane.
Revisit if a later starter section (Phase 7) genuinely needs it.

## 8. Error Handling

- `artifact:record` failing (e.g. a DB error) is logged and swallowed — the
  in-memory pane still shows the artifact for the live session; it just won't
  survive a reload or appear in History. Never fatal to the chat turn itself.
- `artifact:list` failing (History or chat-load) follows the same `.catch()`-to-
  UI-error-state lesson Phase 3 already documented in `GOTCHAS.md`
  (`ipcRenderer.invoke` rejects on any main-process throw) — never a bare
  `.then()`.
- A malformed mermaid diagram renders its inline fallback (§3) instead of
  throwing into the rest of the chat view.
- An empty or whitespace-only fenced block is not extracted as an artifact (no
  zero-content tab).

## 9. Testing

- Vitest: `extractArtifacts` (multiple fences, mixed kinds, no fences, an
  unterminated fence, case-insensitive language tags, empty-content fences) and
  the store layer (`recordArtifacts` persisting rows correctly, scoped per chat)
  — matches the Phase 2/3 main-process and pure-lib test pattern.
- No renderer component tests (established precedent since Phase 1 — UI verified
  manually).
- Manual verification: `npm run typecheck`/`lint`/`build` clean, full suite green,
  `npm run dev` smoke test — send a message that produces an html artifact, an
  svg artifact, and a mermaid diagram; confirm the pane opens mid-stream, the tab
  strip lists all three, the sandboxed frame has no network access (a
  deliberately network-referencing test artifact should render broken, not
  succeed), and a malformed mermaid block shows the fallback instead of crashing
  the view. Confirm History's preview shows the same pane for a chat with
  artifacts.

## 10. New Dependencies

`react-markdown`, `remark-gfm`, `rehype-highlight`, `highlight.js` (MIT/BSD-3 —
`highlight.js` added explicitly, not left as `rehype-highlight`'s transitive
dependency, since MessageList imports its CSS theme directly and that import
path needs to resolve reliably), `mermaid` (MIT). No new Electron-level
permissions — the sandboxed iframe is stricter than the main window's existing
`webPreferences`, not looser.
