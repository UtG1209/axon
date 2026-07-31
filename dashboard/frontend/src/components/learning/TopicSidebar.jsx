import { useMemo } from 'react';

export default function TopicSidebar({
  topics,
  selectedTopicId,
  onSelect,
  onAddTopic,
  onEditTopic,
  onDeleteTopic,
}) {
  const grouped = useMemo(
    () =>
      topics.reduce((acc, t) => {
        (acc[t.category || 'General'] ||= []).push(t);
        return acc;
      }, {}),
    [topics]
  );

  const handleDelete = async (topic) => {
    if (!window.confirm(`Delete "${topic.name}" and all its tasks?`)) return;
    try {
      await onDeleteTopic(topic.id);
    } catch (err) {
      alert(`Failed to delete topic: ${err.message}`);
    }
  };

  return (
    <nav className="flex h-full flex-col">
      {topics.length === 0 ? (
        <p className="px-2 py-2 text-sm text-slate-400">No topics yet.</p>
      ) : (
        Object.entries(grouped).map(([category, categoryTopics]) => (
          <div key={category} className="mb-3">
            <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
              {category}
            </p>
            <ul>
              {categoryTopics.map((topic) => {
                const isSelected = topic.id === selectedTopicId;
                return (
                  <li key={topic.id} className="group flex items-center">
                    <button
                      type="button"
                      onClick={() => onSelect(topic.id)}
                      className={[
                        'flex-1 truncate rounded px-2 py-1.5 text-left text-sm transition-colors',
                        isSelected
                          ? 'bg-slate-100 font-medium text-slate-900'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900',
                      ].join(' ')}
                    >
                      {topic.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditTopic(topic)}
                      className="shrink-0 px-1 py-1 text-xs text-slate-400 opacity-0 transition-opacity hover:text-slate-700 group-hover:opacity-100"
                      aria-label={`Edit ${topic.name}`}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(topic)}
                      className="shrink-0 px-1 py-1 text-xs text-slate-400 opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
                      aria-label={`Delete ${topic.name}`}
                    >
                      🗑
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}

      <button
        type="button"
        onClick={onAddTopic}
        className="mt-4 w-full text-left text-sm text-slate-500 hover:text-slate-900"
      >
        + Add topic
      </button>
    </nav>
  );
}
