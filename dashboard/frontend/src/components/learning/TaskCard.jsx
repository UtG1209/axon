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

const SOURCE_BADGE = {
  curriculum: 'bg-slate-100 text-slate-600',
  news: 'bg-blue-100 text-blue-700',
  manual: 'bg-green-100 text-green-700',
};

export default function TaskCard({ task, onEdit, onDelete, onOpenDetail }) {
  const badgeClass =
    SOURCE_BADGE[task.source_type] ?? 'bg-slate-100 text-slate-600';

  const handleDragStart = (e) => {
    e.dataTransfer.setData('taskId', String(task.id));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDelete = () => {
    if (window.confirm(`Delete task "${task.title}"?`)) {
      onDelete(task.id);
    }
  };

  const dateLabel = formatDate(task.added_at);

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      className="cursor-grab rounded-lg border border-slate-200 bg-white p-3 shadow-sm hover:border-slate-300 active:cursor-grabbing"
    >
      <button
        type="button"
        onClick={() => onOpenDetail(task)}
        className="text-left text-sm font-medium leading-snug text-slate-900 hover:text-blue-700"
      >
        {task.title}
      </button>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {task.source_type && (
          <span className={`rounded-full px-2 py-0.5 text-xs ${badgeClass}`}>
            {task.source_type}
          </span>
        )}
        {dateLabel && (
          <span className="text-xs text-slate-400">{dateLabel}</span>
        )}
      </div>

      {task.resource_url && (
        <a
          href={task.resource_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block text-xs text-blue-600 hover:underline"
        >
          📎 Resource
        </a>
      )}

      <div className="mt-2 flex justify-end gap-1">
        <button
          type="button"
          onClick={() => onEdit(task)}
          className="rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Edit task"
        >
          ✎
        </button>
        <button
          type="button"
          onClick={handleDelete}
          className="rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-red-50 hover:text-red-600"
          aria-label="Delete task"
        >
          🗑
        </button>
      </div>
    </div>
  );
}
