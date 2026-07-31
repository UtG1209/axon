# Company News — Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Note on split:** This is the **backend half** of the Company News feature. A separate plan (`docs/plans/2026-05-26_company-news-frontend.md`) will cover the `useNews` hook, `ArticleCard`, `ArticleList`, and `CompanyTab` wiring once this backend plan is approved and implemented.

---

## Context

The foundational scaffold (`docs/plans/2026-05-26_backend-frontend-scaffold.md`) plans Postgres + Express + a stub `/api/news/:slug` route + a stub `backend/src/lib/llm.js` with stub `classifyArticle` / `summarizeArticle`. This plan replaces those backend stubs with real implementations: real Newsdata.io fetch, real Groq classification, real Groq summarisation, and a 30-minute cache layer in Postgres.

The frontend is intentionally **out of scope** for this plan. It can stay on its scaffold stubs while this backend lands; the API contract returned by `GET /api/news/:slug` is fully defined here so the frontend plan can be written independently.

**Why split:** Backend and frontend are two independent subsystems for a feature like this — the backend is verifiable end-to-end with `curl`, before any UI exists. Smaller plans make each one easier to review and execute. Same approach we'll take for every feature going forward.

**Outcome after this plan:** `curl http://localhost:3001/api/news/anthropic` returns real, deduplicated, Groq-enriched articles sourced from Newsdata.io. A second call within 30 min returns `cached: true` instantly from Postgres. All Groq + Newsdata.io credentials stay on the backend.

---

**Goal:** Deliver TASKS.md `#032`, `#013b`, `#014b` — a working backend news pipeline: Newsdata.io → Groq classify + summarize → Postgres cache → REST.

**Architecture:**
1. **`backend/src/lib/llm.js`** — wire the two stubbed Groq functions. `classifyArticle(title, description)` returns one of 5 category strings (JSON-mode Groq call). `summarizeArticle(title, description)` returns a single-sentence English summary (≤25 words). Both use `llama-3.1-8b-instant`, both fail soft (fallback values) so a Groq outage never breaks the news route.
2. **`backend/src/routes/news.js`** — cache-then-fetch. On request, read `news_cache` for rows with `fetched_at > NOW() - INTERVAL '30 minutes'`. If fresh rows exist, return them with `cached: true`. Otherwise call Newsdata.io with the company's `newsQuery` (from `frontend/src/data/companies.json`), enrich each article via Groq (parallel within an article, sequential across articles to respect rate limits), upsert into `news_cache` with `ON CONFLICT (url) DO UPDATE`, then return all rows for the slug with `cached: false`.
3. **API contract (frozen here so the frontend plan can use it):** `{ slug, count, articles: Article[], cached: boolean }`, where `Article = { id, title, url, publishedAt, source, summary, category }` and `category ∈ {models, products, developments, research, funding}`.

**Tech Stack:** Node 20+ (uses global `fetch` — no `node-fetch` package). CommonJS modules. `pg`, `groq-sdk`, `express` already in `backend/package.json` from the scaffold.

---

## Task 1: Wire real Groq `classifyArticle` + `summarizeArticle` in `backend/src/lib/llm.js`

**TASKS.md IDs:** `#013b` + `#014b`

**Files:**
- Modify: `backend/src/lib/llm.js`

