# Axon — Phase 2: Sections — Design Spec

**Date:** 2026-08-01
**Status:** Approved design, ready for implementation plan
**Parent spec:** `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§3–6, §11 phase 2)

## 1. What This Phase Delivers

Sections: named bundles of skills + a tool policy + a default model. Opening a
section starts a chat with exactly that section's skills loaded as operating
context. Concretely: section builder UI, skill installer (GitHub / claudemarketplaces
URLs → downloaded, symlinked per section), per-section tool policies enforced in
the agent's four-layer lockdown, skills loaded at chat session start, and a
restructured sidebar. Delete-chat rides along in this phase since it touches the
same sidebar component.

Out of scope for this phase (later phases per parent spec §11): History screen
(browse/pull past chats across sections), Artifacts pane, Obsidian vault sync,
brain graph, pre-seeded starter sections, Internship Tracker panel.

## 2. Data Model

```sql
CREATE TABLE sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,           -- derived from name, used for workspace dir
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '',       -- emoji
  color TEXT NOT NULL DEFAULT '#6C6C6C',
  tool_policy TEXT NOT NULL DEFAULT '{}',  -- JSON: {readFiles,writeFiles,runCode,web}
  extra_startup_prompt TEXT NOT NULL DEFAULT '',
  default_model TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE skills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  local_path TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('installing','installed','failed')),
  fail_reason TEXT,
  installed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE section_skills (
  section_id INTEGER NOT NULL REFERENCES sections(id),
  skill_id INTEGER NOT NULL REFERENCES skills(id),
  PRIMARY KEY (section_id, skill_id)
);

-- chats gains:
ALTER TABLE chats ADD COLUMN section_id INTEGER REFERENCES sections(id);
```

`section_id` stays nullable at the SQL level (SQLite can't retrofit `NOT NULL`
without a table rebuild); the application layer always supplies it after
migration, so it is effectively non-null going forward.

### Migration (idempotent, runs on every startup)

1. `PRAGMA table_info(chats)` — if `section_id` column absent, `ALTER TABLE chats
   ADD COLUMN section_id INTEGER REFERENCES sections(id)`.
2. If no section with slug `uncategorized` exists, create one: name
   "Uncategorized", no icon/color override, `tool_policy = '{}'` (chat-only),
   `default_model` = whatever the most recent Phase-1 chat used (fallback to
   `sonnet`), `sort_order = 0`.
3. `UPDATE chats SET section_id = <uncategorized.id> WHERE section_id IS NULL`.

This makes the migration safe to run unconditionally at every app boot — steps
1–3 are no-ops once applied.

## 3. Section Workspace & Skill Install

**Workspace layout.** Created at section-creation time (not lazily), so every
section — including chat-only ones — has a stable, valid cwd from the moment it
exists:

```
userData/sections/<slug>/.claude/skills/    -- symlinks only, nothing else lives here
```

**Shared skill store.** `userData/skills/<skill-slug>/` holds one install per
skill, shared across sections via symlink — matches parent spec §5 ("single
install, many sections can share a skill").

**Install pipeline** (`skillManager.ts`, Node-only, Electron-free like `store.ts`):

1. Parse the pasted URL. If it's a `github.com/<owner>/<repo>` URL, use directly.
   If it's a `claudemarketplaces.com` skill URL, fetch the page and resolve the
   underlying GitHub repo link first.
2. Download `https://api.github.com/repos/<owner>/<repo>/tarball/<default-branch>`
   — no `git` binary dependency.
3. Extract to `userData/skills/<generated-slug>/`.
4. Validate a `SKILL.md` file exists at the extracted root.
5. Record the `skills` row: `status = 'installed'` on success, `status =
   'failed'` with `fail_reason` set on any step's failure (network error, 404,
   missing `SKILL.md`).

A failed skill is recorded, not discarded — the builder shows it grayed out with
the failure reason and a retry action, and it is simply excluded from symlinking.
A failed skill never blocks saving or using its section (parent spec §5).

**Attach/detach.** Attaching a skill to a section (`section_skills` insert)
creates the symlink `sections/<slug>/.claude/skills/<skill-slug> →
../../../skills/<skill-slug>`. Detaching removes the symlink and the join row;
the shared install under `userData/skills/` is untouched (other sections may
still reference it).

## 4. Tool Policy Enforcement (`agent.ts`)

Today's hardcoded chat-only lockdown becomes a **policy computed per section**
from its `tool_policy` JSON, but the four-layer defense-in-depth structure from
Phase 1 is preserved exactly — this is a parameterization, not a weakening.

```
TOOL_MAP = {
  readFiles: [Read, Glob, Grep],
  writeFiles: [Write, Edit],       -- implies readFiles's tools too
  runCode: [Bash],
  web: [WebFetch, WebSearch],
}
```

`allowed = union of TOOL_MAP[flag] for each enabled flag` (empty for a
chat-only/all-flags-off section — identical behavior to today's Uncategorized
section).

