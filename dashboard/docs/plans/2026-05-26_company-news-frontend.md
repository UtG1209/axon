# Company News — Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Sibling plan:** This is the **frontend half** of the Company News feature. The backend half (`docs/plans/2026-05-26_company-news-backend.md`) freezes the API contract this plan consumes. The two plans are independently executable.

---

## Context

The scaffold (`docs/plans/2026-05-26_backend-frontend-scaffold.md`) leaves the frontend with a `CompanyTab` that renders a "{category} coming soon" placeholder under each of the 6 sub-tabs and a Zustand `news` slice that nothing writes to yet. This plan replaces that placeholder with real, slug-driven article rendering.

It consumes the backend contract frozen in the backend plan:

```ts
GET /api/news/:slug → {
  slug: string,
  count: number,
  cached: boolean,
  articles: Array<{
    id: number,
    title: string,
    url: string,
    publishedAt: string | null,   // ISO 8601
    source: string | null,
    summary: string,
    category: 'models' | 'products' | 'developments' | 'research' | 'funding'
  }>
}
```

**Outcome after this plan:** Visiting `/company/anthropic` triggers a fetch to `/api/news/anthropic`, populates the Zustand cache (30-min TTL), and renders article cards under each of the 5 news sub-tabs filtered by `category`. Switching to `/company/google` triggers a separate fetch — no re-fetch when switching back within 30 min. Loading and error states are visible. The Ecosystem sub-tab keeps its "coming soon" stub (covered separately by task `#016`).

**Prerequisites:**
- Scaffold plan implemented (`backend/src/`, `frontend/src/`, `docker-compose.yml`, root `npm start` working).
- Backend Company News plan implemented end-to-end ideally — but the frontend can be developed and smoke-tested against the scaffold's empty-array stub too (the UI will simply show "No X news yet" everywhere). Real articles only appear once the backend plan is also done.

**Why split from backend:** Frontend and backend talk through a single REST endpoint with a frozen response shape. Either side can be built and verified in isolation, halving plan size and review surface. Same pattern we'll repeat for every feature.

---

**Goal:** Deliver TASKS.md `#013` (CompanyTab rendering real data) + `#014` (`useNews` hook) — a working news UI: hook fetches per-slug, caches in Zustand (30-min TTL), CompanyTab filters by category and renders article cards.

**Architecture:**
1. **`frontend/src/hooks/useNews.js`** — subscribes to the Zustand `news` slice for the given slug, fetches `/api/news/:slug` on mount (or when slug changes) if no cached articles or cache is stale, writes results back via `setArticles`. Returns `{ articles, loading, error, refetch }`. Uses `AbortController` for cleanup so a slug switch mid-fetch doesn't trigger state updates after unmount.
2. **`frontend/src/components/ArticleCard.jsx`** — presentational. One card per article: title (linked), summary, source, formatted publish date. External links open in a new tab with `rel="noopener noreferrer"`.
3. **`frontend/src/components/ArticleList.jsx`** — given `(articles, category, loading, error)`, filters articles by `category` and renders a responsive grid of `ArticleCard`s. Handles three explicit states: initial-loading (no cached data), error, empty-after-load.
4. **Modify `frontend/src/tabs/CompanyTab/index.jsx`** — wire `useNews(slug)`, route 5 news sub-tabs through `ArticleList`, keep the `ecosystem` sub-tab on the existing placeholder until task `#016`.

**Out of scope (separate tasks, do not bundle):**
- `#013c` Search/filter within feed
- `#013d` Auto-refresh polling + manual refresh button (`refetch` is exposed by the hook but no UI button is added here)
- `#022` Bookmark / mark-as-read
- `#016` Ecosystem sub-tab content

**Tech Stack:** React 18 + Vite (ESM) + Zustand 4 + React Router v6 + Tailwind. No new dependencies — everything is already installed by the scaffold.

---

## Task 1: `useNews` hook — fetch, cache, AbortController cleanup

**TASKS.md ID:** `#014`

**Files:**
- Create: `frontend/src/hooks/useNews.js`

- [ ] **Step 1: Create `frontend/src/hooks/useNews.js`**

  ```js
  // Fetches /api/news/:slug, caches the result in the Zustand news slice
  // with a 30-min TTL, and exposes { articles, loading, error, refetch }.
  //
  // Cache strategy:
  //   - Articles for the slug live in the store (articlesBySlug[slug]).
  //   - lastFetched[slug] tracks freshness; isStale(slug) returns true when
  //     either there is no timestamp or the entry is > 30 min old.
  //   - On mount / slug change: if cache is stale OR empty → fetch.
  //   - On unmount or slug change: abort the in-flight request so state
  //     never updates on an unmounted component (GOTCHAS.md: isMounted guard).

  import { useCallback, useEffect, useRef, useState } from 'react';
  import { useStore } from '../store';

  const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

  export function useNews(slug) {
    const articles = useStore((s) => s.news.articlesBySlug[slug]) || [];
    const setArticles = useStore((s) => s.setArticles);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    // Hold the latest AbortController so refetch() can cancel a prior in-flight call.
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

      // Read isStale via getState so the effect does not re-subscribe on every
      // lastFetched change (it only needs to evaluate once per slug switch).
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
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add frontend/src/hooks/useNews.js
  git commit -m "feat(news): add useNews hook with Zustand cache + AbortController cleanup"
  ```

