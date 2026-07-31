import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../store';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export function useNews(slug) {
  const articles = useStore((s) => s.news.articlesBySlug[slug]) || [];
  const setArticles = useStore((s) => s.setArticles);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const controllerRef = useRef(null);

  const doFetch = useCallback(
    async (signal) => {
      if (!slug) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/api/news/${slug}`, { signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching /api/news/${slug}`);
        }
        const payload = await res.json();
        if (signal.aborted) return;
        setArticles(slug, Array.isArray(payload.articles) ? payload.articles : []);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setError(err.message || 'Failed to load news');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [slug, setArticles]
  );

  useEffect(() => {
    if (!slug) return undefined;

    const stale = useStore.getState().isStale(slug);
    const cached = useStore.getState().news.articlesBySlug[slug];
    const needsFetch = stale || !cached || cached.length === 0;

    if (!needsFetch) return undefined;

    const controller = new AbortController();
    controllerRef.current = controller;
    doFetch(controller.signal);

    return () => controller.abort();
  }, [slug, doFetch]);

  const refetch = useCallback(() => {
    if (controllerRef.current) controllerRef.current.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    return doFetch(controller.signal);
  }, [doFetch]);

  return { articles, loading, error, refetch };
}
