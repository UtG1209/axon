# AI Dashboard — Developer Onboarding

## What This Project Is

A personal dashboard for tracking the AI industry: company news, new model releases, job market trends, a personal learning hub, and a CV tailoring tool. It is a single-user local app — no backend auth, no multi-tenancy.

## Tech Stack

| Layer | Choice | Reason |
|-------|--------|--------|
| Frontend | React 18 + Vite | Fast dev server, JSX, component model |
| Styling | Tailwind CSS | Utility-first, no context-switching |
| State | Zustand | Lightweight client-side cache |
| Routing | React Router v6 | Tab-level navigation |
| Backend | Node.js + Express | API proxy + DB queries; keeps all API keys off the client |
| Database | PostgreSQL (Docker) | Persistent storage for news, bookmarks, CV history, learning progress |
| DB client | `pg` (node-postgres) | Simple, battle-tested Postgres client |
| AI calls | Anthropic SDK + Groq SDK (backend only) | CV tailoring, JD analysis, news summarization |
| News data | Newsdata.io (backend only) | 200 credits/day free = 2,000 articles; works from Railway (unlike NewsAPI which is localhost-only) |
| Job data | Adzuna API (backend only) | Proxied through Express |
| Orchestration | `docker-compose` + `concurrently` | One `npm start` runs Postgres + backend + frontend locally |
| Frontend hosting | Vercel | Auto-deploy on push to main |
| Backend hosting | Railway | Hosts Express + Postgres, auto-deploy on push |

## Folder Structure

```
AI Dashboard/
├── CLAUDE.md          ← this file (onboarding)
├── docs/
│   ├── CONTEXT.md             ← vision + decisions doc
│   └── GOTCHAS.md             ← known pitfalls and API quirks
├── frontend/
│   ├── package.json
│   ├── index.html
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── src/
│       ├── main.jsx
│       ├── App.jsx            ← root layout + router
│       ├── components/        ← shared UI (Navbar, Card, Badge, etc.)
│       ├── tabs/
│       │   ├── CompanyTab/
│       │   │   └── index.jsx  ← generic company tab (slug-driven); sub-tabs: Models | Products | Developments | Research | Funding | Ecosystem
│       │   ├── JobMarket/
│       │   │   └── index.jsx
│       │   ├── LearningHub/
│       │   │   └── index.jsx
│       │   ├── CVManager/
│       │   │   └── index.jsx
│       │   └── DeploymentLab/
│       │       └── index.jsx
│       ├── store/
│       │   └── index.js       ← Zustand (client-side cache only)
│       ├── hooks/
│       │   └── useNews.js     ← calls GET /api/news/:slug, caches in Zustand
│       └── data/
│           ├── companies.json ← company list + query keywords (drives navbar + routing)
│           └── companies.json ← already listed above (also drives newsQuery per company)
├── backend/
│   ├── package.json
│   └── src/
│       ├── index.js           ← Express entry point (port 3001)
│       ├── routes/
│       │   ├── news.js        ← GET /api/news/:slug (fetches Newsdata.io, caches in Postgres)
│       │   ├── jobs.js        ← GET /api/jobs (proxies Adzuna, caches in Postgres)
│       │   ├── cv.js          ← GET/POST /api/cv (CV versions)
│       │   └── learning.js    ← GET/POST/PATCH /api/learning
│       └── db/
│           └── index.js       ← pg pool + query helpers
├── storage/
│   └── migrations/
│       └── 001_init.sql       ← table definitions
├── docker-compose.yml         ← starts Postgres on port 5432
├── package.json               ← root: "npm start" runs everything via concurrently
├── .env                       ← all API keys + DB creds (never commit)
└── .env.example               ← template for keys
```

## How to Run

```bash
# 1. Start Postgres
docker-compose up -d

# 2. Install all dependencies
npm install                      # root (installs concurrently)
npm install --prefix frontend
npm install --prefix backend

# 3. Run DB migrations
psql -h localhost -U postgres -d ai_dashboard -f storage/migrations/001_init.sql

# 4. Start everything
npm start                        # runs frontend (port 5173) + backend (port 3001) concurrently
```