- [ ] **Step 1: Replace the entire file with the version below.**
  Both functions land in one edit because they share initialisation, the model constant, and the same `(title, description)` signature. The `tailorCV` stub stays untouched — task `#019b` will replace it later.

  ```js
  // Backend-only LLM helper. Wraps the Anthropic + Groq SDKs and exposes
  // task-specific functions so callers never need to know which model is used.
  //
  // Routing (locked in CONTEXT.md):
  //   - News summarization, classification, skill extraction → Groq llama-3.1-8b-instant
  //   - CV tailoring + complex reasoning                    → Anthropic claude-sonnet-4-6

  const Groq = require('groq-sdk');
  const Anthropic = require('@anthropic-ai/sdk');

  const GROQ_MODEL = 'llama-3.1-8b-instant';
  const CLAUDE_MODEL = 'claude-sonnet-4-6';

  const VALID_CATEGORIES = ['models', 'products', 'developments', 'research', 'funding'];

  // ─── Client initialisation (lazy) ────────────────────────────
  let _groq = null;
  let _anthropic = null;

  function getGroq() {
    if (_groq) return _groq;
    if (!process.env.GROQ_API_KEY) {
      throw new Error('GROQ_API_KEY is not set in .env');
    }
    _groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    return _groq;
  }

  function getAnthropic() {
    if (_anthropic) return _anthropic;
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('ANTHROPIC_API_KEY is not set in .env');
    }
    _anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    return _anthropic;
  }

  // ─── classifyArticle (Groq, JSON mode) ───────────────────────
  /**
   * Classifies an article into one of: models | products | developments | research | funding.
   * Falls back to 'developments' on any error so the news route never fails.
   *
   * @param {string} title
   * @param {string} description
   * @returns {Promise<'models'|'products'|'developments'|'research'|'funding'>}
   */
  async function classifyArticle(title, description) {
    if (!title || typeof title !== 'string') {
      throw new Error('classifyArticle: title (string) is required');
    }
    const safeDescription = typeof description === 'string' ? description : '';

    const prompt = [
      'You are classifying AI news articles. Given a title and description, return exactly one of these categories as a JSON object:',
      '{"category": "<models|products|developments|research|funding>"}',
      '',
      'Rules:',
      '- models: new AI model releases, model updates, benchmarks, capability announcements',
      '- products: product launches, feature releases, app updates, integrations, APIs',
      '- developments: company news, strategy, partnerships, hiring, leadership',
      '- research: papers, technical blog posts, breakthroughs, datasets',
      '- funding: investment rounds, valuations, acquisitions, IPOs',
      '',
      `Title: ${title}`,
      `Description: ${safeDescription}`,
      '',
      'Respond with JSON only.',
    ].join('\n');

    try {
      const groq = getGroq();
      const completion = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0,
        max_tokens: 32,
        response_format: { type: 'json_object' },
      });

      const raw = completion?.choices?.[0]?.message?.content ?? '';
      const parsed = JSON.parse(raw);
      const cat = String(parsed.category || '').toLowerCase().trim();
      if (VALID_CATEGORIES.includes(cat)) return cat;

      console.warn('[llm.classifyArticle] unexpected category from Groq, defaulting to developments:', cat);
      return 'developments';
    } catch (err) {
      console.error('[llm.classifyArticle] Groq call failed, defaulting to developments:', err.message);
      return 'developments';
    }
  }

  // ─── summarizeArticle (Groq, plain text) ─────────────────────
  /**
   * Returns a one-sentence plain-English summary (≤25 words).
   * Falls back to the original title on Groq failure so the UI always has text.
   *
   * @param {string} title
   * @param {string} description
   * @returns {Promise<string>}
   */
  async function summarizeArticle(title, description) {
    if (!title || typeof title !== 'string') {
      throw new Error('summarizeArticle: title (string) is required');
    }
    const safeDescription = typeof description === 'string' ? description : '';

    const prompt = [
      'Summarize this AI news article in one plain-English sentence of 25 words or less. Be specific. No fluff.',
      '',
      `Title: ${title}`,
      `Description: ${safeDescription}`,
      '',
      'Respond with just the sentence, no quotes.',
    ].join('\n');

    try {
      const groq = getGroq();
      const completion = await groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        max_tokens: 80,
      });

      const raw = (completion?.choices?.[0]?.message?.content ?? '').trim();
      const cleaned = raw.replace(/^["'`]+|["'`]+$/g, '').trim();
      return cleaned || title;
    } catch (err) {
      console.error('[llm.summarizeArticle] Groq call failed, falling back to title:', err.message);
      return title;
    }
  }

  // ─── tailorCV (Claude, streaming) — unchanged stub ───────────
  async function* tailorCV(cv, jd) {
    if (!cv || !jd) {
      throw new Error('tailorCV: cv and jd are required');
    }
    yield '[stub tailored CV — task #019b will wire the real Claude streaming call]\n';
    yield `CV length: ${cv.length} chars · JD length: ${jd.length} chars\n`;
  }

  module.exports = {
    GROQ_MODEL,
    CLAUDE_MODEL,
    VALID_CATEGORIES,
    getGroq,
    getAnthropic,
    summarizeArticle,
    classifyArticle,
    tailorCV,
  };
  ```

- [ ] **Step 2: Smoke-test classifyArticle against a real headline.**
  Run from repo root (with `.env` populated):
  ```bash
  node -e "require('dotenv').config(); const { classifyArticle } = require('./backend/src/lib/llm.js'); classifyArticle('Anthropic releases Claude 4.7 with new reasoning benchmark', 'Anthropic today launched Claude 4.7, scoring 92% on MMLU.').then(c => console.log('category =', c));"
  ```
  Expected: prints `category = models`. If Groq is unreachable, prints `category = developments` (the documented fallback) — acceptable.

- [ ] **Step 3: Smoke-test summarizeArticle against a real headline.**
  Run:
  ```bash
  node -e "require('dotenv').config(); const { summarizeArticle } = require('./backend/src/lib/llm.js'); summarizeArticle('OpenAI launches GPT-5 with multimodal video understanding', 'OpenAI today announced GPT-5, its largest model yet, with native support for video input and a 1M token context window.').then(s => console.log('summary =', s));"
  ```
  Expected: a single English sentence, ≤25 words, no surrounding quotes, mentions GPT-5.

- [ ] **Step 4: Commit.**
  ```bash
  git add backend/src/lib/llm.js
  git commit -m "feat(llm): wire real Groq classifyArticle (JSON mode) + summarizeArticle"
  ```

---

## Task 2: Replace the stub `/api/news/:slug` with cache-then-fetch

**TASKS.md ID:** `#032`

