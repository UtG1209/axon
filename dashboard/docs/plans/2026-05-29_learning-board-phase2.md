# Learning Board Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the Learning Hub with a flat "All Tasks" view, a task detail panel with inline editing, resource CRUD backed by the DB, and an "Add to Learn" button on news article cards.

**Architecture:** All four features share the existing `useLearning` hook and Zustand store for task/topic state. Resources are fetched fresh per panel open (local state only — not in Zustand). The backend gets one new route group (`/tasks/:id/resources`, `/resources/:id`) plus an extended `POST /tasks` that accepts `source_type`, `reason`, `source_article_url`, and `company_source`. The `AddToLearnModal` reads topics directly from `useStore.getState()` so it works from any page without re-fetching.

**Tech Stack:** React 18, Tailwind CSS, Zustand, fetch + AbortController, Node.js + Express, pg parameterised queries

---

## File Structure

### New files to create
| Path | Purpose |
|------|---------|
| `frontend/src/components/learning/AllTasksView.jsx` | Flat filterable table of all tasks (#018c) |
| `frontend/src/components/learning/TaskDetailPanel.jsx` | Right panel with status selector, notes, resources (#018d + #018e) |
| `frontend/src/components/learning/ResourceList.jsx` | Resource CRUD sub-section inside detail panel (#018e) |
| `frontend/src/components/AddToLearnModal.jsx` | Modal triggered from ArticleCard to create a news-sourced task (#018f) |

### Files to modify
| Path | What changes |
|------|-------------|
| `backend/src/routes/learning.js` | Extend `POST /tasks`; add resource CRUD routes |
| `frontend/src/tabs/LearningHub/index.jsx` | Add view-mode toggle (Kanban / All Tasks), wire TaskDetailPanel |
| `frontend/src/components/learning/KanbanBoard.jsx` | Pass `onOpenDetail` down to TaskCard |
| `frontend/src/components/learning/TaskCard.jsx` | Make title a button that opens detail panel |
| `frontend/src/components/ArticleCard.jsx` | Accept `companySlug` prop; add "+ Learn" button |
| `frontend/src/components/ArticleList.jsx` | Pass `companySlug` through to ArticleCard |
| `frontend/src/tabs/CompanyTab/index.jsx` | Pass `slug` as `companySlug` to ArticleList |

---

## Task 1: Extend backend — resource CRUD + extended POST /tasks

**Files:**
- Modify: `backend/src/routes/learning.js`

- [ ] **Step 1: Extend `POST /tasks` to accept news fields**

Replace the existing `POST /tasks` handler body (lines 34–50) with:
```js
router.post('/tasks', async (req, res, next) => {
  try {
    const {
      topic_id, title,
      description = null, resource_url = null,
      source_type = 'manual', reason = null,
      source_article_url = null, company_source = null,
    } = req.body || {};

    if (!topic_id || !title)
      return res.status(400).json({ error: 'topic_id and title are required' });
    if (!['manual', 'curriculum', 'news'].includes(source_type))
      return res.status(400).json({ error: 'source_type must be manual|curriculum|news' });

    const { rows } = await query(
      `INSERT INTO learning_tasks
         (topic_id, title, description, resource_url, source_type,
          reason, source_article_url, company_source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [topic_id, title, description, resource_url,
       source_type, reason, source_article_url, company_source]
    );
    res.status(201).json(rows[0]);
  } catch (err) { next(err); }
});
```

- [ ] **Step 2: Add resource GET + POST routes**

Add after the `DELETE /tasks/:id` handler and before the `// ── Topics write endpoints` comment:
```js
// ── Resources ─────────────────────────────────────────────────────────────────

router.get('/tasks/:id/resources', async (req, res, next) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    if (!Number.isInteger(taskId) || taskId < 1)
      return res.status(400).json({ error: 'id must be a positive integer' });
    const taskCheck = await query('SELECT id FROM learning_tasks WHERE id = $1', [taskId]);
    if (taskCheck.rows.length === 0) return res.status(404).json({ error: 'Task not found' });
    const { rows } = await query(
      `SELECT id, task_id, url, title, notes, saved_at
         FROM learning_task_resources WHERE task_id = $1 ORDER BY saved_at DESC`,
      [taskId]
    );
    res.json({ count: rows.length, resources: rows });
  } catch (err) { next(err); }
});

router.post('/tasks/:id/resources', async (req, res, next) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    if (!Number.isInteger(taskId) || taskId < 1)
      return res.status(400).json({ error: 'id must be a positive integer' });
    const { url, title = null, notes = null } = req.body || {};
    if (!url) return res.status(400).json({ error: 'url is required' });
    const taskCheck = await query('SELECT id FROM learning_tasks WHERE id = $1', [taskId]);
    if (taskCheck.rows.length === 0) return res.status(404).json({ error: 'Task not found' });
    const { rows } = await query(
      `INSERT INTO learning_task_resources (task_id, url, title, notes)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [taskId, url, title, notes]
    );
    res.status(201).json(rows[0]);
  } catch (err) { next(err); }
});
```

- [ ] **Step 3: Add resource PATCH + DELETE routes**

Add immediately after the routes from Step 2:
```js
router.patch('/resources/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id < 1)
      return res.status(400).json({ error: 'id must be a positive integer' });
    const body = req.body || {};
    const setClauses = [];
    const params = [];
    for (const field of ['url', 'title', 'notes']) {
      if (field in body) {
        params.push(body[field] ?? null);
        setClauses.push(`${field} = $${params.length}`);
      }
    }
    if (setClauses.length === 0)
      return res.status(400).json({ error: 'No updatable fields provided' });
    params.push(id);
    const { rows } = await query(
      `UPDATE learning_task_resources SET ${setClauses.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Resource not found' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

router.delete('/resources/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id < 1)
      return res.status(400).json({ error: 'id must be a positive integer' });
    const { rows } = await query(
      'DELETE FROM learning_task_resources WHERE id = $1 RETURNING id',
      [id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Resource not found' });
    res.status(204).end();
  } catch (err) { next(err); }
});
```

- [ ] **Step 4: Smoke test (server running)**
```bash
# Create a resource (use a real task id from your DB)
curl -s -X POST http://localhost:3001/api/learning/tasks/1/resources \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com","title":"Test resource","notes":"My notes"}' | jq

# Get resources
curl -s http://localhost:3001/api/learning/tasks/1/resources | jq

# Test 400 (missing url)
curl -s -X POST http://localhost:3001/api/learning/tasks/1/resources \
  -H "Content-Type: application/json" -d '{}' | jq
# Expected: {"error":"url is required"}
```

- [ ] **Step 5: Commit**
```bash
git add backend/src/routes/learning.js
git commit -m "feat(backend): extend POST /tasks with news fields; add resource CRUD routes"
```

---

## Task 2: "All Tasks" flat view (#018c)

**Files:**
- Create: `frontend/src/components/learning/AllTasksView.jsx`
- Modify: `frontend/src/tabs/LearningHub/index.jsx`

- [ ] **Step 1: Create `AllTasksView.jsx`**

```jsx
import { useMemo, useState } from 'react';

const SOURCE_BADGE = {
  curriculum: 'bg-slate-100 text-slate-600',
  news: 'bg-blue-100 text-blue-700',
  manual: 'bg-green-100 text-green-700',
};
const STATUS_BADGE = {
  todo: 'bg-yellow-100 text-yellow-700',
  in_progress: 'bg-indigo-100 text-indigo-700',
  done: 'bg-emerald-100 text-emerald-700',
};
const STATUS_LABEL = { todo: 'To Do', in_progress: 'In Progress', done: 'Done' };

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—'
    : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

const SEL = 'rounded border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400';

export default function AllTasksView({ tasks, topics, onOpenDetail }) {
  const [filterTopic, setFilterTopic] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSource, setFilterSource] = useState('');

  const topicMap = useMemo(
    () => Object.fromEntries(topics.map((t) => [t.id, t.name])),
    [topics]
  );

  const filtered = useMemo(() => tasks.filter((t) => {
    if (filterTopic && String(t.topic_id) !== filterTopic) return false;
    if (filterStatus && t.status !== filterStatus) return false;
    if (filterSource && t.source_type !== filterSource) return false;
    return true;
  }), [tasks, filterTopic, filterStatus, filterSource]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select value={filterTopic} onChange={(e) => setFilterTopic(e.target.value)} className={SEL}>
          <option value="">All Topics</option>
          {topics.map((t) => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={SEL}>
          <option value="">All Statuses</option>
          <option value="todo">To Do</option>
          <option value="in_progress">In Progress</option>
          <option value="done">Done</option>
        </select>
        <select value={filterSource} onChange={(e) => setFilterSource(e.target.value)} className={SEL}>
          <option value="">All Sources</option>
          <option value="curriculum">Curriculum</option>
          <option value="news">News</option>
          <option value="manual">Manual</option>
        </select>
        <span className="ml-auto text-xs text-slate-400">
          {filtered.length} task{filtered.length !== 1 ? 's' : ''}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-slate-200 py-12 text-center text-sm text-slate-400">
          No tasks match the current filters.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Topic</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((task) => (
                <tr
                  key={task.id}
                  onClick={() => onOpenDetail(task)}
                  className="cursor-pointer transition-colors hover:bg-slate-50"
                >
                  <td className="max-w-xs truncate px-4 py-3 font-medium text-slate-900">
                    {task.title}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {topicMap[task.topic_id] ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_BADGE[task.status] ?? 'bg-slate-100 text-slate-600'}`}>
                      {STATUS_LABEL[task.status] ?? task.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {task.source_type && (
                      <span className={`rounded-full px-2 py-0.5 text-xs ${SOURCE_BADGE[task.source_type] ?? 'bg-slate-100 text-slate-600'}`}>
                        {task.source_type}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{formatDate(task.added_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Update `LearningHub/index.jsx`**

Add these imports at the top:
```jsx
import AllTasksView from '../../components/learning/AllTasksView';
```

Add these state variables after the existing `useState` calls:
```jsx
const [viewMode, setViewMode] = useState('kanban'); // 'kanban' | 'all'
const [detailTask, setDetailTask] = useState(null);
```

Replace the `<header>` block with:
```jsx
<header className="flex items-center justify-between">
  <h2 className="text-2xl font-semibold">Learning Hub</h2>
  <div className="flex rounded border border-slate-200 bg-white overflow-hidden text-sm">
    {['kanban', 'all'].map((mode) => (
      <button
        key={mode}
        type="button"
        onClick={() => setViewMode(mode)}
        className={[
          'px-3 py-1.5 transition-colors capitalize',
          viewMode === mode
            ? 'bg-slate-900 text-white font-medium'
            : 'text-slate-600 hover:bg-slate-50',
        ].join(' ')}
      >
        {mode === 'kanban' ? 'Kanban' : 'All Tasks'}
      </button>
    ))}
  </div>
</header>
```

In the right pane (where `<KanbanBoard>` is), wrap with a conditional:
```jsx
{viewMode === 'kanban' ? (
  <KanbanBoard
    tasks={tasks}
    selectedTopicId={selectedTopicId}
    onUpdateTask={updateTask}
    onAddTask={(topicId) => openTaskModal(null, topicId)}
    onEditTask={(task) => openTaskModal(task)}
    onDeleteTask={deleteTask}
    onOpenDetail={(task) => setDetailTask(task)}
  />
) : (
  <AllTasksView
    tasks={tasks}
    topics={topics}
    onOpenDetail={(task) => setDetailTask(task)}
  />
)}
```

- [ ] **Step 3: Commit**
```bash
git add frontend/src/components/learning/AllTasksView.jsx \
        frontend/src/tabs/LearningHub/index.jsx
git commit -m "feat(learning): flat All Tasks view with topic/status/source filters (#018c)"
```

---

## Task 3: Task detail panel (#018d)

**Files:**
- Create: `frontend/src/components/learning/TaskDetailPanel.jsx`
- Modify: `frontend/src/components/learning/KanbanBoard.jsx`
- Modify: `frontend/src/components/learning/TaskCard.jsx`
- Modify: `frontend/src/tabs/LearningHub/index.jsx`

- [ ] **Step 1: Create `TaskDetailPanel.jsx`**

```jsx
import { useEffect, useRef, useState } from 'react';

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
];

const SOURCE_BADGE = {
  curriculum: 'bg-slate-100 text-slate-600',
  news: 'bg-blue-100 text-blue-700',
  manual: 'bg-green-100 text-green-700',
};

function formatDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null
    : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function TaskDetailPanel({ task, topics, onClose, onUpdateTask }) {
  const [notes, setNotes] = useState(task.notes || '');
  const [savingNotes, setSavingNotes] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // Reset notes when task changes
  useEffect(() => {
    setNotes(task.notes || '');
    setSaveError(null);
  }, [task.id]);

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const topicName = topics.find((t) => t.id === task.topic_id)?.name ?? '—';

  const handleStatusChange = async (newStatus) => {
    if (newStatus === task.status || savingStatus) return;
    setSavingStatus(true);
    setSaveError(null);
    try {
      await onUpdateTask(task.id, { status: newStatus });
    } catch (err) {
      setSaveError(`Status save failed: ${err.message}`);
    } finally {
      setSavingStatus(false);
    }
  };

  const handleNotesSave = async () => {
    const trimmed = notes.trim() || null;
    if (trimmed === (task.notes || null)) return;
    setSavingNotes(true);
    setSaveError(null);
    try {
      await onUpdateTask(task.id, { notes: trimmed });
    } catch (err) {
      setSaveError(`Notes save failed: ${err.message}`);
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/20"
        onClick={onClose}
        aria-hidden
      />
      {/* Panel */}
      <aside
        className="fixed right-0 top-0 z-50 h-full w-full max-w-md overflow-y-auto border-l border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <h3 className="text-base font-semibold leading-snug text-slate-900 pr-4">
            {task.title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close panel"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-5 px-5 py-4">
          {/* Error */}
          {saveError && (
            <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {saveError}
            </p>
          )}

          {/* Meta row */}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-500">{topicName}</span>
            {task.source_type && (
              <span className={`rounded-full px-2 py-0.5 text-xs ${SOURCE_BADGE[task.source_type] ?? 'bg-slate-100 text-slate-600'}`}>
                {task.source_type}
              </span>
            )}
          </div>

          {/* Status selector */}
          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
              Status {savingStatus && <span className="normal-case font-normal text-slate-400">saving…</span>}
            </p>
            <div className="flex rounded border border-slate-200 overflow-hidden text-sm">
              {STATUS_OPTIONS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  disabled={savingStatus}
                  onClick={() => handleStatusChange(value)}
                  className={[
                    'flex-1 py-1.5 transition-colors',
                    task.status === value
                      ? 'bg-slate-900 text-white font-medium'
                      : 'text-slate-600 hover:bg-slate-50',
                    savingStatus ? 'opacity-50 cursor-not-allowed' : '',
                  ].join(' ')}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Dates */}
          <div className="flex gap-6 text-xs text-slate-400">
            {formatDate(task.added_at) && <span>Added {formatDate(task.added_at)}</span>}
            {formatDate(task.completed_at) && <span>Completed {formatDate(task.completed_at)}</span>}
          </div>

          {/* Description */}
          {task.description && (
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">
                Description
              </p>
              <p className="text-sm text-slate-700 leading-relaxed">{task.description}</p>
            </div>
          )}

          {/* News fields */}
          {task.source_type === 'news' && (
            <div className="rounded border border-blue-100 bg-blue-50 px-3 py-3 text-sm space-y-1">
              {task.reason && <p className="text-blue-800">{task.reason}</p>}
              {task.company_source && (
                <p className="text-xs text-blue-500">Source: {task.company_source}</p>
              )}
              {task.source_article_url && (
                <a
                  href={task.source_article_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-600 underline underline-offset-2 hover:text-blue-800"
                >
                  View source article →
                </a>
              )}
            </div>
          )}

          {/* Legacy resource_url */}
          {task.resource_url && (
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">
                Resource
              </p>
              <a
                href={task.resource_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-slate-700 underline underline-offset-2 hover:text-slate-900"
              >
                {task.resource_url}
              </a>
            </div>
          )}

          {/* Notes */}
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">
              Notes {savingNotes && <span className="normal-case font-normal text-slate-400">saving…</span>}
            </p>
            <textarea
              className="w-full rounded border border-slate-200 p-2 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={handleNotesSave}
              placeholder="Add notes…"
            />
          </div>

          {/* ResourceList — wired in Task 4 */}
          <div className="border-t border-slate-100 pt-4">
            {/* ResourceList taskId={task.id} */}
            <p className="text-xs text-slate-400">[Resource log — wired in Task 4]</p>
          </div>
        </div>
      </aside>
    </>
  );
}
```

- [ ] **Step 2: Update `KanbanBoard.jsx`**

Add `onOpenDetail` to destructured props. Pass `onOpenDetail={onOpenDetail}` to each `<TaskCard>` element.

- [ ] **Step 3: Update `TaskCard.jsx`**

Add `onOpenDetail` to props. Find the element rendering `task.title` and change it to a button:
```jsx
<button
  type="button"
  onClick={() => onOpenDetail(task)}
  className="text-left text-sm font-medium leading-snug text-slate-900 hover:text-blue-700"
>
  {task.title}
</button>
```

- [ ] **Step 4: Mount `TaskDetailPanel` in `LearningHub/index.jsx`**

Add import:
```jsx
import TaskDetailPanel from '../../components/learning/TaskDetailPanel';
```

Add just before the closing `</section>` tag:
```jsx
{detailTask && (
  <TaskDetailPanel
    task={tasks.find((t) => t.id === detailTask.id) ?? detailTask}
    topics={topics}
    onClose={() => setDetailTask(null)}
    onUpdateTask={updateTask}
  />
)}
```

Using `tasks.find(...)` ensures the panel always shows the latest Zustand state after status/notes changes rather than the stale snapshot in `detailTask`.

- [ ] **Step 5: Commit**
```bash
git add frontend/src/components/learning/TaskDetailPanel.jsx \
        frontend/src/components/learning/KanbanBoard.jsx \
        frontend/src/components/learning/TaskCard.jsx \
        frontend/src/tabs/LearningHub/index.jsx
git commit -m "feat(learning): task detail panel with inline status + notes editing (#018d)"
```

---

## Task 4: Learning log — resource CRUD (#018e)

**Files:**
- Create: `frontend/src/components/learning/ResourceList.jsx`
- Modify: `frontend/src/components/learning/TaskDetailPanel.jsx`

- [ ] **Step 1: Create `ResourceList.jsx`**

```jsx
import { useCallback, useEffect, useState } from 'react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

function ResourceRow({ resource, onSave, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState(resource.url);
  const [title, setTitle] = useState(resource.title || '');
  const [notes, setNotes] = useState(resource.notes || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!url.trim()) return;
    setSaving(true);
    try {
      await onSave(resource.id, { url: url.trim(), title: title.trim() || null, notes: notes.trim() || null });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <li className="space-y-1.5 rounded border border-slate-200 p-3 bg-slate-50">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="URL (required)"
          className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
        />
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (optional)"
          className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
        />
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes (optional)"
          rows={2}
          className="w-full rounded border border-slate-300 px-2 py-1 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-slate-400"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={!url.trim() || saving}
            className="rounded bg-slate-800 px-2 py-1 text-xs text-white hover:bg-slate-700 disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="flex items-start justify-between gap-2 py-2">
      <div className="min-w-0">
        <a
          href={resource.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-slate-800 underline underline-offset-2 hover:text-slate-600 truncate block"
        >
          {resource.title || resource.url}
        </a>
        {resource.notes && (
          <p className="mt-0.5 text-xs text-slate-400 leading-snug">{resource.notes}</p>
        )}
      </div>
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          aria-label="Edit resource"
        >
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536M9 13l6.586-6.586a2 2 0 012.828 2.828L11.828 15.828a4 4 0 01-1.414.828l-3 1 1-3a4 4 0 01.828-1.414z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Delete this resource?')) onDelete(resource.id);
          }}
          className="rounded p-1 text-slate-400 hover:text-red-600 hover:bg-red-50"
          aria-label="Delete resource"
        >
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
    </li>
  );
}

export default function ResourceList({ taskId }) {
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [addUrl, setAddUrl] = useState('');
  const [addTitle, setAddTitle] = useState('');
  const [addNotes, setAddNotes] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`${API_BASE}/api/learning/tasks/${taskId}/resources`, { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(({ resources: r }) => setResources(Array.isArray(r) ? r : []))
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [taskId]);

  const handleAdd = async () => {
    if (!addUrl.trim() || adding) return;
    setAdding(true);
    try {
      const res = await fetch(`${API_BASE}/api/learning/tasks/${taskId}/resources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: addUrl.trim(),
          title: addTitle.trim() || null,
          notes: addNotes.trim() || null,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const newResource = await res.json();
      setResources((prev) => [newResource, ...prev]);
      setAddUrl('');
      setAddTitle('');
      setAddNotes('');
      setShowForm(false);
    } catch (err) {
      setError(`Failed to add resource: ${err.message}`);
    } finally {
      setAdding(false);
    }
  };

  const handleSave = useCallback(async (id, body) => {
    const res = await fetch(`${API_BASE}/api/learning/resources/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const updated = await res.json();
    setResources((prev) => prev.map((r) => (r.id === id ? updated : r)));
  }, []);

  const handleDelete = useCallback(async (id) => {
    const res = await fetch(`${API_BASE}/api/learning/resources/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    setResources((prev) => prev.filter((r) => r.id !== id));
  }, []);

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
          Study Resources
        </p>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50"
        >
          {showForm ? 'Cancel' : '+ Add'}
        </button>
      </div>

      {error && (
        <p className="mb-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700">
          {error}
        </p>
      )}

      {showForm && (
        <div className="mb-3 space-y-1.5 rounded border border-slate-200 p-3 bg-slate-50">
          <input
            type="url"
            value={addUrl}
            onChange={(e) => setAddUrl(e.target.value)}
            placeholder="URL (required)"
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
          <input
            type="text"
            value={addTitle}
            onChange={(e) => setAddTitle(e.target.value)}
            placeholder="Title (optional)"
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
          <textarea
            value={addNotes}
            onChange={(e) => setAddNotes(e.target.value)}
            placeholder="Notes (optional)"
            rows={2}
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={!addUrl.trim() || adding}
            className="rounded bg-slate-800 px-2 py-1 text-xs text-white hover:bg-slate-700 disabled:opacity-40"
          >
            {adding ? 'Adding…' : 'Add Resource'}
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-400">Loading resources…</p>
      ) : resources.length === 0 ? (
        <p className="text-xs text-slate-400">No resources yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {resources.map((r) => (
            <ResourceRow key={r.id} resource={r} onSave={handleSave} onDelete={handleDelete} />
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Wire `ResourceList` into `TaskDetailPanel.jsx`**

Add import at top of the file:
```jsx
import ResourceList from './ResourceList';
```

Replace the placeholder comment block at the bottom of the panel:
```jsx
// OLD:
{/* ResourceList — wired in Task 4 */}
<div className="border-t border-slate-100 pt-4">
  {/* ResourceList taskId={task.id} */}
  <p className="text-xs text-slate-400">[Resource log — wired in Task 4]</p>
</div>

// NEW:
<div className="border-t border-slate-100 pt-4">
  <ResourceList taskId={task.id} />
</div>
```

- [ ] **Step 3: Commit**
```bash
git add frontend/src/components/learning/ResourceList.jsx \
        frontend/src/components/learning/TaskDetailPanel.jsx
git commit -m "feat(learning): resource CRUD learning log in task detail panel (#018e)"
```

---

## Task 5: "Add to Learn" button on news cards (#018f)

**Files:**
- Create: `frontend/src/components/AddToLearnModal.jsx`
- Modify: `frontend/src/components/ArticleCard.jsx`
- Modify: `frontend/src/components/ArticleList.jsx`
- Modify: `frontend/src/tabs/CompanyTab/index.jsx`

- [ ] **Step 1: Create `AddToLearnModal.jsx`**

```jsx
import { useState } from 'react';
import { useStore } from '../store';
import Modal from './Modal';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export default function AddToLearnModal({ open, onClose, article, companySlug }) {
  const topics = useStore((s) => s.learning.topics);
  const [topicId, setTopicId] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleClose = () => {
    if (submitting) return;
    setTopicId('');
    setReason('');
    setError(null);
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!topicId || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/learning/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic_id: Number(topicId),
          title: article.title,
          source_type: 'news',
          reason: reason.trim() || null,
          source_article_url: article.url,
          company_source: companySlug ?? null,
        }),
      });
      if (!res.ok) {
        const { error: msg } = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(msg || `HTTP ${res.status}`);
      }
      const newTask = await res.json();
      // Update Zustand tasks store
      const state = useStore.getState();
      state.setTasks([...state.learning.tasks, newTask]);
      handleClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title="Add to Learning Hub">
      {topics.length === 0 ? (
        <p className="text-sm text-slate-600">
          Open the <strong>Learning Hub</strong> tab first so topics can load, then come back.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Article title */}
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">
              Article
            </p>
            <p className="rounded bg-slate-50 px-3 py-2 text-sm text-slate-700 leading-snug">
              {article?.title}
            </p>
          </div>

          {/* Topic dropdown */}
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400">
              Topic *
            </label>
            <select
              required
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="">Select a topic…</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {/* Reason */}
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400">
              Why do you want to learn this? (optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Understand the new fine-tuning technique"
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>

          {error && (
            <p className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!topicId || submitting}
              className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
            >
              {submitting ? 'Adding…' : 'Add to Learn'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
```

- [ ] **Step 2: Update `ArticleCard.jsx`**

The current component wraps everything in a bare `<a>`. A `<button>` cannot be a valid child of `<a>`, so convert the outer to a `<div>` and move the link inside. Replace the entire file:
```jsx
import { useState } from 'react';
import AddToLearnModal from './AddToLearnModal';

function formatDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function ArticleCard({ article, companySlug }) {
  const [modalOpen, setModalOpen] = useState(false);
  const dateLabel = formatDate(article.publishedAt);

  return (
    <>
      <div className="flex h-full flex-col rounded-lg border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm">
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1"
        >
          <h3 className="text-base font-semibold leading-snug text-slate-900">
            {article.title}
          </h3>
          {article.summary ? (
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {article.summary}
            </p>
          ) : null}
        </a>
        <div className="mt-auto flex items-center justify-between pt-3 text-xs text-slate-400">
          <span>
            {article.source ? article.source : 'Unknown source'}
            {dateLabel ? ` · ${dateLabel}` : null}
          </span>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="ml-2 shrink-0 rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-500 hover:border-blue-400 hover:text-blue-600 transition-colors"
            aria-label="Add to Learning Hub"
          >
            + Learn
          </button>
        </div>
      </div>

      <AddToLearnModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        article={article}
        companySlug={companySlug}
      />
    </>
  );
}
```

- [ ] **Step 3: Update `ArticleList.jsx`**

Add `companySlug` to props, pass it to `<ArticleCard>`:
```jsx
// Old:
export default function ArticleList({ category, articles, loading, error }) {
// ...
<ArticleCard key={a.id} article={a} />

// New:
export default function ArticleList({ category, articles, loading, error, companySlug }) {
// ...
<ArticleCard key={a.id} article={a} companySlug={companySlug} />
```

- [ ] **Step 4: Update `CompanyTab/index.jsx`**

Pass `companySlug={slug}` to `<ArticleList>`:
```jsx
// Old:
<ArticleList category={active} articles={articles} loading={loading} error={error} />

// New:
<ArticleList category={active} articles={articles} loading={loading} error={error} companySlug={slug} />
```

- [ ] **Step 5: Build check**
```bash
npm run build --prefix frontend
# Expected: zero errors, zero warnings
```

- [ ] **Step 6: Commit**
```bash
git add frontend/src/components/AddToLearnModal.jsx \
        frontend/src/components/ArticleCard.jsx \
        frontend/src/components/ArticleList.jsx \
        frontend/src/tabs/CompanyTab/index.jsx
git commit -m "feat(learning): Add to Learn button on news cards (#018f)"
```

---

## Self-Review

**Spec coverage:**
- #018c All Tasks flat view with filters — Task 2 ✓
- #018d Task detail panel with bidirectional status selector + notes — Task 3 ✓
- #018e Learning log resource CRUD — Task 4 ✓
- #018f "Add to Learn" on news cards — Task 5 ✓
- Backend resource CRUD routes — Task 1 ✓
- Extended POST /tasks with news fields — Task 1 ✓

**Placeholder scan:** No TBD, no "add appropriate handling". All code blocks are complete.

**Gotchas respected:**
- `added_at` (tasks), `saved_at` (resources) column names used throughout ✓
- `POST /tasks` still returns raw row (not wrapped) — `AddToLearnModal` reads `res.json()` directly ✓
- `useStore.getState()` used for one-shot reads inside async callbacks ✓
- No `<button>` inside `<a>` — ArticleCard outer element converted to `<div>` ✓
- Topics empty fallback in AddToLearnModal ✓
- AbortController in ResourceList for cleanup on taskId change/unmount ✓
- No new npm packages ✓
