# Learning Board — Core Implementation Plan

## Context

The `LearningHub` tab (`frontend/src/tabs/LearningHub/index.jsx`) is currently a stub. The goal is a working Kanban-style learning tracker: a topic sidebar (grouped by category) and a drag-and-drop board with To Do / In Progress / Done columns, plus full create/edit/delete for topics and tasks.

The persistence layer already exists — `storage/migrations/001_init.sql` defines `learning_topics`, `learning_tasks`, `learning_task_resources` (all with the needed columns), and `backend/src/routes/learning.js` already serves `GET /topics`, `GET /tasks`, `POST /tasks`, `PATCH /tasks/:id`. The Zustand `learning` slice (`frontend/src/store/index.js:42-60`) already has `topics`, `tasks`, `setTopics`, `setTasks`, `updateTaskStatus`. The route is mounted (`backend/src/index.js:29`) and the navbar link + router route are wired.

**This iteration is scoped to the core (#035, #036, #018a, #018b).** Deferred to a follow-up: All-Tasks view (#018c), task detail panel (#018d), learning log / resources (#018e), and the "Add to Learn" button on news cards (#018f).

**Decisions:** drag-and-drop uses **native HTML5 DnD** (`draggable` + `onDragStart`/`onDragOver`/`onDrop`) — no new npm dependencies, matching project convention. Curriculum is Claude-designed (AI Engineer + Data Scientist tracks).

## Backend (#035) — extend `backend/src/routes/learning.js`

Keep existing handlers; follow their conventions (`express.Router`, `async (req,res,next)`, `try/catch → next(err)`, parameterized queries, `RETURNING *`, 400 on missing required fields, 404 when `rows.length === 0`).

Add / extend:
- `POST /topics` — `{name (required), category?, description?}` → 201. Catch UNIQUE-violation on `name` (pg error code `23505`) and return a clean 409 instead of a 500.
- `PATCH /topics/:id` — COALESCE pattern (`name`, `category`, `description`) → 200 / 404.
- `DELETE /topics/:id` — 204 / 404 (cascades tasks via FK).
- Extend `PATCH /tasks/:id` — currently only `status` + `notes`. Add `title`, `description`, `resource_url`, `topic_id` via the same `COALESCE($n, col)` pattern (enables task edit + moving a task to another topic). Preserve the `completed_at = CASE WHEN $status='done' THEN NOW() ...` logic; also reset `completed_at = NULL` when status moves away from `done`.
- `DELETE /tasks/:id` — 204 / 404 (cascades resources via FK).

`POST /tasks` is left as-is for now (handles manual task creation: `topic_id`, `title`, `description`, `resource_url`). News-source fields are deferred with #018f.

## Seed (#036) — `storage/seeds/learning_seed.sql` (new) + root `package.json`

- Create `storage/seeds/` and `learning_seed.sql`. Seed ~2 topics per track across two categories (`"AI Engineering"`, `"Data Science"`), each with several `status='todo'`, `source_type='curriculum'` tasks; populate `resource_url` with canonical links where sensible; leave `reason` NULL for curriculum tasks.
- **Idempotency:** topics use `INSERT ... ON CONFLICT (name) DO NOTHING`. `learning_tasks` has no natural unique key — guard each task insert with `INSERT ... SELECT ... WHERE NOT EXISTS (SELECT 1 FROM learning_tasks t WHERE t.title = ... AND t.topic_id = ...)`, resolving `topic_id` via subselect on `learning_topics.name`. Re-running `db:seed` must not duplicate rows.
- Add a `db:seed` script to root `package.json`, mirroring `db:migrate` exactly: `docker exec -i ai_dashboard_postgres psql -U postgres -d ai_dashboard < storage/seeds/learning_seed.sql`.

## Frontend (#018a + #018b)

Reuse: existing Zustand `learning` slice actions (`setTopics`, `setTasks`, `updateTaskStatus`) — **do not add a new slice**. Model the data hook on `frontend/src/hooks/useNews.js` (API_BASE, `useCallback`/`useEffect`, `AbortController`, `useStore.getState()` for one-shot reads inside effects). Match Tailwind patterns from `CompanyTab/index.jsx` (`mx-auto max-w-7xl px-4 py-6`, `border-b border-slate-200` tabs) and Navbar's uppercase section labels.

Files:
- **`frontend/src/hooks/useLearning.js`** (new) — on mount fetch `/topics` + `/tasks` in parallel → `setTopics`/`setTasks`. Expose `createTopic`, `updateTopic`, `deleteTopic`, `createTask`, `updateTask`, `deleteTask`. Status moves call `updateTaskStatus` optimistically then `PATCH`; refetch to reconcile on error.
- **`frontend/src/tabs/LearningHub/index.jsx`** (rewrite) — shell: `TopicSidebar` (left) + `KanbanBoard` (right). Local state: `selectedTopicId`. Calls `useLearning()` once, passes data/actions down. Hosts the topic/task modals.
- **`frontend/src/components/learning/TopicSidebar.jsx`** (new) — topics grouped by `category` (reduce into `{category: [...]}`); highlight selected; "+ Add topic" trigger; edit/delete affordances per topic (delete confirms + warns it cascades tasks).
- **`frontend/src/components/learning/KanbanBoard.jsx`** (new) — filter tasks to `selectedTopicId`, bucket by `status` into 3 columns. Native HTML5 DnD: `TaskCard` is `draggable`; columns handle `onDragOver` (preventDefault) + `onDrop` → call `updateTask(id, {status})`. "+ Add task" trigger.
- **`frontend/src/components/learning/TaskCard.jsx`** (new) — presentational; title, source/type badge, optional `company_source`; `draggable`; edit/delete buttons.
- **`frontend/src/components/learning/TopicFormModal.jsx`** (new) — add/edit topic (`name` required, `category`, `description`); inline duplicate-name (409) handling.
- **`frontend/src/components/learning/TaskFormModal.jsx`** (new) — add/edit task (`title` required, `topic_id` select, `description`, `resource_url`).
- **`frontend/src/components/Modal.jsx`** (new) — minimal dependency-free overlay (`fixed inset-0`, backdrop, Escape to close) reused by both modals.

## Critical files
- `backend/src/routes/learning.js` (extend)
- `storage/seeds/learning_seed.sql` (new), root `package.json` (add `db:seed`)
- `frontend/src/hooks/useLearning.js` (new), `frontend/src/store/index.js` (reuse slice — reference only)
- `frontend/src/tabs/LearningHub/index.jsx` (rewrite) + `frontend/src/components/learning/*` (new)

## Gotchas
- Do NOT recreate the Zustand `learning` slice or write a migration (tables already exist).
- Seed must be idempotent (topics via `ON CONFLICT`, tasks via `WHERE NOT EXISTS`).
- Use `useStore.getState()` for reads inside `useEffect` to avoid render loops.
- No new npm dependencies — native HTML5 DnD, hand-rolled modal, reuse `formatDate` from `ArticleCard.jsx`.
- Column names: tasks use `added_at`, resources use `saved_at`.
- Docker may be unavailable in the agent env; DB-dependent verification may fall to the user.

## Process (per CLAUDE.md workflow)
- Copy this plan to `docs/plans/2026-05-28_learning-board.md` once implementation starts (CLAUDE.md convention).
- Implement: Agent A = backend (#035) + seed (#036) in parallel with Agent B = frontend hook + components. Backend contract above is frozen so frontend can build against it.
- After implementation: spawn code-review agent, then build-check agent (`npm run build`, zero errors/warnings).

## Verification
1. `npm run db:up && npm run db:migrate && npm run db:seed` — confirm topics/tasks seeded; run `db:seed` again and confirm **no duplicates**.
2. Backend: with server running, `curl` each new/extended endpoint — POST/PATCH/DELETE topics, DELETE task, PATCH task with title/topic_id; verify 400 (missing fields), 404 (bad id), 409 (duplicate topic name), and cascade on topic delete.
3. Frontend: `npm run dev`, open Learning Hub — sidebar groups topics by category; selecting a topic shows its Kanban board; drag a card across columns and confirm status persists after reload; add/edit/delete a topic and a task through the modals.
4. `npm run build` — zero errors, zero warnings.
