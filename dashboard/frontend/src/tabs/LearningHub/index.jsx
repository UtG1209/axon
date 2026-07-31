import { useState } from 'react';
import { useLearning } from '../../hooks/useLearning';
import TopicSidebar from '../../components/learning/TopicSidebar';
import KanbanBoard from '../../components/learning/KanbanBoard';
import AllTasksView from '../../components/learning/AllTasksView';
import TaskDetailPanel from '../../components/learning/TaskDetailPanel';
import TopicFormModal from '../../components/learning/TopicFormModal';
import TaskFormModal from '../../components/learning/TaskFormModal';

export default function LearningHub() {
  const {
    topics,
    tasks,
    loading,
    error,
    createTopic,
    updateTopic,
    deleteTopic,
    createTask,
    updateTask,
    deleteTask,
  } = useLearning();

  const [selectedTopicId, setSelectedTopicId] = useState(null);
  const [viewMode, setViewMode] = useState('kanban');
  const [detailTask, setDetailTask] = useState(null);
  const [topicModal, setTopicModal] = useState({ open: false, topic: null });
  const [taskModal, setTaskModal] = useState({ open: false, task: null, prefillTopicId: null });

  const openTopicModal = (topic = null) => setTopicModal({ open: true, topic });
  const openTaskModal = (task = null, prefillTopicId = null) =>
    setTaskModal({ open: true, task, prefillTopicId });

  return (
    <section className="mx-auto max-w-7xl px-4 py-6">
      <header className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">Learning Hub</h2>
        <div className="flex overflow-hidden rounded border border-slate-200 bg-white text-sm">
          {['kanban', 'all'].map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={[
                'px-3 py-1.5 capitalize transition-colors',
                viewMode === mode
                  ? 'bg-slate-900 font-medium text-white'
                  : 'text-slate-600 hover:bg-slate-50',
              ].join(' ')}
            >
              {mode === 'kanban' ? 'Kanban' : 'All Tasks'}
            </button>
          ))}
        </div>
      </header>

      {loading && (
        <p className="mt-4 text-sm text-slate-500">Loading learning data…</p>
      )}

      {error && (
        <p className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-6 md:flex-row">
        <div className="w-full md:w-64 md:shrink-0">
          <TopicSidebar
            topics={topics}
            selectedTopicId={selectedTopicId}
            onSelect={setSelectedTopicId}
            onAddTopic={openTopicModal}
            onEditTopic={(topic) => openTopicModal(topic)}
            onDeleteTopic={async (id) => {
              await deleteTopic(id);
              if (selectedTopicId === id) setSelectedTopicId(null);
            }}
          />
        </div>

        <div className="flex-1">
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
        </div>
      </div>

      <TopicFormModal
        open={topicModal.open}
        onClose={() => setTopicModal({ open: false, topic: null })}
        topic={topicModal.topic}
        onCreate={createTopic}
        onUpdate={updateTopic}
      />
      <TaskFormModal
        open={taskModal.open}
        onClose={() => setTaskModal({ open: false, task: null, prefillTopicId: null })}
        task={taskModal.task}
        topics={topics}
        prefillTopicId={taskModal.prefillTopicId}
        onCreate={createTask}
        onUpdate={updateTask}
      />

      {detailTask && (
        <TaskDetailPanel
          task={tasks.find((t) => t.id === detailTask.id) ?? detailTask}
          topics={topics}
          onClose={() => setDetailTask(null)}
          onUpdateTask={updateTask}
        />
      )}
    </section>
  );
}
