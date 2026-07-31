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
