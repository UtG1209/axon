import { create } from 'zustand';

const THIRTY_MIN_MS = 30 * 60 * 1000;

const createNewsSlice = (set, get) => ({
  news: {
    articlesBySlug: {},
    lastFetched: {},
  },
  setArticles: (slug, articles) =>
    set((state) => ({
      news: {
        ...state.news,
        articlesBySlug: { ...state.news.articlesBySlug, [slug]: articles },
        lastFetched: { ...state.news.lastFetched, [slug]: Date.now() },
      },
    })),
  isStale: (slug) => {
    const ts = get().news.lastFetched[slug];
    if (!ts) return true;
    return Date.now() - ts > THIRTY_MIN_MS;
  },
});

const createCvSlice = (set) => ({
  cv: {
    rawCv: '',
    tailoredCv: '',
    jdText: '',
    isStreaming: false,
  },
  setRawCv: (rawCv) =>
    set((state) => ({ cv: { ...state.cv, rawCv } })),
  setTailoredCv: (tailoredCvOrFn) =>
    set((state) => ({
      cv: {
        ...state.cv,
        tailoredCv:
          typeof tailoredCvOrFn === 'function'
            ? tailoredCvOrFn(state.cv.tailoredCv)
            : tailoredCvOrFn,
      },
    })),
  setJdText: (jdText) =>
    set((state) => ({ cv: { ...state.cv, jdText } })),
  setIsStreaming: (isStreaming) =>
    set((state) => ({ cv: { ...state.cv, isStreaming } })),
});

const createLearningSlice = (set) => ({
  learning: {
    topics: [],
    tasks: [],
  },
  setTopics: (topics) =>
    set((state) => ({ learning: { ...state.learning, topics } })),
  setTasks: (tasks) =>
    set((state) => ({ learning: { ...state.learning, tasks } })),
  updateTaskStatus: (taskId, status) =>
    set((state) => ({
      learning: {
        ...state.learning,
        tasks: state.learning.tasks.map((t) =>
          t.id === taskId ? { ...t, status } : t
        ),
      },
    })),
});

const createBookmarksSlice = (set, get) => ({
  bookmarks: {
    bookmarkedIds: new Set(),
  },
  addBookmark: (newsId) =>
    set((state) => {
      const next = new Set(state.bookmarks.bookmarkedIds);
      next.add(newsId);
      return { bookmarks: { bookmarkedIds: next } };
    }),
  removeBookmark: (newsId) =>
    set((state) => {
      const next = new Set(state.bookmarks.bookmarkedIds);
      next.delete(newsId);
      return { bookmarks: { bookmarkedIds: next } };
    }),
  isBookmarked: (newsId) => get().bookmarks.bookmarkedIds.has(newsId),
});

export const useStore = create((set, get) => ({
  ...createNewsSlice(set, get),
  ...createCvSlice(set, get),
  ...createLearningSlice(set, get),
  ...createBookmarksSlice(set, get),
}));
