# Axon — Phase 7: Starter Sections + CV Storage + Caveman Toggle — Design Spec

**Date:** 2026-08-05
**Status:** Approved design, ready for implementation plan
**Parent spec:** `docs/superpowers/specs/2026-08-01-personal-assistant-app-design.md` (§8 Starter Sections, §11 phase 7)

## 1. What This Phase Delivers

Pre-seeds the app with the 7 starter sections the parent spec defines in
§8 (Writing, Paper Summarizer, Deep Research, Coding, Learn, Interview
Prep, Internship Tracker), gives Interview Prep a way to remember your CV
across chats, and makes the caveman terse-reply skill toggleable per
section (default on for Coding/Internship Tracker, off elsewhere, with a
one-click switch in the chat header).

**Explicit scope cut, agreed during brainstorm:** the parent spec's phase
7 (§11.7) also calls for building three custom skills — a `notebooklm`
wrapper, `yt-video-search`, and `yt-research-pipeline` — each of which
depends on local tooling this session cannot install or verify (`yt-dlp`,
Python + `notebooklm-py` with Google account auth). Those are deferred to
their own follow-up phase. The Internship Tracker's structured panel
(watchlist table, scan sources, pipeline statuses) is explicitly Phase 8
in the parent spec already and stays deferred; this phase's Internship
Tracker section is chat-only, same shape as every other starter section.

## 2. Pre-Seed Mechanism

A new `src/main/starterSections.ts` — Electron-free, dependency-injected,
matching `vaultSync.ts`/`vaultGraph.ts`'s existing pattern so it gets real
Vitest coverage without Electron. Exports:

```ts
export interface StarterSkill { name: string; sourceUrl: string }
export interface StarterSection {
  name: string
  icon: string
  color: string
  toolPolicy: ToolPolicy
  extraStartupPrompt: string
  defaultModel: string
  skills: StarterSkill[]
}
export const STARTER_SECTIONS: StarterSection[]
export async function seedStarterSections(
  store: Store,
  skillManagerDeps: SkillManagerDeps,
  sectionsRoot: string,
  skillsRoot: string
): Promise<void>
```

`index.ts` calls `seedStarterSections(...)` once at startup, right after
the existing `store.markStuckInstallsFailed()` line. For each entry in
`STARTER_SECTIONS` whose name doesn't already match an existing section,
`seedStarterSections`:

1. Creates the section (`store.createSection`) — fast, synchronous,
   blocks nothing.
2. Ensures its workspace directory exists (`ensureSectionWorkspace`,
   already required for any section before its first chat can run).
3. Kicks off its skill installs, reusing the exact functions the
   `skill:install`/`skill:attach` IPC handlers already call internally
   (`installSkill`, `store.markSkillInstalled`/`markSkillFailed`,
   `store.attachSkillToSection`) — no new install/attach logic, no
   protocol duplication.

`seedStarterSections` itself is a plain `async` function that fully
`await`s every section's creation, workspace setup, and skill
installs/attaches before it resolves — this makes it deterministic and
testable in isolation (a test can `await seedStarterSections(...)` and
immediately assert final state, no polling). The non-blocking behavior
lives entirely at the **call site**: `index.ts` calls it as `void
seedStarterSections(...)` (not `await`ed), the same way `registerIpc`
and `createWindow()` on the very next lines are never blocked by it. A
section appears in the sidebar immediately with its skills showing
`installing`, exactly as if the user had triggered the same install from
Section Builder themselves — no new progress UI needed, the existing
per-skill status the builder already renders covers this case unchanged.

**Idempotency:** a name match against `store.listSections()` is the
dedup key — a section named "Coding" you created yourself before this
update ships is assumed to be yours, and that starter section is skipped
entirely (not created, not partially merged). This mirrors nothing new;
Phase 2's Uncategorized-section backfill already established the
idempotent-startup-migration pattern this reuses.

**Skill install failure:** if any single skill in a starter section's
list fails to install (network error, bad URL), the section is still
created and usable — matching parent spec §9's "skill install failure:
per-row failed status with reason; section still usable" and the existing
Section Builder retry UI, which already handles a failed skill row with
no special-casing needed for pre-seeded ones.

