# TASKS — AI Dashboard Sprint Board

> Claude Code reads this at the start of every session to know what to build next.
> Update status by moving tasks between sections. Mirror every change in `docs/tasks-dashboard.html`.
> Always include the date a task is started or completed.
>
> All work on `main`. Implemented to date: scaffold, company-news, learning-board (phase 1+2), cv-manager, responsive-design. Remaining approved plans: deployment. See `docs/plans/` for all specs.

## Legend
- Priority: `P0` critical · `P1` high · `P2` medium · `P3` low
- Tags: `[setup]` `[company-news]` `[job-market]` `[learning-hub]` `[cv-manager]` `[deployment]` `[infra]` `[docs]`

---

## In Progress
_Nothing in progress._

---

## Planning
_Approved plans ready to implement. See `docs/plans/` for full specs._

### Deployment · `docs/plans/2026-05-29_deployment.md`

| ID | Priority | Task | Tag | Added |
|----|----------|------|-----|-------|
| #038 | P1 | Vercel deployment — connect repo, set env vars (`VITE_API_BASE_URL` pointing to Railway) | `[infra]` | 2026-05-26 |
| #039 | P1 | Railway deployment — Express backend + Postgres, set all backend env vars | `[infra]` | 2026-05-26 |
| #040 | P1 | Production CORS config — Express allows Vercel URL; local dev allows localhost:5173 | `[infra]` | 2026-05-26 |

---

## To Do
_No approved plan yet for these tasks._

### Company News

| ID | Priority | Task | Tag | Added |
|----|----------|------|-----|-------|
| #013c | P2 | Search / filter within company news feed (client-side) | `[company-news]` | 2026-05-26 |
| #013d | P2 | Auto-refresh every 30 min + manual refresh button | `[company-news]` | 2026-05-26 |
| #022 | P3 | Bookmark / mark-as-read on news items | `[company-news]` | 2026-05-25 |

### CV Manager

| ID | Priority | Task | Tag | Added |
|----|----------|------|-----|-------|
| #023 | P3 | CV tailoring history (keyed by date + JD snippet) | `[cv-manager]` | 2026-05-25 |

### Deployment Lab

| ID | Priority | Task | Tag | Added |
|----|----------|------|-----|-------|
| #020a | P2 | Platform cards — Vercel, Netlify, Railway, AWS, Azure, GCP | `[deployment]` | 2026-05-26 |
| #020b | P2 | Cross-cutting tool cards — Docker, K8s, GitHub Actions, Terraform, Grafana | `[deployment]` | 2026-05-26 |
| #020c | P2 | Concept cards — DNS, CDN, serverless vs containers, CI/CD anatomy | `[deployment]` | 2026-05-26 |
| #021 | P2 | Deployment skill path — Beginner → Intermediate → Advanced roadmap | `[deployment]` | 2026-05-25 |
| #024 | P3 | Personal deployment log — track deployments + notes | `[deployment]` | 2026-05-25 |
| #025 | P3 | Project ideas — step-by-step deploy guides | `[deployment]` | 2026-05-25 |

---

## In Review
_Nothing in review yet._

---

## Done