Copy `.env.example` to `.env` and fill in:
```
# Backend API keys (never reach the browser)
NEWSDATA_API_KEY=your_newsdata_io_key
ANTHROPIC_API_KEY=your_anthropic_key
GROQ_API_KEY=your_groq_key
ADZUNA_APP_ID=your_adzuna_app_id
ADZUNA_APP_KEY=your_adzuna_app_key

# Database
DATABASE_URL=postgresql://postgres:password@localhost:5432/ai_dashboard

# Frontend only (points to backend)
VITE_API_BASE_URL=http://localhost:3001
```

## Key Conventions

**News data** — frontend calls `GET /api/news/:slug` on the Express backend. Backend fetches from Newsdata.io, categorizes via Groq, caches in Postgres with 30 min TTL, returns normalized `{ title, url, publishedAt, source, summary, category }` objects. Frontend caches in Zustand for the session.

**Tab structure** — the 6 company tabs all use `frontend/src/tabs/CompanyTab/index.jsx`, rendered at `/company/:slug`. Each has 6 sub-tabs: Models | Products | Developments | Research | Funding | Ecosystem. Feature tabs (Job Market, Learning Board, CV Manager, Deployment Lab) each live in `frontend/src/tabs/<TabName>/index.jsx`. All driven from `companies.json` / `TABS` array in `App.jsx`.

**Company list** — defined in `frontend/src/data/companies.json`. Each entry: `{ slug, name, color, newsQuery }`. `newsQuery` is the OR-query string passed to Newsdata.io by the backend.

**Learning board** — pre-seeded curriculum loaded from `storage/seeds/learning_seed.sql` on first run. User progress, custom tasks, and learning logs stored in Postgres via `/api/learning`.

**CV tailoring** — CV text and tailored versions are stored in Postgres via `/api/cv`. The backend streams the Claude response back to the frontend using SSE or chunked transfer.

**Environment variables** — API keys live only in the root `.env` and are used by the Express backend. The frontend only gets `VITE_API_BASE_URL` (points to the Express server). Never put secret keys in `VITE_` prefixed variables.

## Task Tracking

- **`TASKS.md`** (root) — sprint board. Claude reads this every session to know what to build next. Move tasks between sections (To Do → In Progress → In Review → Done) as work progresses.
- **`docs/tasks-dashboard.html`** — visual JIRA-style board. Open directly in a browser (no server needed). The `TASKS` object in the `<script>` block mirrors TASKS.md. **Both files must be kept in sync** — whenever a task moves in TASKS.md, update the JS object in the HTML too.

## Mandatory Session Workflow

Follow this for every feature, no exceptions:

### Step 1 — Plan (before any code)
- Spawn a **Plan agent** (`subagent_type=Plan`) to design the approach.
- Save the approved plan to `docs/plans/YYYY-MM-DD_<feature-slug>.md`.
- Do not write a single line of implementation code until the plan is approved.

### Step 2 — Implement with sub-agents
- Use **sub-agents** for independent work that can run in parallel (e.g. building two components at once, researching an API while scaffolding another file).
- Keep the main context window clean — delegate heavy lifting to agents.

### Step 3 — Code review agent (after implementation)
- Spawn a **code-reviewer agent** (`subagent_type=code-reviewer` or `Skill(code-review)`) to check the diff for correctness bugs, security issues, and convention violations.
- Fix any findings before moving on.

### Step 4 — Build check agent (after review)
- Spawn an agent to run `npm run build` and verify zero errors and zero warnings.
- If the build fails, fix and re-run — do not hand off a broken build.

### Step 5 — Done
- User handles all manual UI/feature testing independently.
- Update the checklist in `docs/CONTEXT.md` to mark the feature complete.
- **At the end of every session** — any error, API quirk, unexpected behaviour, failed approach, or build workaround encountered during the session must be logged in `docs/GOTCHAS.md`. Do this before the session ends, regardless of whether a feature is complete.

See `docs/superpowers/README.md` for the full superpower reference.
See `docs/plans/README.md` for plan naming convention.