1. **`tools`** — the computed allow-list (was hardcoded `[]`).
2. **`settingSources: ['project']`**, `cwd` = the section's workspace dir
   (was `[]` + `tmpdir()`, always, even for chat-only sections now that every
   section has a real workspace). This is what makes `.claude/skills` loading
   work per the documented landmine in `GOTCHAS.md`.
3. **`disallowedTools`** — the complement of `allowed` against the full known
   tool set. Still a deny-list backstop, now computed instead of static.
4. **`canUseTool`** — denies any request for a tool outside `allowed`, instead
   of a blanket deny. Still the last-resort backstop that can never hang.

**Open verification item (not a design gap, a build-time check):** whether the
SDK's `tools` option actually accepts a named allow-list (vs. only supporting
`[]` for "disable everything" and full/default otherwise) is not confirmed from
reading `agent.ts` alone — `GOTCHAS.md` already documents this SDK diverging
from its apparent contract once (`allowedTools: []` doesn't restrict tools the
way it reads). The implementation plan must verify this against
`node_modules/@anthropic-ai/claude-agent-sdk`'s `sdk.d.ts` (and a live smoke
test) before relying on it, the same way Phase 1 did for the original lockdown.
If `tools` turns out not to support an allow-list, the fallback is: keep
`tools: []` unconditionally and rely on `disallowedTools` (deny-list of
everything NOT in `allowed`) + `canUseTool` as the actual enforcement — those
two layers alone are sufficient and don't depend on the assumption.

**Security note for the spec review:** enabling `writeFiles` or `runCode` for a
section gives the agent the same filesystem/shell reach as Claude Code itself —
the SDK's tools are not jailed to `cwd`, they operate on whatever paths the
model passes them. This is inherent to the Agent SDK (identical to running
Claude Code locally) and not something this phase can or should sandbox further;
it's called out here so it's a conscious choice per-section, not a surprise.

## 5. IPC / Store / Preload Surface

New `Store` methods: `createSection`, `listSections`, `updateSection`,
`deleteSection`, `recordSkillInstall` (+ status transitions), `listSkills`,
`attachSkillToSection`, `detachSkillFromSection`, `deleteChat`.

New `skillManager` module owns the actual download/extract/symlink work (kept
separate from `store.ts`, which stays a pure DB layer — mirrors the parent
spec's architecture diagram's distinct "Skill manager" component).

IPC channels mirror the above 1:1, plus a `skill:install` channel that reports
progress/terminal status the same way chat streaming already reports deltas
(existing pattern in `ipc.ts`, not a new mechanism).

`sendMessage` gains an implicit dependency on the chat's section: resolving
`cwd` and the computed tool policy now requires looking up
`chats.section_id → sections.tool_policy` before building SDK options.

## 6. UI

**Sidebar** becomes two levels inside the existing `ChatSidebar.tsx` structure:
sections rail (icon + name, reorderable via `sort_order`, "+" opens the
builder) with the selected section expanding to show that section's chat list —
the same list UI Phase 1 already has (relative-time rows, active-state
highlight), just scoped to `section_id` and with a new "New chat" affordance per
section instead of one global one. Each chat row gets a delete affordance
(hover-revealed, inline confirm — not a native `confirm()` dialog, per the
design bar's no-generic-default rule).

**Section Builder** (new screen/modal): name, icon (small curated emoji picker),
color swatch, skill list (paste-URL input + Install button, per-row status chip:
installing/installed/failed+reason+retry), tool-policy checkboxes (read/write/run
code/web), default model (reuses existing `ModelPicker`), optional extra
startup-prompt textarea.

**States** (design bar hard rule #4, all new surfaces need these): empty
sections list ("No sections yet — create one"), empty chat list within a
section, skill install in-flight / failed states, section builder validation
(name required).

## 7. Error Handling

- Skill install failures are terminal-but-non-blocking: recorded, surfaced,
  retryable, never prevent section save/use.
- Tarball fetch failures (network, 404, GitHub rate limit) surface their raw
  reason as `fail_reason` text in the builder.
- Migration is guarded (`PRAGMA table_info` check) so it's safe to run
  unconditionally on every launch, including on a fresh Phase-1 install that
  has never seen a `sections` table.
- Deleting a section that still has chats: out of scope for this phase's
  minimal builder (no delete-section UI requirement was raised) — `deleteSection`
  exists at the store layer for completeness but the UI entry point is not
  required to ship in Phase 2.

## 8. Testing

- Vitest: store layer (sections/skills/section_skills CRUD, migration
  idempotency and backfill correctness), the tool-policy → allowed-tools pure
  function, `skillManager` (mocked `fetch`, tarball extraction, `SKILL.md`
  validation — no live network calls), `agent.ts` wiring with mocked `deps` as
  today (policy-driven options construction).
- No live GitHub/network calls in the test suite.
