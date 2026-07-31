import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../store';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export function useLearning() {
  const topics = useStore((s) => s.learning.topics);
  const tasks = useStore((s) => s.learning.tasks);
  const setTopics = useStore((s) => s.setTopics);
  const setTasks = useStore((s) => s.setTasks);
  const updateTaskStatus = useStore((s) => s.updateTaskStatus);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // ── Initial parallel fetch ────────────────────────────────────────────────
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [topicsRes, tasksRes] = await Promise.all([
          fetch(`${API_BASE}/api/learning/topics`, { signal }),
          fetch(`${API_BASE}/api/learning/tasks`, { signal }),
        ]);

        if (!topicsRes.ok) throw new Error(`HTTP ${topicsRes.status} fetching /api/learning/topics`);
        if (!tasksRes.ok) throw new Error(`HTTP ${tasksRes.status} fetching /api/learning/tasks`);

        const [topicsPayload, tasksPayload] = await Promise.all([
          topicsRes.json(),
          tasksRes.json(),
        ]);

        if (signal.aborted) return;

        setTopics(Array.isArray(topicsPayload.topics) ? topicsPayload.topics : []);
        setTasks(Array.isArray(tasksPayload.tasks) ? tasksPayload.tasks : []);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setError(err.message || 'Failed to load learning data');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // setTopics/setTasks are stable Zustand actions — no need in deps

  // ── Topic actions ─────────────────────────────────────────────────────────

  const createTopic = useCallback(async (body) => {
    const res = await fetch(`${API_BASE}/api/learning/topics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} creating topic`);
    const newTopic = await res.json();
    const current = useStore.getState().learning.topics;
    useStore.getState().setTopics([...current, newTopic]);
    return newTopic;
  }, []);

  const updateTopic = useCallback(async (id, body) => {
    const res = await fetch(`${API_BASE}/api/learning/topics/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} updating topic ${id}`);
    const updatedTopic = await res.json();
    const current = useStore.getState().learning.topics;
    useStore.getState().setTopics(
      current.map((t) => (t.id === id ? updatedTopic : t))
    );
    return updatedTopic;
  }, []);

  const deleteTopic = useCallback(async (id) => {
    const res = await fetch(`${API_BASE}/api/learning/topics/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} deleting topic ${id}`);
    const state = useStore.getState();
    state.setTopics(state.learning.topics.filter((t) => t.id !== id));
    state.setTasks(state.learning.tasks.filter((t) => t.topic_id !== id));
  }, []);

  // ── Task actions ──────────────────────────────────────────────────────────

  const createTask = useCallback(async (body) => {
    const res = await fetch(`${API_BASE}/api/learning/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} creating task`);
    const newTask = await res.json();
    const current = useStore.getState().learning.tasks;
    useStore.getState().setTasks([...current, newTask]);
    return newTask;
  }, []);

  const updateTask = useCallback(async (id, body) => {
    // Optimistic status update
    if (body.status !== undefined) {
      useStore.getState().updateTaskStatus(id, body.status);
    }
    try {
      const res = await fetch(`${API_BASE}/api/learning/tasks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} updating task ${id}`);
      const updatedTask = await res.json();
      // Reconcile with server response
      const current = useStore.getState().learning.tasks;
      useStore.getState().setTasks(
        current.map((t) => (t.id === id ? updatedTask : t))
      );
      return updatedTask;
    } catch (err) {
      // Refetch tasks to reconcile optimistic update on error
      try {
        const refetchRes = await fetch(`${API_BASE}/api/learning/tasks`);
        if (refetchRes.ok) {
          const payload = await refetchRes.json();
          useStore.getState().setTasks(
            Array.isArray(payload.tasks) ? payload.tasks : []
          );
        }
      } catch {
        // ignore refetch error — UI will be stale but we'll throw the original
      }
      throw err;
    }
  }, []);

  const deleteTask = useCallback(async (id) => {
    const res = await fetch(`${API_BASE}/api/learning/tasks/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} deleting task ${id}`);
    const current = useStore.getState().learning.tasks;
    useStore.getState().setTasks(current.filter((t) => t.id !== id));
  }, []);

  return {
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
  };
}