---

## Task 2: `ArticleCard` + `ArticleList` components

**TASKS.md ID:** `#013` (presentational half)

**Files:**
- Create: `frontend/src/components/ArticleCard.jsx`
- Create: `frontend/src/components/ArticleList.jsx`

- [ ] **Step 1: Create `frontend/src/components/ArticleCard.jsx`**

  ```jsx
  // Single news article card. External link opens in a new tab.
  // Defensive: handles missing summary / source / publishedAt without crashing.

  function formatDate(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  export default function ArticleCard({ article }) {
    const dateLabel = formatDate(article.publishedAt);
    return (
      <a
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-full flex-col rounded-lg border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm"
      >
        <h3 className="text-base font-semibold leading-snug text-slate-900">
          {article.title}
        </h3>
        {article.summary ? (
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {article.summary}
          </p>
        ) : null}
        <div className="mt-auto pt-3 text-xs text-slate-400">
          {article.source ? <span>{article.source}</span> : <span>Unknown source</span>}
          {dateLabel ? <span> · {dateLabel}</span> : null}
        </div>
      </a>
    );
  }
  ```

- [ ] **Step 2: Create `frontend/src/components/ArticleList.jsx`**

  ```jsx
  // Filters articles by `category`, renders a responsive grid of cards.
  // Three terminal states: initial-loading (no cached articles), error, empty.

  import ArticleCard from './ArticleCard';

  export default function ArticleList({ category, articles, loading, error }) {
    if (error) {
      return (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Failed to load news: {error}
        </div>
      );
    }

    if (loading && (!articles || articles.length === 0)) {
      return (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          Loading {category} news…
        </div>
      );
    }

    const filtered = (articles || []).filter((a) => a.category === category);
    if (filtered.length === 0) {
      return (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          No {category} news yet.
        </div>
      );
    }

    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((a) => (
          <ArticleCard key={a.id} article={a} />
        ))}
      </div>
    );
  }
  ```

- [ ] **Step 3: Commit**

  ```bash
  git add frontend/src/components/ArticleCard.jsx frontend/src/components/ArticleList.jsx
  git commit -m "feat(news): add ArticleCard + ArticleList components"
  ```

---

## Task 3: Wire `CompanyTab` to `useNews` + `ArticleList`

**TASKS.md ID:** `#013` (integration half)

**Files:**
- Modify: `frontend/src/tabs/CompanyTab/index.jsx`

- [ ] **Step 1: Replace the entire contents of `frontend/src/tabs/CompanyTab/index.jsx` with the version below.**

  Diff from the scaffold version: add `useNews` import + `ArticleList` import, call `useNews(slug)`, and replace the placeholder `<div>{label} coming soon</div>` with a conditional that renders `<ArticleList />` for the 5 news categories and keeps the "coming soon" stub for `ecosystem` (task `#016`).

  ```jsx
  import { useMemo, useState } from 'react';
  import { useParams } from 'react-router-dom';
  import companies from '../../data/companies.json';
  import { useNews } from '../../hooks/useNews';
  import ArticleList from '../../components/ArticleList';

  const SUB_TABS = [
    { key: 'models',       label: 'Models' },
    { key: 'products',     label: 'Products' },
    { key: 'developments', label: 'Developments' },
    { key: 'research',     label: 'Research' },
    { key: 'funding',      label: 'Funding' },
    { key: 'ecosystem',    label: 'Ecosystem' },
  ];

  const NEWS_CATEGORIES = new Set(['models', 'products', 'developments', 'research', 'funding']);

  export default function CompanyTab() {
    const { slug } = useParams();
    const company = useMemo(
      () => companies.find((c) => c.slug === slug),
      [slug]
    );
    const [active, setActive] = useState('models');
    const { articles, loading, error } = useNews(slug);

    if (!company) {
      return (
        <section className="mx-auto max-w-7xl px-4 py-10">
          <h2 className="text-xl font-semibold">Unknown company: {slug}</h2>
          <p className="mt-2 text-slate-600">
            Add an entry for <code className="rounded bg-slate-100 px-1">{slug}</code>{' '}
            to <code className="rounded bg-slate-100 px-1">frontend/src/data/companies.json</code>.
          </p>
        </section>
      );
    }

    return (
      <section className="mx-auto max-w-7xl px-4 py-6">
        <header className="flex items-center gap-3">
          <span
            aria-hidden
            className="inline-block h-3 w-3 rounded-full"
            style={{ backgroundColor: company.color }}
          />
          <h2 className="text-2xl font-semibold">{company.name}</h2>
        </header>
        <p className="mt-1 text-sm text-slate-500">
          Query: <code className="rounded bg-slate-100 px-1">{company.newsQuery}</code>
        </p>

        <nav className="mt-6 flex flex-wrap gap-2 border-b border-slate-200">
          {SUB_TABS.map((t) => {
            const isActive = active === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActive(t.key)}
                className={[
                  'px-3 py-2 text-sm transition-colors',
                  isActive
                    ? 'font-bold border-b-2 border-slate-900 text-slate-900'
                    : 'text-slate-600 hover:text-slate-900',
                ].join(' ')}
              >
                {t.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-6">
          {NEWS_CATEGORIES.has(active) ? (
            <ArticleList
              category={active}
              articles={articles}
              loading={loading}
              error={error}
            />
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
              Ecosystem panel coming soon (task #016).
            </div>
          )}
        </div>
      </section>
    );
  }
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add frontend/src/tabs/CompanyTab/index.jsx
  git commit -m "feat(news): wire CompanyTab to useNews + ArticleList for 5 news sub-tabs"
  ```

