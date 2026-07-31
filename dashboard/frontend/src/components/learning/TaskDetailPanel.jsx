import { useEffect, useState } from 'react';
import ResourceList from './ResourceList';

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

  useEffect(() => {
    setNotes(task.notes || '');
    setSaveError(null);
  }, [task.id]);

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
      <div className="fixed inset-0 z-40 bg-black/20" onClick={onClose} aria-hidden />
      <aside
        className="fixed right-0 top-0 z-50 h-full w-full max-w-md overflow-y-auto border-l border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <h3 className="pr-4 text-base font-semibold leading-snug text-slate-900">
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
          {saveError && (
            <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {saveError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-500">{topicName}</span>
            {task.source_type && (
              <span className={`rounded-full px-2 py-0.5 text-xs ${SOURCE_BADGE[task.source_type] ?? 'bg-slate-100 text-slate-600'}`}>
                {task.source_type}
              </span>
            )}
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
              Status {savingStatus && <span className="normal-case font-normal text-slate-400">saving…</span>}
            </p>
            <div className="flex overflow-hidden rounded border border-slate-200 text-sm">
              {STATUS_OPTIONS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  disabled={savingStatus}
                  onClick={() => handleStatusChange(value)}
                  className={[
                    'flex-1 py-1.5 transition-colors',
                    task.status === value ? 'bg-slate-900 text-white font-medium' : 'text-slate-600 hover:bg-slate-50',
                    savingStatus ? 'opacity-50 cursor-not-allowed' : '',
                  ].join(' ')}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-6 text-xs text-slate-400">
            {formatDate(task.added_at) && <span>Added {formatDate(task.added_at)}</span>}
            {formatDate(task.completed_at) && <span>Completed {formatDate(task.completed_at)}</span>}
          </div>

          {task.description && (
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Description</p>
              <p className="text-sm leading-relaxed text-slate-700">{task.description}</p>
            </div>
          )}

          {task.source_type === 'news' && (
            <div className="space-y-1 rounded border border-blue-100 bg-blue-50 px-3 py-3 text-sm">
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

          {task.resource_url && (
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Resource</p>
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

          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">
              Notes {savingNotes && <span className="normal-case font-normal text-slate-400">saving…</span>}
            </p>
            <textarea
              className="w-full resize-none rounded border border-slate-200 p-2 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-400"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={handleNotesSave}
              placeholder="Add notes…"
            />
          </div>

          <div className="border-t border-slate-100 pt-4">
            <ResourceList taskId={task.id} />
          </div>
        </div>
      </aside>
    </>
  );
}
