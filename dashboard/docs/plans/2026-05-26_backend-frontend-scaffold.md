# Backend + Frontend Scaffold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Note on final location:** This plan should be moved to `docs/plans/2026-05-26_backend-frontend-scaffold.md` (project convention from `CLAUDE.md`) once it exits plan mode and is approved.

---

## Context

The AI Dashboard project is greenfield — only docs (`CLAUDE.md`, `CONTEXT.md`, `GOTCHAS.md`, `TASKS.md`) and config exist. There is no `frontend/`, no `backend/`, no `docker-compose.yml`, and no DB schema. The previous session (`docs/superpowers/specs/2026-05-26-complete-task-list-design.md`) expanded the task list from 16 coarse items to 38 fine-grained tasks so each could be planned in isolation; today's session is the first planning session, and the user explicitly asked to start with the infra/setup slice.

This plan covers the **foundational scaffold** — the 9 P1 infra tasks that unblock everything else:
- Backend: `#028` Docker Postgres, `#029` Express scaffold, `#030` DB schema, `#031` root orchestration, `#011b` LLM helper
- Frontend: `#010` React+Vite+Tailwind+Zustand+Router, `#011` `.env.example`, `#011c` Zustand store, `#012` Navbar + routing

**Why now:** Every other task in TASKS.md (real Newsdata.io fetch, Adzuna proxying, Claude CV streaming, learning board CRUD, responsive layout, Vercel/Railway deployment) depends on this scaffold existing. No feature work can begin until `npm start` brings up Postgres + Express + Vite together, the 10 routes render, and `/api/*` stubs respond.

**Outcome after this plan:** Running `npm start` from the repo root brings up Postgres (Docker), the Express backend on `:3001`, and the Vite frontend on `:5173`. The navbar shows 6 company tabs + 4 feature tabs, the generic `CompanyTab` renders 6 sub-tabs for any company slug, and all 5 `/api/*` stub routes return valid JSON sourced from a live `pg.Pool`. API keys live only on the backend; the frontend bundle sees only `VITE_API_BASE_URL`. The next planning session can then layer real API integrations on top without touching the foundations.

---

**Goal:** Stand up the complete foundational scaffold of the AI Dashboard — Postgres in Docker, an Express backend with stub routes and an LLM helper, a Vite + React + Tailwind + Zustand + React Router frontend with navbar/routing, and a single root `npm start` that brings everything up.

**Architecture:** Three processes orchestrated by `concurrently` from the root `package.json`: (1) Postgres in Docker (`docker-compose up -d`), (2) Express backend on port 3001 with `pg` pool talking to Postgres and stub `/api/*` routes plus a backend-only LLM helper that wraps the Anthropic and Groq SDKs, (3) Vite + React frontend on port 5173 with React Router driving 6 company tabs (single generic `CompanyTab` with 6 internal sub-tabs) and 4 feature tabs, holding session state in a 4-slice Zustand store. API keys live exclusively in the root `.env` — the frontend only ever sees `VITE_API_BASE_URL`.

**Tech Stack:**
- Frontend: React 18 + Vite 5 + JSX + Tailwind CSS v3 + Zustand 4 + React Router v6
- Backend: Node.js + Express 4 + `pg` 8 + `cors` + `dotenv` + `@anthropic-ai/sdk` + `groq-sdk`
- Database: PostgreSQL 16 (Docker locally, Railway in prod)
- Orchestration: `docker-compose` + `concurrently`
- Module systems: backend = CommonJS, frontend = ESM

---

## Task 1: docker-compose.yml + Postgres up

**Files:**
- Create: `docker-compose.yml`

- [ ] **Step 1: Create `docker-compose.yml` at repo root**
  ```yaml
  version: "3.9"

  services:
    postgres:
      image: postgres:16-alpine
      container_name: ai_dashboard_postgres
      restart: unless-stopped
      environment:
        POSTGRES_USER: postgres
        POSTGRES_PASSWORD: password
        POSTGRES_DB: ai_dashboard
      ports:
        - "5432:5432"
      volumes:
        - ai_dashboard_pgdata:/var/lib/postgresql/data
      healthcheck:
        test: ["CMD-SHELL", "pg_isready -U postgres -d ai_dashboard"]
        interval: 5s
        timeout: 5s
        retries: 10

  volumes:
    ai_dashboard_pgdata:
      name: ai_dashboard_pgdata
  ```

- [ ] **Step 2: Verify Postgres is running**
  Run: `docker-compose up -d && docker-compose ps`
  Expected: `ai_dashboard_postgres` service status is `running` (or `Up (healthy)`) and port 5432 is mapped.
  Sanity check: `docker exec -it ai_dashboard_postgres psql -U postgres -d ai_dashboard -c "SELECT 1;"` returns `1`.

- [ ] **Step 3: Commit**
  ```bash
  git add docker-compose.yml
  git commit -m "infra: add docker-compose for local Postgres"
  ```

---

## Task 2: `.env.example` at root

**Files:**
- Create: `.env.example`

- [ ] **Step 1: Create `.env.example`**
  ```dotenv
  # ─────────────────────────────────────────────────────────────
  # Backend secrets (never reach the browser)
  # ─────────────────────────────────────────────────────────────

  # News
  NEWSDATA_API_KEY=

  # LLMs
  ANTHROPIC_API_KEY=
  GROQ_API_KEY=

  # Jobs
  ADZUNA_APP_ID=
  ADZUNA_APP_KEY=

  # Database
  DATABASE_URL=postgresql://postgres:password@localhost:5432/ai_dashboard

  # Express
  ALLOWED_ORIGIN=http://localhost:5173
  PORT=3001

  # ─────────────────────────────────────────────────────────────
  # Frontend (safe to bundle — VITE_ prefix exposes to browser)
  # ─────────────────────────────────────────────────────────────
  VITE_API_BASE_URL=http://localhost:3001
  ```

- [ ] **Step 2: Sanity check**
  Run: `grep -c '=' .env.example`
  Expected: `9` (9 key=value lines).
  Confirm `.env` is in `.gitignore` (already is — verified) and `.env.example` is NOT ignored.