**Files:**
- Modify: `backend/src/routes/news.js`

- [ ] **Step 1: Replace the entire contents of `backend/src/routes/news.js` with the version below.**

  ```js
  const express = require('express');
  const path = require('path');
  const { query } = require('../db');
  const { classifyArticle, summarizeArticle } = require('../lib/llm');

  const router = express.Router();

  // ─── Load companies.json once at module load ─────────────────
  // Backend and frontend share one source of truth for company slugs + queries.
  const companies = require(
    path.resolve(__dirname, '../../../frontend/src/data/companies.json')
  );
  const COMPANY_BY_SLUG = Object.fromEntries(companies.map((c) => [c.slug, c]));

  // ─── Constants ───────────────────────────────────────────────
  const CACHE_TTL_MINUTES = 30;
  const NEWSDATA_ENDPOINT = 'https://newsdata.io/api/1/news';
  const MAX_ARTICLES_PER_FETCH = 10; // Newsdata.io free tier returns up to 10 per credit

  // ─── Helpers ─────────────────────────────────────────────────

  async function readFreshCache(slug) {
    const { rows } = await query(
      `SELECT id, title, url, published_at, source, summary, category
         FROM news_cache
        WHERE company_slug = $1
          AND fetched_at > NOW() - INTERVAL '${CACHE_TTL_MINUTES} minutes'
        ORDER BY published_at DESC NULLS LAST, fetched_at DESC
        LIMIT 100`,
      [slug]
    );
    return rows;
  }

  async function readAllForSlug(slug) {
    const { rows } = await query(
      `SELECT id, title, url, published_at, source, summary, category
         FROM news_cache
        WHERE company_slug = $1
        ORDER BY published_at DESC NULLS LAST, fetched_at DESC
        LIMIT 100`,
      [slug]
    );
    return rows;
  }

  /**
   * Fetch raw articles from Newsdata.io.
   * Returns [{ title, url, description, source, publishedAt }, ...].
   */
  async function fetchFromNewsdata(newsQuery) {
    const apiKey = process.env.NEWSDATA_API_KEY;
    if (!apiKey) {
      throw new Error('NEWSDATA_API_KEY is not set in .env');
    }

    // GOTCHAS.md: Newsdata.io requires the API key as a ?apikey= query param,
    // NOT as an Authorization header.
    const url = new URL(NEWSDATA_ENDPOINT);
    url.searchParams.set('apikey', apiKey);
    url.searchParams.set('q', newsQuery);
    url.searchParams.set('language', 'en');

    const response = await fetch(url.toString());
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(
        `Newsdata.io request failed: ${response.status} ${response.statusText} — ${body.slice(0, 200)}`
      );
    }
    const payload = await response.json();
    if (payload.status !== 'success' || !Array.isArray(payload.results)) {
      throw new Error(
        `Newsdata.io returned non-success payload: ${JSON.stringify(payload).slice(0, 200)}`
      );
    }

    return payload.results
      .filter((r) => r && r.title && r.link)
      .slice(0, MAX_ARTICLES_PER_FETCH)
      .map((r) => ({
        title: String(r.title).trim(),
        url: String(r.link).trim(),
        description: typeof r.description === 'string' ? r.description.trim() : '',
        source: typeof r.source_id === 'string' ? r.source_id : null,
        publishedAt: typeof r.pubDate === 'string' ? r.pubDate : null,
      }));
  }

  /**
   * For each article: parallel Groq classify + summarize, then upsert.
   * Sequential across articles to stay under Groq's 30 req/min free-tier limit
   * (10 articles × 2 calls = 20 req per fetch).
   */
  async function enrichAndUpsert(slug, rawArticles) {
    for (const article of rawArticles) {
      const [category, summary] = await Promise.all([
        classifyArticle(article.title, article.description),
        summarizeArticle(article.title, article.description),
      ]);

      await query(
        `INSERT INTO news_cache
           (company_slug, title, url, published_at, source, summary, category, fetched_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (url) DO UPDATE
           SET company_slug = EXCLUDED.company_slug,
               title        = EXCLUDED.title,
               published_at = EXCLUDED.published_at,
               source       = EXCLUDED.source,
               summary      = EXCLUDED.summary,
               category     = EXCLUDED.category,
               fetched_at   = NOW()`,
        [
          slug,
          article.title,
          article.url,
          article.publishedAt,
          article.source,
          summary,
          category,
        ]
      );
    }
  }

  function normaliseRow(row) {
    return {
      id: row.id,
      title: row.title,
      url: row.url,
      publishedAt:
        row.published_at instanceof Date
          ? row.published_at.toISOString()
          : row.published_at,
      source: row.source,
      summary: row.summary,
      category: row.category,
    };
  }

  // ─── Route ───────────────────────────────────────────────────

  /**
   * GET /api/news/:slug
   * Cache-then-fetch. Returns { slug, count, articles, cached }.
   */
  router.get('/:slug', async (req, res, next) => {
    try {
      const { slug } = req.params;

      const company = COMPANY_BY_SLUG[slug];
      if (!company) {
        return res.status(404).json({ error: `Unknown company slug: ${slug}` });
      }

      const fresh = await readFreshCache(slug);
      if (fresh.length > 0) {
        return res.json({
          slug,
          count: fresh.length,
          articles: fresh.map(normaliseRow),
          cached: true,
        });
      }

      const rawArticles = await fetchFromNewsdata(company.newsQuery);
      if (rawArticles.length > 0) {
        await enrichAndUpsert(slug, rawArticles);
      }

      const after = await readAllForSlug(slug);
      return res.json({
        slug,
        count: after.length,
        articles: after.map(normaliseRow),
        cached: false,
      });
    } catch (err) {
      next(err);
    }
  });

  module.exports = router;
  ```

- [ ] **Step 2: Restart the backend.**
  Run (in one terminal):
  ```bash
  npm run dev:backend
  ```
  Expected: `[backend] listening on http://localhost:3001` with no startup errors.

- [ ] **Step 3: First call — cache miss path.**
  Truncate the cache first so the request goes through Newsdata.io + Groq:
  ```bash
  docker exec -it ai_dashboard_postgres psql -U postgres -d ai_dashboard -c "TRUNCATE news_cache RESTART IDENTITY CASCADE;"
  curl -s http://localhost:3001/api/news/anthropic | head -c 800
  ```
  Expected (10–20 s wait — one Newsdata.io call + ~10 articles × 2 Groq calls):
  ```
  {"slug":"anthropic","count":<N>,"articles":[{"id":<n>,"title":"...","url":"https://...","publishedAt":"...","source":"...","summary":"...","category":"models|products|developments|research|funding"}, ...],"cached":false}
  ```

- [ ] **Step 4: Second call — cache hit path.**
  Run the same curl again immediately:
  ```bash
  curl -s http://localhost:3001/api/news/anthropic | head -c 200
  ```
  Expected: response payload includes `"cached":true` and returns instantly (<100 ms — no external calls).

- [ ] **Step 5: Verify rows in Postgres.**
  ```bash
  docker exec -it ai_dashboard_postgres psql -U postgres -d ai_dashboard -c "SELECT company_slug, category, COUNT(*) FROM news_cache GROUP BY company_slug, category ORDER BY company_slug, category;"
  ```
  Expected: rows for `anthropic` distributed across one or more categories. All `category` values are within `{models, products, developments, research, funding}` (the CHECK constraint guarantees this).

- [ ] **Step 6: Verify dedup works across slugs.**
  ```bash
  curl -s http://localhost:3001/api/news/openai > /dev/null
  docker exec -it ai_dashboard_postgres psql -U postgres -d ai_dashboard -c "SELECT url, COUNT(*) FROM news_cache GROUP BY url HAVING COUNT(*) > 1;"
  ```
  Expected: zero rows (each `url` is unique via the `UNIQUE` constraint + `ON CONFLICT (url) DO UPDATE`).

- [ ] **Step 7: 404 for unknown slug.**
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3001/api/news/notacompany
  ```
  Expected: `404`.

- [ ] **Step 8: Commit.**
  ```bash
  git add backend/src/routes/news.js
  git commit -m "feat(news): cache-then-fetch with Newsdata.io + Groq enrichment, 30 min TTL"
  ```

---

## Task 3: Backend smoke test (all 6 slugs)

**Files:** none — verification only.

- [ ] **Step 1: Truncate cache and exercise all 6 companies.**
  ```bash
  docker exec -it ai_dashboard_postgres psql -U postgres -d ai_dashboard -c "TRUNCATE news_cache RESTART IDENTITY CASCADE;"
  for slug in anthropic google meta amazon microsoft openai; do
    echo "── $slug ──"
    curl -s -o /dev/null -w "HTTP %{http_code} · %{time_total}s\n" "http://localhost:3001/api/news/$slug"
  done
  ```
  Expected: 6 lines, all `HTTP 200`, first 10–25 s each (cache miss). On rare Newsdata.io rate-limit responses, you may see a 500 — re-run that single slug after 60 s.

- [ ] **Step 2: Repeat — all 6 should now hit cache.**
  ```bash
  for slug in anthropic google meta amazon microsoft openai; do
    echo "── $slug ──"
    curl -s "http://localhost:3001/api/news/$slug" | python3 -c "import sys, json; d = json.load(sys.stdin); print(f\"cached={d['cached']} count={d['count']}\")"
  done
  ```
  Expected: 6 lines, all `cached=True count=<N>`, each call returns in <100 ms.

- [ ] **Step 3: Category distribution check.**
  ```bash
  docker exec -it ai_dashboard_postgres psql -U postgres -d ai_dashboard -c "SELECT company_slug, category, COUNT(*) FROM news_cache GROUP BY company_slug, category ORDER BY company_slug, category;"
  ```
  Expected: a table with multiple categories per slug. If a slug shows only `developments`, that's likely the Groq fallback firing (key missing or Groq erroring) — investigate `GROQ_API_KEY` in `.env` before proceeding to the frontend plan.

- [ ] **Step 4: Newsdata.io credit budget check.**
  At 6 slugs × 1 credit per fetch (10 articles) × cache-miss only once per 30 min, expect ~12–48 credits/day in realistic usage (well under the 200/day free-tier ceiling). No code change — just budget awareness.

- [ ] **Step 5: No commit unless step 1–3 found something to fix.**
  Run `git status`. If clean, the backend half of Company News is done. If something needed tweaking, commit with `chore(news): post-smoke-test fixes`.

---

## Done — what you have now

- `GET /api/news/:slug` returns real, deduplicated, Groq-enriched articles from Newsdata.io
- 30-min Postgres cache keeps Newsdata.io usage well within the 200/day free tier
- All Groq + Newsdata.io credentials remain server-side
- Frozen API contract: `{ slug, count, articles: Article[], cached: boolean }` where `Article = { id, title, url, publishedAt, source, summary, category }` and `category ∈ {models, products, developments, research, funding}`
- Groq fail-soft: classifier defaults to `developments`, summariser defaults to title — news route never returns 5xx because of Groq

**Move these TASKS.md IDs from To Do → Done after smoke test passes:** `#013b`, `#014b`, `#032`. Mirror the move in `docs/tasks-dashboard.html`.

---

## Critical Files for Implementation

- `/Users/utg1209/cursor/AI Dashboard/backend/src/lib/llm.js` (modify — real Groq classify + summarize, fail-soft)
- `/Users/utg1209/cursor/AI Dashboard/backend/src/routes/news.js` (modify — cache-then-fetch implementation)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/data/companies.json` (read-only — backend reads it for `newsQuery`)
- `/Users/utg1209/cursor/AI Dashboard/storage/migrations/001_init.sql` (read-only — already has `news_cache` table with `url UNIQUE` + `category CHECK` constraints)

## TASKS.md Tasks Covered

- `#013b` `[company-news]` News categorization via Groq — Task 1
- `#014b` `[company-news]` Groq article summarization — Task 1
- `#032` `[company-news]` Backend news routes (Newsdata.io + Groq + Postgres cache) — Tasks 2, 3