**Skill sharing:** caveman is listed in two starter sections' skill lists
(Coding, Internship Tracker). No special handling needed — `skill:install`'s
existing dedup-by-`sourceUrl` (`the existing successful install is reused
rather than re-downloaded) already makes the second section's "install"
resolve instantly against the first's row.

## 3. The 7 Starter Sections

| Section | Icon | Skills | Tool policy | Extra startup prompt |
|---|---|---|---|---|
| Writing | ✍️ | humanizer, beautiful-prose | chat-only | none |
| Paper Summarizer | 📄 | Deep-Research-skills, notebooklm, pdf | read+write files, web | none |
| Deep Research | 🔎 | Deep-Research-skills, notebooklm, pdf | read+write files, web | none |
| Coding | 💻 | superpowers, everything-claude-code, andrej-karpathy-skills, codegraph, caveman | read+write files, run code | none |
| Learn | 📚 | Deep-Research-skills, notebooklm, pdf | read+write files, web | The Learning Playbook (Appendix A of the parent spec), verbatim |
| Interview Prep | 🎯 | pdf, Deep-Research-skills | read+write files, web | Role-aware baseline + CV check/save instruction (§4) |
| Internship Tracker | 📋 | Deep-Research-skills, caveman | read+write files, web | Target US Summer 2027, Data Science/AI/NLP roles; tracker panel is a later phase |

**One deliberate deviation from the parent spec's literal table:** §8
lists Paper Summarizer and Deep Research's tool policy as "read files +
web" (no write access), but both are also given the `pdf` skill for
turning reports into a saved PDF — which cannot function without
`writeFiles`. Both get `writeFiles: true` added here; every other cell
matches §8 exactly. Icons are a new addition (§8's table has none) — one
simple representative emoji per section, changeable like any section's
icon via the builder afterward.

Default model for all 7: the app's existing default
(`claude-sonnet-5`) — the parent spec doesn't specify per-section models,
and every section remains editable afterward regardless.

## 4. Interview Prep — CV Storage

No new UI. Interview Prep's `extraStartupPrompt` includes an instruction
telling the agent to check its own workspace for a previously-saved CV
file at the start of a conversation, and — if none exists — ask the user
to paste or attach their CV in chat, then save it into the workspace
itself (the section already has `writeFiles: true`) for reuse in future
chats in this section. This reuses Phase 2's existing per-section
workspace + tool-policy infrastructure entirely; the "storage" is just an
agent-written file, no new schema, no new IPC channel, no new component.

The startup prompt also carries the role-aware baseline from parent spec
§8: for an AI Engineer JD, always cover LLM/agent evaluation, token
optimization, latency, LLM gateways, and LLM guardrails regardless of
whether the JD text mentions them; for Data Scientist/NLP Engineer JDs,
derive topics from the JD text until the user supplies their own
baseline list.

## 5. Caveman Per-Section Toggle

Caveman is not a special case in the data model — it is installed via the
normal skill pipeline (§2's pre-seed installs it once, attached by default
to Coding and Internship Tracker) and detached/attached like any other
skill via Section Builder's existing skill-management UI. The only new
piece is a **quick-switch button in `ChatView.tsx`'s header**, next to the
model picker: it reflects whether caveman is currently attached to the
active section (checked via the existing `skillListForSection` call,
matched against caveman's known GitHub source URL) and toggles it with the
existing `skillAttach`/`skillDetach` IPC calls on click. No new backend
concept — a new UI entry point onto calls Phase 2 already built.

**Known risk, not resolved by this design, flagged for implementation:**
caveman's own README describes hooks that "automatically enable
caveman-mode from message one" in interactive Claude Code — it is unclear
whether the Claude Agent SDK (which Axon uses, not the interactive CLI)
processes a project's `hooks/` the same way, under `settingSources:
['project']`. If hooks don't fire under the SDK, caveman's compression may
only take effect via whatever instructions its `SKILL.md` itself carries
as passive context, not the hook-driven mechanism its docs describe. This
needs verification during implementation (attach caveman to a real
section, send a message, confirm output is actually compressed) rather
than being assumed to work identically to interactive Claude Code.

## 6. Error Handling

- A starter section whose skill install fails is still created, usable,
  and shows the failing skill with a retry option — no special-casing
  beyond what Section Builder already does for any failed install.
- A name collision with a section the user already created is treated as
  "this is the user's own" and skipped, never duplicated or merged.
- `seedStarterSections` itself is wrapped so that a failure seeding one
  starter section (e.g. its very `createSection` call somehow throwing)
  does not prevent the remaining six from being attempted — mirrors this
  project's established "one failure doesn't stop the batch" pattern from
  Phase 5's `vault:sync` loop.

## 7. Testing

- Vitest: `starterSections.ts`'s `seedStarterSections` against a real
  temp `Store` (not `:memory:`, matching this file's need to verify
  workspace-directory side effects) and a fake `fetchImpl` returning a
  real tarball (reusing `tests/ipc.test.ts`'s existing `fakeTarball`/
  `fetchReturningTarball` helpers) — covers: all 7 sections created on a
  fresh store; a second call creates nothing new (idempotency); a
  pre-existing section with a starter name is skipped, not duplicated; a
  failed skill install still leaves its section created and usable;
  caveman installed once, shared correctly across its two default
  sections.
- No renderer test file — the header toggle button and the CV-storage
  prompt behavior are UI/prompt-only, verified manually per this
  project's established policy (Phases 3-6 renderer work).

## 8. New Dependencies

None. No new npm packages, no new database tables, no new IPC channels —
every mechanism this phase uses (section creation, skill install/attach,
per-section workspace, tool policy) already exists from Phase 2 onward.