- [ ] **Step 3: Commit**
  ```bash
  git add .env.example
  git commit -m "chore: add .env.example template with backend + frontend keys"
  ```

---

## Task 3: Root `package.json` with `concurrently`

**Files:**
- Create: `package.json` (root)

- [ ] **Step 1: Create root `package.json`**
  ```json
  {
    "name": "ai-dashboard",
    "version": "0.1.0",
    "private": true,
    "description": "Personal dashboard for tracking the AI industry — company news, jobs, learning, CV tailoring.",
    "scripts": {
      "db:up": "docker-compose up -d",
      "db:down": "docker-compose down",
      "db:migrate": "docker exec -i ai_dashboard_postgres psql -U postgres -d ai_dashboard < storage/migrations/001_init.sql",
      "install:all": "npm install && npm install --prefix backend && npm install --prefix frontend",
      "dev:backend": "npm run dev --prefix backend",
      "dev:frontend": "npm run dev --prefix frontend",
      "start": "concurrently -n db,backend,frontend -c blue,green,magenta \"npm run db:up\" \"npm run dev:backend\" \"npm run dev:frontend\"",
      "build": "npm run build --prefix frontend"
    },
    "devDependencies": {
      "concurrently": "^8.2.2"
    }
  }
  ```

- [ ] **Step 2: Install root deps**
  Run: `npm install`
  Expected: `node_modules/` created, `concurrently` installed, `package-lock.json` generated.

- [ ] **Step 3: Commit**
  ```bash
  git add package.json package-lock.json
  git commit -m "infra: add root package.json with concurrently orchestration"
  ```

---

## Task 4: Backend scaffold — `package.json` + Express entry + health route

**Files:**
- Create: `backend/package.json`
- Create: `backend/src/index.js`

- [ ] **Step 1: Create `backend/package.json`**
  ```json
  {
    "name": "ai-dashboard-backend",
    "version": "0.1.0",
    "private": true,
    "description": "Express API for AI Dashboard — proxies external APIs, talks to Postgres, hosts LLM helpers.",
    "main": "src/index.js",
    "scripts": {
      "dev": "node --watch src/index.js",
      "start": "node src/index.js"
    },
    "dependencies": {
      "@anthropic-ai/sdk": "^0.30.1",
      "cors": "^2.8.5",
      "dotenv": "^16.4.5",
      "express": "^4.19.2",
      "groq-sdk": "^0.7.0",
      "pg": "^8.12.0"
    }
  }
  ```
  Note: No `"type"` field → defaults to CommonJS as required.

