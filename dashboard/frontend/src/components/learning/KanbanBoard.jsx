import { useState } from 'react';
import TaskCard from './TaskCard';

const COLUMNS = [
  { key: 'todo',        label: 'To Do' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'done',        label: 'Done' },
];

export default function KanbanBoard({
  tasks,
  selectedTopicId,
  onUpdateTask,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onOpenDetail,
}) {
  const [dragOverCol, setDragOverCol] = useState(null);

  if (!selectedTopicId) {
    return (
      <div className="flex h-full min-h-[400px] items-center justify-center rounded-lg border-2 border-dashed border-slate-200 text-sm text-slate-400">
        Select a topic from the sidebar.
      </div>
    );
  }

  const filtered = tasks.filter((t) => t.topic_id === selectedTopicId);

  const handleDrop = (e, colKey) => {
    e.preventDefault();
    setDragOverCol(null);
    const taskId = parseInt(e.dataTransfer.getData('taskId'), 10);
    if (taskId) onUpdateTask(taskId, { status: colKey });
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDragEnter = (colKey) => {
    setDragOverCol(colKey);
  };

  const handleDragLeave = (e, colKey) => {
    // Only clear if leaving the column entirely (not entering a child element)
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDragOverCol((prev) => (prev === colKey ? null : prev));
    }
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {COLUMNS.map((col) => {
        const colTasks = filtered.filter((t) => t.status === col.key);
        const isOver = dragOverCol === col.key;

        return (
          <div
            key={col.key}
            className={[
              'flex min-w-[280px] flex-1 flex-col rounded-lg border p-3 transition-colors',
              isOver
                ? 'border-blue-200 bg-blue-50'
                : 'border-slate-200 bg-slate-50',
            ].join(' ')}
            onDragOver={handleDragOver}
            onDragEnter={() => handleDragEnter(col.key)}
            onDragLeave={(e) => handleDragLeave(e, col.key)}
            onDrop={(e) => handleDrop(e, col.key)}
          >
            {/* Column header */}
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  {col.label}
                </span>
                <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-xs font-medium text-slate-600">
                  {colTasks.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onAddTask(selectedTopicId)}
                className="text-xs text-slate-400 hover:text-slate-700"
                aria-label={`Add task to ${col.label}`}
              >
                + Add
              </button>
            </div>

            {/* Task cards */}
            <div className="flex flex-col gap-2">
              {colTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                  onOpenDetail={onOpenDetail}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
