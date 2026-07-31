import { useEffect, useState } from 'react';
import Modal from '../Modal';

const INPUT_CLASS =
  'w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400';

export default function TaskFormModal({
  open,
  onClose,
  task,
  topics,
  prefillTopicId,
  onCreate,
  onUpdate,
}) {
  const isEdit = Boolean(task);

  const [title, setTitle] = useState('');
  const [topicId, setTopicId] = useState('');
  const [description, setDescription] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [titleError, setTitleError] = useState('');
  const [topicError, setTopicError] = useState('');
  const [submitError, setSubmitError] = useState('');

  // Reset form whenever the modal opens
  useEffect(() => {
    if (open) {
      setTitle(task?.title ?? '');
      setTopicId(
        task?.topic_id != null
          ? String(task.topic_id)
          : prefillTopicId != null
          ? String(prefillTopicId)
          : ''
      );
      setDescription(task?.description ?? '');
      setResourceUrl(task?.resource_url ?? '');
      setTitleError('');
      setTopicError('');
      setSubmitError('');
      setSubmitting(false);
    }
  }, [open, task, prefillTopicId]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    const trimmedTitle = title.trim();
    let hasError = false;

    if (!trimmedTitle) {
      setTitleError('Title is required.');
      hasError = true;
    } else {
      setTitleError('');
    }

    if (!topicId) {
      setTopicError('Please select a topic.');
      hasError = true;
    } else {
      setTopicError('');
    }

    if (hasError) return;

    setSubmitError('');
    setSubmitting(true);

    try {
      const payload = {
        topic_id: Number(topicId),
        title: trimmedTitle,
        description: description.trim() || undefined,
        resource_url: resourceUrl.trim() || undefined,
      };

      if (isEdit) {
        await onUpdate(task.id, payload);
      } else {
        await onCreate(payload);
      }
      onClose();
    } catch (err) {
      setSubmitError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={() => { if (!submitting) onClose(); }} title={isEdit ? 'Edit Task' : 'Add Task'}>
      <form onSubmit={handleSubmit} noValidate>
        <div className="space-y-4">
          {/* Title */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={INPUT_CLASS}
              placeholder="e.g. Read Attention is All You Need"
              disabled={submitting}
            />
            {titleError && (
              <p className="mt-1 text-xs text-red-600">{titleError}</p>
            )}
          </div>

          {/* Topic */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Topic <span className="text-red-500">*</span>
            </label>
            <select
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className={INPUT_CLASS}
              disabled={submitting}
            >
              <option value="">Select a topic…</option>
              {(topics ?? []).map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.name}
                </option>
              ))}
            </select>
            {topicError && (
              <p className="mt-1 text-xs text-red-600">{topicError}</p>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className={INPUT_CLASS}
              placeholder="Optional notes about this task"
              disabled={submitting}
            />
          </div>

          {/* Resource URL */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Resource URL
            </label>
            <input
              type="url"
              value={resourceUrl}
              onChange={(e) => setResourceUrl(e.target.value)}
              className={INPUT_CLASS}
              placeholder="https://arxiv.org/abs/…"
              disabled={submitting}
            />
          </div>

          {/* Submit error */}
          {submitError && (
            <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {submitError}
            </p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Task'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