- [ ] **Step 2: Create `backend/src/index.js`**
  ```js
  // Load env from the repo root .env (one directory above /backend)
  require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

  const express = require('express');
  const cors = require('cors');

  const newsRoutes = require('./routes/news');
  const jobsRoutes = require('./routes/jobs');
  const cvRoutes = require('./routes/cv');
  const learningRoutes = require('./routes/learning');

  const app = express();

  // ─── CORS ────────────────────────────────────────────────────
  // Never use origin: '*' — read the allowed origin from env.
  // Local default = Vite dev server; production = Vercel URL.
  const allowedOrigin = process.env.ALLOWED_ORIGIN || 'http://localhost:5173';
  app.use(cors({ origin: allowedOrigin, credentials: true }));

  app.use(express.json({ limit: '1mb' }));

  // ─── Health ──────────────────────────────────────────────────
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ai-dashboard-backend',
      time: new Date().toISOString(),
    });
  });

  // ─── API routes ──────────────────────────────────────────────
  app.use('/api/news', newsRoutes);
  app.use('/api/jobs', jobsRoutes);
  app.use('/api/cv', cvRoutes);
  app.use('/api/learning', learningRoutes);

  // ─── 404 fallback ────────────────────────────────────────────
  app.use((req, res) => {
    res.status(404).json({ error: 'Not found', path: req.path });
  });

  // ─── Error handler ───────────────────────────────────────────
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error('[backend error]', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  const PORT = Number(process.env.PORT) || 3001;
  app.listen(PORT, () => {
    console.log(`[backend] listening on http://localhost:${PORT}`);
    console.log(`[backend] CORS allow-origin: ${allowedOrigin}`);
  });
  ```

- [ ] **Step 3: Install backend deps**
  Run: `npm install --prefix backend`
  Expected: `backend/node_modules/` created with `express`, `pg`, `cors`, `dotenv`, `groq-sdk`, `@anthropic-ai/sdk`.

  Note: The server will not start yet because routes files don't exist. That's intentional — they are created in later tasks. The Express entry stays in place.

- [ ] **Step 4: Commit**
  ```bash
  git add backend/package.json backend/package-lock.json backend/src/index.js
  git commit -m "feat(backend): scaffold Express server with CORS, health route, and route mounts"
  ```

---

## Task 5: Backend `pg` pool and query helper

**Files:**
- Create: `backend/src/db/index.js`

- [ ] **Step 1: Create `backend/src/db/index.js`**
  ```js
  // Single shared pg Pool. Reads DATABASE_URL from env so the same code
  // works locally (Docker Postgres) and on Railway (injected automatically).
  const { Pool } = require('pg');

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.warn(
      '[db] DATABASE_URL is not set — db.query() will fail until you create .env from .env.example'
    );
  }

  const pool = new Pool({
    connectionString,
    // Railway requires SSL; local Docker does not. Auto-detect via NODE_ENV.
    ssl:
      process.env.NODE_ENV === 'production'
        ? { rejectUnauthorized: false }
        : false,
  });

  pool.on('error', (err) => {
    console.error('[db] unexpected pg pool error', err);
  });

  /**
   * Run a parameterised query against Postgres.
   * @param {string} text  SQL with $1, $2... placeholders
   * @param {Array<any>} [params]
   * @returns {Promise<import('pg').QueryResult>}
   */
  async function query(text, params) {
    return pool.query(text, params);
  }

  module.exports = { pool, query };
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add backend/src/db/index.js
  git commit -m "feat(backend): add pg Pool + query helper (DATABASE_URL driven)"
  ```

---

## Task 6: DB schema — `storage/migrations/001_init.sql` + run migration

**Files:**
- Create: `storage/migrations/001_init.sql`

- [ ] **Step 1: Create `storage/migrations/001_init.sql`**
  ```sql
  -- ─────────────────────────────────────────────────────────────
  -- AI Dashboard — initial schema
  -- All persistent data lives here. Zustand is session cache only.
  -- ─────────────────────────────────────────────────────────────

  -- ─── news_cache ──────────────────────────────────────────────
  -- One row per article. url is UNIQUE so we can ON CONFLICT DO NOTHING
  -- when the same article appears across multiple company queries.
  -- category is one of: models | products | developments | research | funding
  CREATE TABLE IF NOT EXISTS news_cache (
    id            SERIAL PRIMARY KEY,
    company_slug  TEXT        NOT NULL,
    title         TEXT        NOT NULL,
    url           TEXT        NOT NULL UNIQUE,
    published_at  TIMESTAMPTZ,
    source        TEXT,
    summary       TEXT,
    category      TEXT        CHECK (category IN ('models','products','developments','research','funding')),
    fetched_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_news_cache_company_slug ON news_cache (company_slug);
  CREATE INDEX IF NOT EXISTS idx_news_cache_category     ON news_cache (category);
  CREATE INDEX IF NOT EXISTS idx_news_cache_fetched_at   ON news_cache (fetched_at DESC);

  -- ─── bookmarks ───────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS bookmarks (
    id          SERIAL PRIMARY KEY,
    news_id     INTEGER     NOT NULL REFERENCES news_cache(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (news_id)
  );

  -- ─── cv_versions ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS cv_versions (
    id            SERIAL PRIMARY KEY,
    raw_cv        TEXT        NOT NULL,
    tailored_cv   TEXT,
    jd_snippet    TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  -- ─── learning_topics ─────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS learning_topics (
    id           SERIAL PRIMARY KEY,
    name         TEXT NOT NULL UNIQUE,
    category     TEXT,
    description  TEXT
  );

  -- ─── learning_tasks ──────────────────────────────────────────
  -- status: freely bidirectional (todo <-> in_progress <-> done)
  -- source_type: curriculum (seeded), news (auto-routed), manual (user)
  CREATE TABLE IF NOT EXISTS learning_tasks (
    id                  SERIAL PRIMARY KEY,
    topic_id            INTEGER     NOT NULL REFERENCES learning_topics(id) ON DELETE CASCADE,
    title               TEXT        NOT NULL,
    description         TEXT,
    resource_url        TEXT,
    status              TEXT        NOT NULL DEFAULT 'todo'
                        CHECK (status IN ('todo','in_progress','done')),
    source_type         TEXT        NOT NULL DEFAULT 'manual'
                        CHECK (source_type IN ('curriculum','news','manual')),
    reason              TEXT,
    source_article_url  TEXT,
    notes               TEXT,
    company_source      TEXT,
    added_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at        TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_learning_tasks_topic_id ON learning_tasks (topic_id);
  CREATE INDEX IF NOT EXISTS idx_learning_tasks_status   ON learning_tasks (status);

  -- ─── learning_task_resources ─────────────────────────────────
  -- The "learning log" per task — one row per resource the user saves.
  CREATE TABLE IF NOT EXISTS learning_task_resources (
    id        SERIAL PRIMARY KEY,
    task_id   INTEGER     NOT NULL REFERENCES learning_tasks(id) ON DELETE CASCADE,
    url       TEXT        NOT NULL,
    title     TEXT,
    notes     TEXT,
    saved_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_learning_task_resources_task_id ON learning_task_resources (task_id);

  -- ─── job_cache ───────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS job_cache (
    id          SERIAL PRIMARY KEY,
    title       TEXT        NOT NULL,
    company     TEXT,
    location    TEXT,
    remote      BOOLEAN     NOT NULL DEFAULT FALSE,
    salary_min  NUMERIC,
    salary_max  NUMERIC,
    url         TEXT        NOT NULL UNIQUE,
    fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_job_cache_fetched_at ON job_cache (fetched_at DESC);
  ```

- [ ] **Step 2: Run the migration**
  Run: `npm run db:migrate`
  Expected: each `CREATE TABLE` / `CREATE INDEX` either succeeds or prints `NOTICE: relation ... already exists, skipping` (idempotent).

- [ ] **Step 3: Verify tables exist**
  Run: `docker exec -it ai_dashboard_postgres psql -U postgres -d ai_dashboard -c "\dt"`
  Expected: 7 tables listed — `news_cache`, `bookmarks`, `cv_versions`, `learning_topics`, `learning_tasks`, `learning_task_resources`, `job_cache`.

- [ ] **Step 4: Commit**
  ```bash
  git add storage/migrations/001_init.sql
  git commit -m "feat(db): add 001_init.sql with 7 tables and indexes"
  ```

---

## Task 7: Backend stub route — `news.js`

**Files:**
- Create: `backend/src/routes/news.js`

- [ ] **Step 1: Create `backend/src/routes/news.js`**
  ```js
  const express = require('express');
  const { query } = require('../db');

  const router = express.Router();

  /**
   * GET /api/news/:slug
   * Stub — returns any cached rows for the given company slug.
   * Real Newsdata.io fetch + Groq categorization is added in task #032.
   */
  router.get('/:slug', async (req, res, next) => {
    try {
      const { slug } = req.params;
      const { rows } = await query(
        `SELECT id, company_slug, title, url, published_at, source, summary, category, fetched_at
           FROM news_cache
          WHERE company_slug = $1
          ORDER BY published_at DESC NULLS LAST, fetched_at DESC
          LIMIT 100`,
        [slug]
      );
      res.json({ slug, count: rows.length, articles: rows });
    } catch (err) {
      next(err);
    }
  });

  module.exports = router;
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add backend/src/routes/news.js
  git commit -m "feat(backend): add /api/news/:slug stub route"
  ```

---

## Task 8: Backend stub route — `jobs.js`

**Files:**
- Create: `backend/src/routes/jobs.js`

- [ ] **Step 1: Create `backend/src/routes/jobs.js`**
  ```js
  const express = require('express');
  const { query } = require('../db');

  const router = express.Router();

  /**
   * GET /api/jobs
   * Stub — returns any cached job rows. Real Adzuna integration in task #033.
   */
  router.get('/', async (_req, res, next) => {
    try {
      const { rows } = await query(
        `SELECT id, title, company, location, remote, salary_min, salary_max, url, fetched_at
           FROM job_cache
          ORDER BY fetched_at DESC
          LIMIT 100`
      );
      res.json({ count: rows.length, jobs: rows });
    } catch (err) {
      next(err);
    }
  });

  module.exports = router;
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add backend/src/routes/jobs.js
  git commit -m "feat(backend): add /api/jobs stub route"
  ```

---

## Task 9: Backend stub route — `cv.js`

**Files:**
- Create: `backend/src/routes/cv.js`

- [ ] **Step 1: Create `backend/src/routes/cv.js`**
  ```js
  const express = require('express');
  const { query } = require('../db');

  const router = express.Router();

  /**
   * GET /api/cv
   * Returns all stored CV versions (most recent first).
   */
  router.get('/', async (_req, res, next) => {
    try {
      const { rows } = await query(
        `SELECT id, raw_cv, tailored_cv, jd_snippet, created_at
           FROM cv_versions
          ORDER BY created_at DESC
          LIMIT 50`
      );
      res.json({ count: rows.length, versions: rows });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/cv
   * Stub — stores a raw_cv row. Tailoring + Claude streaming added in task #034.
   * Body: { raw_cv: string, jd_snippet?: string }
   */
  router.post('/', async (req, res, next) => {
    try {
      const { raw_cv, jd_snippet = null } = req.body || {};
      if (!raw_cv || typeof raw_cv !== 'string') {
        return res.status(400).json({ error: 'raw_cv (string) is required' });
      }
      const { rows } = await query(
        `INSERT INTO cv_versions (raw_cv, jd_snippet)
         VALUES ($1, $2)
         RETURNING id, raw_cv, tailored_cv, jd_snippet, created_at`,
        [raw_cv, jd_snippet]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  module.exports = router;
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add backend/src/routes/cv.js
  git commit -m "feat(backend): add /api/cv GET/POST stub routes"
  ```

---

## Task 10: Backend stub route — `learning.js`

**Files:**
- Create: `backend/src/routes/learning.js`

- [ ] **Step 1: Create `backend/src/routes/learning.js`**
  ```js
  const express = require('express');
  const { query } = require('../db');

  const router = express.Router();

  // ─── Topics ──────────────────────────────────────────────────
  router.get('/topics', async (_req, res, next) => {
    try {
      const { rows } = await query(
        `SELECT id, name, category, description
           FROM learning_topics
          ORDER BY category NULLS LAST, name`
      );
      res.json({ count: rows.length, topics: rows });
    } catch (err) {
      next(err);
    }
  });

  // ─── Tasks ───────────────────────────────────────────────────
  router.get('/tasks', async (_req, res, next) => {
    try {
      const { rows } = await query(
        `SELECT id, topic_id, title, description, resource_url, status,
                source_type, reason, source_article_url, notes, company_source,
                added_at, completed_at
           FROM learning_tasks
          ORDER BY added_at DESC`
      );
      res.json({ count: rows.length, tasks: rows });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/learning/tasks
   * Stub — creates a manual task. Body: { topic_id, title, description?, resource_url? }
   */
  router.post('/tasks', async (req, res, next) => {
    try {
      const { topic_id, title, description = null, resource_url = null } = req.body || {};
      if (!topic_id || !title) {
        return res.status(400).json({ error: 'topic_id and title are required' });
      }
      const { rows } = await query(
        `INSERT INTO learning_tasks (topic_id, title, description, resource_url, source_type)
         VALUES ($1, $2, $3, $4, 'manual')
         RETURNING *`,
        [topic_id, title, description, resource_url]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  /**
   * PATCH /api/learning/tasks/:id
   * Stub — updates status or notes. Body: { status?, notes? }
   */
  router.patch('/tasks/:id', async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, notes } = req.body || {};
      if (status && !['todo', 'in_progress', 'done'].includes(status)) {
        return res.status(400).json({ error: "status must be todo|in_progress|done" });
      }
      const { rows } = await query(
        `UPDATE learning_tasks
            SET status       = COALESCE($1, status),
                notes        = COALESCE($2, notes),
                completed_at = CASE WHEN $1 = 'done' THEN NOW() ELSE completed_at END
          WHERE id = $3
        RETURNING *`,
        [status || null, notes || null, id]
      );
      if (rows.length === 0) return res.status(404).json({ error: 'Task not found' });
      res.json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  module.exports = router;
  ```

- [ ] **Step 2: Smoke-test the backend boots**
  Run: `cd backend && node src/index.js` (or `npm run dev --prefix backend`)
  Expected: console prints `[backend] listening on http://localhost:3001` and `[backend] CORS allow-origin: http://localhost:5173`. Hit `curl http://localhost:3001/health` → `{"status":"ok",...}`. Hit `curl http://localhost:3001/api/news/anthropic` → `{"slug":"anthropic","count":0,"articles":[]}`. Stop with Ctrl+C.

- [ ] **Step 3: Commit**
  ```bash
  git add backend/src/routes/learning.js
  git commit -m "feat(backend): add /api/learning topics + tasks stub routes"
  ```

---

## Task 11: Backend `lib/llm.js` — Groq + Claude SDK helper

**Files:**
- Create: `backend/src/lib/llm.js`

- [ ] **Step 1: Create `backend/src/lib/llm.js`**
  ```js
  // Backend-only LLM helper. Wraps the Anthropic + Groq SDKs and exposes
  // task-specific functions so callers never need to know which model is used.
  //
  // Routing (locked in CONTEXT.md):
  //   - News summarization, classification, skill extraction → Groq llama-3.1-8b-instant
  //   - CV tailoring + complex reasoning                    → Anthropic claude-sonnet-4-6
  //
  // Stubs return placeholder strings until the real prompts land in later tasks.

  const Groq = require('groq-sdk');
  const Anthropic = require('@anthropic-ai/sdk');

  const GROQ_MODEL = 'llama-3.1-8b-instant';
  const CLAUDE_MODEL = 'claude-sonnet-4-6';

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

  // ─── summarizeArticle (Groq) ─────────────────────────────────
  /**
   * Returns a one-line summary of the given article text.
   * STUB — real prompt is built in task #014b.
   * @param {string} text
   * @returns {Promise<string>}
   */
  async function summarizeArticle(text) {
    if (!text || typeof text !== 'string') {
      throw new Error('summarizeArticle: text (string) is required');
    }
    // Stub return until task #014b wires the real Groq call.
    return `[stub summary] ${text.slice(0, 120)}${text.length > 120 ? '…' : ''}`;
  }

  // ─── classifyArticle (Groq) ──────────────────────────────────
  /**
   * Classifies an article into one of: models | products | developments | research | funding.
   * STUB — real prompt is built in task #013b.
   * @param {string} text
   * @returns {Promise<'models'|'products'|'developments'|'research'|'funding'>}
   */
  async function classifyArticle(text) {
    if (!text || typeof text !== 'string') {
      throw new Error('classifyArticle: text (string) is required');
    }
    // Stub return until task #013b wires the real Groq call.
    return 'developments';
  }

  // ─── tailorCV (Claude, streaming) ────────────────────────────
  /**
   * Tailors a CV to a job description. Returns an async iterator of text chunks
   * so the route layer can stream them to the frontend via SSE.
   * STUB — real prompt + streaming wiring lands in task #019b.
   * @param {string} cv
   * @param {string} jd
   * @returns {AsyncIterable<string>}
   */
  async function* tailorCV(cv, jd) {
    if (!cv || !jd) {
      throw new Error('tailorCV: cv and jd are required');
    }
    // Yield a placeholder chunk for now so SSE plumbing can be tested end-to-end.
    yield '[stub tailored CV — task #019b will wire the real Claude streaming call]\n';
    yield `CV length: ${cv.length} chars · JD length: ${jd.length} chars\n`;
  }

  module.exports = {
    GROQ_MODEL,
    CLAUDE_MODEL,
    getGroq,
    getAnthropic,
    summarizeArticle,
    classifyArticle,
    tailorCV,
  };
  ```

- [ ] **Step 2: Sanity-check the file loads**
  Run: `node -e "require('./backend/src/lib/llm.js'); console.log('llm helper loads OK');"`
  Expected: prints `llm helper loads OK` with no exception.

- [ ] **Step 3: Commit**
  ```bash
  git add backend/src/lib/llm.js
  git commit -m "feat(backend): add llm.js helper wrapping Groq + Anthropic SDKs with stubs"
  ```

---

## Task 12: Frontend scaffold — `package.json`, `index.html`, Vite + Tailwind configs

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/index.html`
- Create: `frontend/vite.config.js`
- Create: `frontend/tailwind.config.js`
- Create: `frontend/postcss.config.js`
- Create: `frontend/src/index.css`

- [ ] **Step 1: Create `frontend/package.json`**
  ```json
  {
    "name": "ai-dashboard-frontend",
    "version": "0.1.0",
    "private": true,
    "type": "module",
    "scripts": {
      "dev": "vite",
      "build": "vite build",
      "preview": "vite preview"
    },
    "dependencies": {
      "react": "^18.3.1",
      "react-dom": "^18.3.1",
      "react-router-dom": "^6.26.0",
      "zustand": "^4.5.4"
    },
    "devDependencies": {
      "@vitejs/plugin-react": "^4.3.1",
      "autoprefixer": "^10.4.19",
      "postcss": "^8.4.40",
      "tailwindcss": "^3.4.7",
      "vite": "^5.3.5"
    }
  }
  ```

- [ ] **Step 2: Create `frontend/index.html`**
  ```html
  <!doctype html>
  <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>AI Dashboard</title>
    </head>
    <body class="bg-slate-50 text-slate-900 antialiased">
      <div id="root"></div>
      <script type="module" src="/src/main.jsx"></script>
    </body>
  </html>
  ```

- [ ] **Step 3: Create `frontend/vite.config.js`**
  ```js
  import { defineConfig } from 'vite';
  import react from '@vitejs/plugin-react';

  // Vite reads env vars from the repo root .env via the `envDir` option so
  // both backend and frontend share one .env file. Only VITE_* vars are
  // exposed to the browser bundle.
  export default defineConfig({
    plugins: [react()],
    envDir: '../',
    server: {
      port: 5173,
      strictPort: true,
    },
  });
  ```

- [ ] **Step 4: Create `frontend/tailwind.config.js`**
  ```js
  /** @type {import('tailwindcss').Config} */
  export default {
    content: ['./index.html', './src/**/*.{js,jsx}'],
    theme: {
      extend: {},
    },
    plugins: [],
  };
  ```

- [ ] **Step 5: Create `frontend/postcss.config.js`**
  ```js
  export default {
    plugins: {
      tailwindcss: {},
      autoprefixer: {},
    },
  };
  ```

- [ ] **Step 6: Create `frontend/src/index.css`**
  ```css
  @tailwind base;
  @tailwind components;
  @tailwind utilities;

  html, body, #root {
    height: 100%;
  }
  ```

- [ ] **Step 7: Install frontend deps**
  Run: `npm install --prefix frontend`
  Expected: `frontend/node_modules/` created with React, React Router, Zustand, Vite, Tailwind, PostCSS, Autoprefixer.

- [ ] **Step 8: Commit**
  ```bash
  git add frontend/package.json frontend/package-lock.json frontend/index.html frontend/vite.config.js frontend/tailwind.config.js frontend/postcss.config.js frontend/src/index.css
  git commit -m "feat(frontend): scaffold Vite + React + Tailwind config"
  ```

---

## Task 13: Frontend `companies.json` data file

**Files:**
- Create: `frontend/src/data/companies.json`

- [ ] **Step 1: Create `frontend/src/data/companies.json`**
  ```json
  [
    {
      "slug": "anthropic",
      "name": "Anthropic",
      "color": "#D97757",
      "newsQuery": "Anthropic OR Claude AI OR Claude model"
    },
    {
      "slug": "google",
      "name": "Google",
      "color": "#4285F4",
      "newsQuery": "Google DeepMind OR Gemini OR Google AI"
    },
    {
      "slug": "meta",
      "name": "Meta",
      "color": "#1877F2",
      "newsQuery": "Meta AI OR LLaMA OR Meta GenAI"
    },
    {
      "slug": "amazon",
      "name": "Amazon",
      "color": "#FF9900",
      "newsQuery": "AWS Bedrock OR Amazon Q OR Amazon Titan"
    },
    {
      "slug": "microsoft",
      "name": "Microsoft",
      "color": "#0078D4",
      "newsQuery": "Microsoft Copilot OR Azure OpenAI OR Phi-3"
    },
    {
      "slug": "openai",
      "name": "OpenAI",
      "color": "#10A37F",
      "newsQuery": "OpenAI OR ChatGPT OR GPT-4"
    }
  ]
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add frontend/src/data/companies.json
  git commit -m "feat(frontend): add companies.json with 6 companies + OR-queries"
  ```

---

## Task 14: Zustand store with 4 slices

**Files:**
- Create: `frontend/src/store/index.js`

- [ ] **Step 1: Create `frontend/src/store/index.js`**
  ```js
  // Single Zustand store, slice pattern. No middleware (no persist) —
  // Postgres is the source of truth; this store is session-only cache.
  import { create } from 'zustand';

  const THIRTY_MIN_MS = 30 * 60 * 1000;

  // ─── news slice ──────────────────────────────────────────────
  const createNewsSlice = (set, get) => ({
    news: {
      articlesBySlug: {},   // { [slug]: Article[] }
      lastFetched: {},      // { [slug]: timestamp }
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

  // ─── cv slice ────────────────────────────────────────────────
  const createCvSlice = (set) => ({
    cv: {
      rawCv: '',
      tailoredCv: '',
      jdText: '',
      isStreaming: false,
    },
    setRawCv: (rawCv) =>
      set((state) => ({ cv: { ...state.cv, rawCv } })),
    setTailoredCv: (tailoredCv) =>
      set((state) => ({ cv: { ...state.cv, tailoredCv } })),
    setJdText: (jdText) =>
      set((state) => ({ cv: { ...state.cv, jdText } })),
    setIsStreaming: (isStreaming) =>
      set((state) => ({ cv: { ...state.cv, isStreaming } })),
  });

  // ─── learning slice ──────────────────────────────────────────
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

  // ─── bookmarks slice ─────────────────────────────────────────
  // bookmarkedIds is a Set kept inside an object so React sees a new
  // reference on every mutation (Zustand uses Object.is for change detection).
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

  // ─── combined store ──────────────────────────────────────────
  export const useStore = create((set, get) => ({
    ...createNewsSlice(set, get),
    ...createCvSlice(set, get),
    ...createLearningSlice(set, get),
    ...createBookmarksSlice(set, get),
  }));
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add frontend/src/store/index.js
  git commit -m "feat(frontend): add Zustand store with news/cv/learning/bookmarks slices"
  ```

---

## Task 15: Frontend Navbar component

**Files:**
- Create: `frontend/src/components/Navbar.jsx`

- [ ] **Step 1: Create `frontend/src/components/Navbar.jsx`**
  ```jsx
  import { NavLink } from 'react-router-dom';
  import companies from '../data/companies.json';

  const FEATURE_TABS = [
    { to: '/jobs',     label: 'Job Market' },
    { to: '/learning', label: 'Learning Hub' },
    { to: '/cv',       label: 'CV Manager' },
    { to: '/deploy',   label: 'Deployment Lab' },
  ];

  const linkClass = ({ isActive }) =>
    [
      'px-3 py-2 text-sm transition-colors whitespace-nowrap',
      isActive
        ? 'font-bold border-b-2 border-slate-900 text-slate-900'
        : 'text-slate-600 hover:text-slate-900',
    ].join(' ');

  export default function Navbar() {
    return (
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-3">
          <div className="flex items-center justify-between gap-6">
            <h1 className="text-lg font-semibold tracking-tight">AI Dashboard</h1>
            <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
              <span className="px-2 text-xs uppercase tracking-wider text-slate-400">
                Companies
              </span>
              {companies.map((c) => (
                <NavLink key={c.slug} to={`/company/${c.slug}`} className={linkClass}>
                  {c.name}
                </NavLink>
              ))}
              <span className="ml-4 px-2 text-xs uppercase tracking-wider text-slate-400">
                Features
              </span>
              {FEATURE_TABS.map((t) => (
                <NavLink key={t.to} to={t.to} className={linkClass}>
                  {t.label}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      </header>
    );
  }
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add frontend/src/components/Navbar.jsx
  git commit -m "feat(frontend): add Navbar with 6 company links + 4 feature links"
  ```

---

## Task 16: Frontend `CompanyTab` stub (generic, slug-driven, 6 sub-tabs)

**Files:**
- Create: `frontend/src/tabs/CompanyTab/index.jsx`

- [ ] **Step 1: Create `frontend/src/tabs/CompanyTab/index.jsx`**
  ```jsx
  import { useMemo, useState } from 'react';
  import { useParams } from 'react-router-dom';
  import companies from '../../data/companies.json';

  const SUB_TABS = [
    { key: 'models',       label: 'Models' },
    { key: 'products',     label: 'Products' },
    { key: 'developments', label: 'Developments' },
    { key: 'research',     label: 'Research' },
    { key: 'funding',      label: 'Funding' },
    { key: 'ecosystem',    label: 'Ecosystem' },
  ];

  export default function CompanyTab() {
    const { slug } = useParams();
    const company = useMemo(
      () => companies.find((c) => c.slug === slug),
      [slug]
    );
    const [active, setActive] = useState('models');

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

        <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-slate-500">
            {SUB_TABS.find((t) => t.key === active)?.label} coming soon.
          </p>
        </div>
      </section>
    );
  }
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add frontend/src/tabs/CompanyTab/index.jsx
  git commit -m "feat(frontend): add generic CompanyTab with 6 sub-tabs (useState)"
  ```

---

## Task 17: Frontend feature-tab stubs — JobMarket, LearningHub, CVManager, DeploymentLab

**Files:**
- Create: `frontend/src/tabs/JobMarket/index.jsx`
- Create: `frontend/src/tabs/LearningHub/index.jsx`
- Create: `frontend/src/tabs/CVManager/index.jsx`
- Create: `frontend/src/tabs/DeploymentLab/index.jsx`

- [ ] **Step 1: Create `frontend/src/tabs/JobMarket/index.jsx`**
  ```jsx
  export default function JobMarket() {
    return (
      <section className="mx-auto max-w-7xl px-4 py-6">
        <h2 className="text-2xl font-semibold">Job Market</h2>
        <p className="mt-2 text-slate-600">
          Adzuna integration, skills frequency chart, and filters coming soon.
        </p>
      </section>
    );
  }
  ```

- [ ] **Step 2: Create `frontend/src/tabs/LearningHub/index.jsx`**
  ```jsx
  export default function LearningHub() {
    return (
      <section className="mx-auto max-w-7xl px-4 py-6">
        <h2 className="text-2xl font-semibold">Learning Hub</h2>
        <p className="mt-2 text-slate-600">
          Topic sidebar + Kanban board (To Do / In Progress / Done) coming soon.
        </p>
      </section>
    );
  }
  ```

- [ ] **Step 3: Create `frontend/src/tabs/CVManager/index.jsx`**
  ```jsx
  export default function CVManager() {
    return (
      <section className="mx-auto max-w-7xl px-4 py-6">
        <h2 className="text-2xl font-semibold">CV Manager</h2>
        <p className="mt-2 text-slate-600">
          Paste CV + JD, tailor via Claude streaming, diff view, download coming soon.
        </p>
      </section>
    );
  }
  ```

- [ ] **Step 4: Create `frontend/src/tabs/DeploymentLab/index.jsx`**
  ```jsx
  export default function DeploymentLab() {
    return (
      <section className="mx-auto max-w-7xl px-4 py-6">
        <h2 className="text-2xl font-semibold">Deployment Lab</h2>
        <p className="mt-2 text-slate-600">
          Platform cards, cross-cutting tools, concept cards, and skill path coming soon.
        </p>
      </section>
    );
  }
  ```

- [ ] **Step 5: Commit**
  ```bash
  git add frontend/src/tabs/JobMarket frontend/src/tabs/LearningHub frontend/src/tabs/CVManager frontend/src/tabs/DeploymentLab
  git commit -m "feat(frontend): add stub components for 4 feature tabs"
  ```

---

## Task 18: Frontend `App.jsx` + `main.jsx` — wire router

**Files:**
- Create: `frontend/src/App.jsx`
- Create: `frontend/src/main.jsx`

- [ ] **Step 1: Create `frontend/src/App.jsx`**
  ```jsx
  import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
  import Navbar from './components/Navbar';
  import CompanyTab from './tabs/CompanyTab';
  import JobMarket from './tabs/JobMarket';
  import LearningHub from './tabs/LearningHub';
  import CVManager from './tabs/CVManager';
  import DeploymentLab from './tabs/DeploymentLab';

  export default function App() {
    return (
      <BrowserRouter>
        <div className="min-h-screen bg-slate-50">
          <Navbar />
          <main>
            <Routes>
              {/* Land on Anthropic by default */}
              <Route path="/" element={<Navigate to="/company/anthropic" replace />} />

              {/* Single generic component handles all 6 company tabs */}
              <Route path="/company/:slug" element={<CompanyTab />} />

              {/* 4 feature tabs */}
              <Route path="/jobs"     element={<JobMarket />} />
              <Route path="/learning" element={<LearningHub />} />
              <Route path="/cv"       element={<CVManager />} />
              <Route path="/deploy"   element={<DeploymentLab />} />

              {/* Fallback */}
              <Route
                path="*"
                element={
                  <section className="mx-auto max-w-7xl px-4 py-10">
                    <h2 className="text-xl font-semibold">404 — page not found</h2>
                  </section>
                }
              />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    );
  }
  ```

- [ ] **Step 2: Create `frontend/src/main.jsx`**
  ```jsx
  import React from 'react';
  import ReactDOM from 'react-dom/client';
  import App from './App';
  import './index.css';

  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
  ```

- [ ] **Step 3: Sanity-check the frontend builds**
  Run: `npm run build --prefix frontend`
  Expected: Vite reports a successful build to `frontend/dist/` with zero errors.

- [ ] **Step 4: Commit**
  ```bash
  git add frontend/src/App.jsx frontend/src/main.jsx
  git commit -m "feat(frontend): wire React Router with 10 routes + default redirect"
  ```

---

## Task 19: Local `.env` from template

**Files:**
- Manual step — does not commit anything.

- [ ] **Step 1: Copy `.env.example` to `.env`**
  Run: `cp .env.example .env`
  Then edit `.env` and paste real keys for `NEWSDATA_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`. `DATABASE_URL`, `ALLOWED_ORIGIN`, `PORT`, and `VITE_API_BASE_URL` already have correct local defaults.

- [ ] **Step 2: Verify `.env` is git-ignored**
  Run: `git status --short .env`
  Expected: no output (file is ignored).

- [ ] **Step 3: No commit** — `.env` must never be committed.

---

## Task 20: End-to-end smoke test (verification)

**Files:** none.

- [ ] **Step 1: Bring everything up via root `npm start`**
  Run: `npm start`
  Expected console output (interleaved):
  - `[db]`     — `docker-compose up -d` exits 0 (Postgres already running is fine)
  - `[backend]` — `[backend] listening on http://localhost:3001` and `[backend] CORS allow-origin: http://localhost:5173`
  - `[frontend]` — Vite prints `Local: http://localhost:5173/`

- [ ] **Step 2: Hit the backend health route**
  Run (in a second terminal): `curl -s http://localhost:3001/health`
  Expected: `{"status":"ok","service":"ai-dashboard-backend","time":"..."}`

- [ ] **Step 3: Hit each stub route**
  Run:
  ```
  curl -s http://localhost:3001/api/news/anthropic
  curl -s http://localhost:3001/api/jobs
  curl -s http://localhost:3001/api/cv
  curl -s http://localhost:3001/api/learning/topics
  curl -s http://localhost:3001/api/learning/tasks
  ```
  Expected: each returns valid JSON with `count: 0` (DB is empty but queries succeed → confirms `pg` pool is healthy).

- [ ] **Step 4: Open the frontend and walk all 10 routes**
  Open `http://localhost:5173/` in a browser. Expected: redirects to `/company/anthropic`, navbar shows 6 company links + 4 feature links, the Anthropic header renders with the orange color dot and 6 sub-tab buttons.
  Click through, verifying each loads without console errors:
  - `/company/anthropic`
  - `/company/google`
  - `/company/meta`
  - `/company/amazon`
  - `/company/microsoft`
  - `/company/openai`
  - `/jobs`
  - `/learning`
  - `/cv`
  - `/deploy`
  On a company tab, click each of the 6 sub-tab buttons — placeholder text should change and the active button should have a bold underline.

- [ ] **Step 5: Verify the active-link style works**
  On the navbar, the currently active route's link should be bold with a dark underline (`font-bold border-b-2`).

- [ ] **Step 6: Shut down**
  Stop `npm start` with Ctrl+C. Optionally run `docker-compose down` to stop Postgres.

- [ ] **Step 7: Final commit (if anything changed during smoke testing)**
  ```bash
  git status
  # if clean — nothing to commit, scaffold is done
  # if changes exist — fix, then:
  git add -A
  git commit -m "chore: post-smoke-test scaffold tweaks"
  ```

---

## Done — what you have now

- Postgres running in Docker with a named volume, reachable at `localhost:5432`
- 7 tables created via `001_init.sql` (idempotent, re-runnable)
- Express backend on `:3001` with `/health` + 4 stub route modules, all hitting Postgres via a shared `pg.Pool`
- Backend-only LLM helper (`backend/src/lib/llm.js`) wrapping Anthropic + Groq SDKs with stub function signatures
- Vite + React frontend on `:5173` with Tailwind, React Router driving 10 routes (6 company tabs + 4 feature tabs), single generic `CompanyTab` with 6 sub-tabs driven by `useState`
- Zustand store with 4 slices (news, cv, learning, bookmarks), no persist middleware
- `companies.json` with 6 companies + tuned OR-queries
- Root `npm start` brings up Postgres + backend + frontend via `concurrently`
- `.env.example` committed; real `.env` git-ignored with all secrets backend-side only
- CORS reads `ALLOWED_ORIGIN` from env (no `'*'`)

The next round of plans can layer real Newsdata.io + Groq fetching (#032, #013b, #014b), Adzuna proxying (#033), Claude CV streaming (#019b, #034), and the learning board CRUD (#035) on top of this scaffold without touching the foundations.

---

## Critical Files to Be Created

- `/Users/utg1209/cursor/AI Dashboard/docker-compose.yml`
- `/Users/utg1209/cursor/AI Dashboard/package.json` (root)
- `/Users/utg1209/cursor/AI Dashboard/.env.example`
- `/Users/utg1209/cursor/AI Dashboard/storage/migrations/001_init.sql`
- `/Users/utg1209/cursor/AI Dashboard/backend/package.json`
- `/Users/utg1209/cursor/AI Dashboard/backend/src/index.js` (Express entry)
- `/Users/utg1209/cursor/AI Dashboard/backend/src/db/index.js` (pg pool)
- `/Users/utg1209/cursor/AI Dashboard/backend/src/lib/llm.js` (Groq + Anthropic helper)
- `/Users/utg1209/cursor/AI Dashboard/backend/src/routes/news.js`
- `/Users/utg1209/cursor/AI Dashboard/backend/src/routes/jobs.js`
- `/Users/utg1209/cursor/AI Dashboard/backend/src/routes/cv.js`
- `/Users/utg1209/cursor/AI Dashboard/backend/src/routes/learning.js`
- `/Users/utg1209/cursor/AI Dashboard/frontend/package.json`
- `/Users/utg1209/cursor/AI Dashboard/frontend/index.html`
- `/Users/utg1209/cursor/AI Dashboard/frontend/vite.config.js`
- `/Users/utg1209/cursor/AI Dashboard/frontend/tailwind.config.js`
- `/Users/utg1209/cursor/AI Dashboard/frontend/postcss.config.js`
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/index.css`
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/main.jsx`
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/App.jsx` (router with 10 routes)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/components/Navbar.jsx`
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/data/companies.json`
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/store/index.js` (Zustand, 4 slices)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/tabs/CompanyTab/index.jsx` (generic, 6 sub-tabs)
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/tabs/JobMarket/index.jsx`
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/tabs/LearningHub/index.jsx`
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/tabs/CVManager/index.jsx`
- `/Users/utg1209/cursor/AI Dashboard/frontend/src/tabs/DeploymentLab/index.jsx`

## TASKS.md Tasks Covered

- `#028` `[infra]` docker-compose.yml — Task 1
- `#011` `[setup]` Recreate `.env.example` — Task 2
- `#031` `[infra]` Root package.json + concurrently — Task 3
- `#029` `[infra]` Backend scaffold (Express + pg pool, CORS) — Tasks 4, 5, 7, 8, 9, 10
- `#030` `[infra]` DB schema 001_init.sql — Task 6
- `#011b` `[setup]` Groq SDK + LLM routing helper — Task 11
- `#010` `[setup]` React + Vite + Tailwind + Zustand + Router scaffold — Tasks 12, 18
- `#011c` `[infra]` Zustand store schema — Task 14
- `#012` `[infra]` Navbar + routing skeleton — Tasks 13, 15, 16, 17, 18

After plan execution, move all 9 tasks from **To Do** to **Done** in both `TASKS.md` and `docs/tasks-dashboard.html`.