---

## Task 4: End-to-end smoke test

**Files:** none — verification only.

- [ ] **Step 1: Build check.**
  ```bash
  npm run build --prefix frontend
  ```
  Expected: zero errors, zero warnings, `frontend/dist/` populated.

- [ ] **Step 2: Bring everything up.**
  ```bash
  npm start
  ```
  Expected: `[db]`, `[backend]`, `[frontend]` all green. Vite reports `Local: http://localhost:5173/`.

- [ ] **Step 3: Network-traffic check (DevTools open).**
  Open `http://localhost:5173/` (redirects to `/company/anthropic`).
  Expected in Network panel: one request to `http://localhost:3001/api/news/anthropic`, returns 200 with `{ slug, count, cached, articles }`.
  Switch to `/company/google` — one new request to `/api/news/google`.
  Switch back to `/company/anthropic` within 30 min — **no** second request (Zustand cache hit).

- [ ] **Step 4: Sub-tab category filtering.**
  On any company page, click each of the 5 news sub-tabs (Models, Products, Developments, Research, Funding).
  Expected: each shows articles whose `category` matches (when backend has data populated), or "No {category} news yet." (when empty). Click Ecosystem — shows "Ecosystem panel coming soon (task #016)." No network request fires on sub-tab clicks (filtering is client-side over the cached array).

- [ ] **Step 5: Loading + error states.**
  - **Loading:** Hard-refresh on a slug whose cache has been cleared (or use an Incognito window). The 5 news tabs briefly show "Loading {category} news…" until the fetch resolves.
  - **Error:** Stop the backend (Ctrl+C in the `[backend]` pane). Navigate to a slug not yet cached. Expected: red error panel with "Failed to load news: HTTP …" or "Failed to fetch". Restart backend; navigate back; clears.

- [ ] **Step 6: External link sanity.**
  Click any article card. Expected: opens in a new browser tab to the original article URL.

- [ ] **Step 7: No console errors / warnings.**
  Browser console should show zero React warnings (no "state update on unmounted component", no missing-key warnings).

- [ ] **Step 8: Commit (only if smoke test surfaced fixes).**
  ```bash
  git status
  # If clean — frontend half of Company News is done.
  # If something needed tweaking:
  git add -A
  git commit -m "chore(news): post-smoke-test frontend fixes"
  ```

---

## Done — what you have now

- `GET /api/news/:slug` is consumed by `useNews(slug)`, results cached in the Zustand `news` slice with a 30-min TTL.
- `CompanyTab` renders real articles under the 5 news sub-tabs, filtered by `category`. Ecosystem stays stubbed (task `#016`).
- Switching slugs triggers exactly one fetch per uncached slug; switching back is instant from cache.
- AbortController cleanup prevents state updates on unmounted components when the user navigates mid-fetch.
- `refetch()` is exposed by `useNews` for the upcoming `#013d` manual refresh button — no UI button added in this plan.

**Move these TASKS.md IDs from To Do → Done after smoke test passes:** `#013`, `#014`. Mirror the move in `docs/tasks-dashboard.html`.

---

## Critical Files

- `/Users/utg1209/cursor/AI Dashboard/frontend/src/hooks/useNews.js` (create — fetch + Zustand cache + AbortController)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/components/ArticleCard.jsx` (create — presentational)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/components/ArticleList.jsx` (create — filter by category, loading/error/empty states)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/tabs/CompanyTab/index.jsx` (modify — wire hook + render `ArticleList` for 5 news sub-tabs)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/store/index.js` (read-only — scaffold provides `articlesBySlug`, `lastFetched`, `setArticles`, `isStale`)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/data/companies.json` (read-only — scaffold provides 6 entries)

## TASKS.md Tasks Covered

- `#013` `[company-news]` Generic CompanyTab component rendering 6 sub-tabs per slug — Tasks 2, 3
- `#014` `[company-news]` `useNews` hook — fetch, normalize, cache with 30-min TTL — Task 1
