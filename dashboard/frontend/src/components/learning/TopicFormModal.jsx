import { useEffect, useState } from 'react';
import Modal from '../Modal';

const INPUT_CLASS =
  'w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400';

export default function TopicFormModal({ open, onClose, topic, onCreate, onUpdate }) {
  const isEdit = Boolean(topic);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [nameError, setNameError] = useState('');
  const [submitError, setSubmitError] = useState('');

  // Reset form whenever the modal opens
  useEffect(() => {
    if (open) {
      setName(topic?.name ?? '');
      setCategory(topic?.category ?? '');
      setDescription(topic?.description ?? '');
      setNameError('');
      setSubmitError('');
      setSubmitting(false);
    }
  }, [open, topic]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Name is required.');
      return;
    }
    setNameError('');
    setSubmitError('');
    setSubmitting(true);

    try {
      const payload = {
        name: trimmedName,
        category: category.trim() || undefined,
        description: description.trim() || undefined,
      };

      if (isEdit) {
        await onUpdate(topic.id, payload);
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
    <Modal open={open} onClose={() => { if (!submitting) onClose(); }} title={isEdit ? 'Edit Topic' : 'Add Topic'}>
      <form onSubmit={handleSubmit} noValidate>
        <div className="space-y-4">
          {/* Name */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT_CLASS}
              placeholder="e.g. Transformers"
              disabled={submitting}
            />
            {nameError && (
              <p className="mt-1 text-xs text-red-600">{nameError}</p>
            )}
          </div>

          {/* Category */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Category
            </label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={INPUT_CLASS}
              placeholder="e.g. Deep Learning"
              disabled={submitting}
            />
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
              placeholder="Optional notes about this topic"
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
              {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Topic'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