| ID | Priority | Task | Tag | Completed |
|----|----------|------|-----|-----------|
| #001 | P0 | CLAUDE.md — full onboarding doc with tech stack, structure, conventions | `[docs]` | 2026-05-25 |
| #002 | P0 | CONTEXT.md — vision doc with companies, features, decisions checklist | `[docs]` | 2026-05-25 |
| #003 | P0 | GOTCHAS.md — pre-populated with API quirks and known pitfalls | `[docs]` | 2026-05-25 |
| #004 | P0 | TASKS.md — sprint board with all tasks | `[docs]` | 2026-05-25 |
| #005 | P0 | docs/tasks-dashboard.html — visual JIRA-style kanban board | `[docs]` | 2026-05-25 |
| #006 | P1 | .claude/settings.json — pre-approved commands + blocked dangerous ops | `[setup]` | 2026-05-25 |
| #007 | P1 | .claudeignore — node_modules, .env, cv.json, cache files excluded | `[setup]` | 2026-05-25 |
| #008 | P1 | docs/ folder structure — plans/, superpowers/, with README files | `[docs]` | 2026-05-25 |
| #009 | P1 | docs/plugins.md — Claude plugin tracker with install status | `[docs]` | 2026-05-25 |
| #009b | P2 | docs/integration-brief.html — how dashboard + Jarvis connect to website | `[docs]` | 2026-05-25 |
| #009c | P2 | frontend-design plugin installed and active | `[setup]` | 2026-05-25 |
| #011 | P1 | Recreate `.env.example` | `[setup]` | 2026-05-27 |
| #028 | P1 | `docker-compose.yml` — Postgres service + named volume + healthcheck | `[infra]` | 2026-05-27 |
| #031 | P1 | Root `package.json` + `concurrently` — `npm start` orchestration | `[infra]` | 2026-05-27 |
| #029 | P1 | Backend scaffold — Express server, routes folder, pg pool, CORS | `[infra]` | 2026-05-27 |
| #030 | P1 | DB schema — `storage/migrations/001_init.sql` (7 tables) | `[infra]` | 2026-05-27 |
| #011b | P1 | Groq SDK integration + LLM routing helper (`backend/src/lib/llm.js`) | `[setup]` | 2026-05-27 |
| #010 | P1 | Scaffold React + Vite + Tailwind + Zustand + React Router | `[setup]` | 2026-05-27 |
| #011c | P1 | Zustand store schema — 4 slices (news, cv, learning, bookmarks) | `[infra]` | 2026-05-27 |
| #012 | P1 | Navbar + routing skeleton — 6 company tabs + 4 feature tabs | `[infra]` | 2026-05-27 |
| #015 | P1 | `companies.json` — 6 companies with slugs + OR-queries | `[company-news]` | 2026-05-27 |
| #013b | P2 | News categorization via Groq (JSON mode, 5 categories) | `[company-news]` | 2026-05-27 |
| #014b | P2 | Groq one-line article summarization | `[company-news]` | 2026-05-27 |
| #032 | P2 | Backend news route — Newsdata.io fetch + Groq enrich + Postgres 30-min cache | `[company-news]` | 2026-05-27 |
| #013 | P1 | Generic CompanyTab — 5 sub-tabs, wired to real news data (Ecosystem tab removed) | `[company-news]` | 2026-05-27 |
| #014 | P1 | `useNews` hook — fetch, Zustand cache, AbortController | `[company-news]` | 2026-05-27 |
| #032b | P1 | News cache fix — stale-while-revalidate: serve 7-day DB articles immediately, background-refresh every 30 min | `[company-news]` | 2026-05-28 |
| #035 | P1 | Backend learning routes — full CRUD for topics + tasks (extended PATCH, DELETE, dynamic SET) | `[learning-hub]` | 2026-05-28 |
| #036 | P1 | Pre-seed curriculum — `storage/seeds/learning_seed.sql` with AI Engineer + Data Scientist tracks (20 tasks) | `[learning-hub]` | 2026-05-28 |
| #018a | P1 | Learning board UI — topic sidebar + Kanban with native HTML5 drag-and-drop | `[learning-hub]` | 2026-05-28 |
| #018b | P1 | Full CRUD UI — add/edit/delete topics and tasks via modals | `[learning-hub]` | 2026-05-28 |
| #037 | P1 | Responsive layout — mobile hamburger nav, scrollable sub-tabs, stacked Kanban | `[infra]` | 2026-05-29 |
| #019a | P1 | CV Manager tab — PDF upload, extracted text editor, JD textarea | `[cv-manager]` | 2026-05-29 |
| #019b | P1 | Claude streaming — SSE tailored CV with `isMounted` guard + `readerRef.cancel()` | `[cv-manager]` | 2026-05-29 |
| #019c | P2 | Side-by-side diff view (original vs tailored, line-by-line) | `[cv-manager]` | 2026-05-29 |
| #019d | P2 | Download tailored CV as `.txt` + copy to clipboard | `[cv-manager]` | 2026-05-29 |
| #034 | P2 | Backend `POST /api/cv/parse` (pdf-parse v2) + `POST /api/cv/tailor` SSE stream | `[cv-manager]` | 2026-05-29 |
| #018c | P2 | Flat "All Tasks" view with topic + status + source filters | `[learning-hub]` | 2026-06-06 |
| #018d | P2 | Task detail panel — status selector, notes, added_at, source article link | `[learning-hub]` | 2026-06-06 |
| #018e | P2 | Learning log — resource CRUD (URL, title, notes) per task in Postgres | `[learning-hub]` | 2026-06-06 |
| #018f | P2 | "Add to Learn" button on news cards → pick topic → task created in Postgres | `[learning-hub]` | 2026-06-06 |
