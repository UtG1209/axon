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
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Article</p>
            <p className="rounded bg-slate-50 px-3 py-2 text-sm leading-snug text-slate-700">
              {article?.title}
            </p>
          </div>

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
