# Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deploy the Vite React frontend to Vercel and the Express backend + Postgres to Railway, with correct CORS wiring between the two.

**Architecture:** Vercel hosts the static Vite build (monorepo root dir = `frontend/`). Railway hosts the Express backend as a Node.js service and provisions a managed Postgres database. CORS is already controlled by `ALLOWED_ORIGIN` env var in `backend/src/index.js` — no code changes are needed. The "chicken-and-egg" sequence: deploy Railway first (get its URL), then deploy Vercel (set `VITE_API_BASE_URL` = Railway URL), then update Railway `ALLOWED_ORIGIN` = Vercel URL.

**Tech Stack:** Vercel dashboard / CLI, Railway dashboard / CLI, GitHub integration for auto-deploy

---

## File Structure

| File | Action | Purpose |
|------|--------|---------|
| `frontend/vite.config.js` | No change | Already correct — uses `envDir: '../'` for root `.env` |
| `backend/src/index.js` | No change | Already reads `ALLOWED_ORIGIN` and `PORT` from env |
| `backend/package.json` | No change | `"start": "node src/index.js"` already correct for Railway |
| `vercel.json` | Create (optional) | Only needed if Vercel auto-detection fails for monorepo |

---

## Task 1: Deploy Railway backend + Postgres (#039)

**Sequence:** Do this BEFORE Vercel, so you have the Railway URL to give to Vercel.

- [ ] **Step 1: Create Railway account and project**

Go to https://railway.app → Sign up with GitHub → New Project → "Deploy from GitHub repo" → select `AI Dashboard` repo.

- [ ] **Step 2: Add Postgres database service**

In the Railway project dashboard → "+ New" → "Database" → "Add PostgreSQL". Railway provisions a Postgres instance and automatically sets `DATABASE_URL` in the project environment. Note the `DATABASE_URL` value for verification later — but do NOT copy it to `.env`; Railway injects it at runtime automatically.

- [ ] **Step 3: Configure the backend service**

In the Railway project, click the backend service (the one linked to your GitHub repo) → Settings:
- **Root Directory:** `backend`
- **Build Command:** (leave blank — Railway detects `package.json` automatically)
- **Start Command:** `npm start`
- **Watch Paths:** `backend/**` (so deploys only trigger on backend changes)

- [ ] **Step 4: Set backend environment variables in Railway**

In the backend service → Variables tab, add each of these:

| Variable | Value |
|----------|-------|
| `NEWSDATA_API_KEY` | your Newsdata.io key |
| `ANTHROPIC_API_KEY` | your Anthropic key |
| `GROQ_API_KEY` | your Groq key |
| `ADZUNA_APP_ID` | your Adzuna app ID |
| `ADZUNA_APP_KEY` | your Adzuna app key |
| `ALLOWED_ORIGIN` | `http://localhost:5173` (temporary — update after Vercel deploys) |
| `PORT` | `3001` |

Note: `DATABASE_URL` is injected automatically by the Postgres service — do NOT add it manually.

- [ ] **Step 5: Trigger deploy and verify backend is live**

Push any commit to `main` (or click "Deploy" in Railway). Wait for the build to succeed.

Get the Railway backend URL: in the service dashboard → Settings → Domains → copy the generated URL (e.g. `https://ai-dashboard-backend-production.up.railway.app`).

Test the health endpoint:
```bash
curl https://ai-dashboard-backend-production.up.railway.app/health
# Expected: {"status":"ok","service":"ai-dashboard-backend","time":"2026-..."}
```

- [ ] **Step 6: Run DB migration on Railway**

Option A — Railway CLI:
```bash
npm install -g @railway/cli
railway login
railway link   # select your project
railway run psql $DATABASE_URL < storage/migrations/001_init.sql
railway run psql $DATABASE_URL < storage/seeds/learning_seed.sql
```

Option B — Railway dashboard "Run Command":
In the backend service → "Run Command" tab, paste:
```
psql $DATABASE_URL < /app/storage/migrations/001_init.sql
```
Then repeat for the seed file. Note: the `/app/` prefix is the Railway working directory root — adjust if Railway uses a different path (check deploy logs for working directory).

Verify tables exist:
```bash
railway run psql $DATABASE_URL -c "\dt"
# Expected: tables news_cache, bookmarks, cv_versions, learning_topics, learning_tasks, learning_task_resources, job_cache
```

---

## Task 2: Deploy Vercel frontend (#038)

- [ ] **Step 1: Create Vercel account and connect repo**

Go to https://vercel.com → Sign up with GitHub → New Project → Import `AI Dashboard` repo.

- [ ] **Step 2: Configure monorepo settings**

In the Vercel import wizard:
- **Framework Preset:** Vite (Vercel auto-detects this)
- **Root Directory:** `frontend` (IMPORTANT — click "Edit" and type `frontend`)
- **Build Command:** `npm run build` (default)
- **Output Directory:** `dist` (default for Vite)
- **Install Command:** `npm install` (default)

- [ ] **Step 3: Set Vercel environment variables**

Before clicking "Deploy", go to Environment Variables and add:

| Variable | Value |
|----------|-------|
| `VITE_API_BASE_URL` | `https://ai-dashboard-backend-production.up.railway.app` (your Railway URL from Task 1 Step 5) |

IMPORTANT: `VITE_` prefix is required — Vite only exposes env vars with this prefix to the browser bundle. Without the prefix, `import.meta.env.VITE_API_BASE_URL` returns `undefined`.

- [ ] **Step 4: Deploy and verify**

Click "Deploy". Wait for the build. Get the Vercel URL (e.g. `https://ai-dashboard-abc123.vercel.app`).

Open the Vercel URL in a browser. The app should load. Open DevTools → Network tab → navigate to an Anthropic company tab → confirm a request goes to the Railway backend URL and returns news data (not a CORS error).

---

## Task 3: Wire production CORS (#040)

- [ ] **Step 1: Update Railway `ALLOWED_ORIGIN` to the Vercel URL**

In Railway → backend service → Variables tab, update:
```
ALLOWED_ORIGIN = https://ai-dashboard-abc123.vercel.app
```
(Use your actual Vercel URL, without trailing slash.)

Railway will redeploy the backend automatically after saving the variable.

- [ ] **Step 2: Verify CORS in browser**

After Railway redeploys (~1 min), open the Vercel URL → open DevTools → Network tab → navigate to a company tab. Confirm:
- The request to the Railway backend succeeds (200 OK)
- No "CORS error" or "blocked by CORS policy" in the Console tab

- [ ] **Step 3: (Optional) Add custom domain**

In Vercel project → Settings → Domains → Add your custom domain.
Then update Railway `ALLOWED_ORIGIN` to the custom domain (e.g. `https://ai-dashboard.yourdomain.com`).

---

## Task 4: Verify auto-deploy pipeline

- [ ] **Step 1: Confirm Vercel auto-deploy on push**

Make a trivial change (e.g. update `README.md` or add a comment) and push to `main`. Verify Vercel triggers a new deployment automatically (shown in Vercel dashboard under "Deployments").

- [ ] **Step 2: Confirm Railway auto-deploy on push**

Same push should also trigger a Railway deploy. Verify in the Railway dashboard under "Deployments".

- [ ] **Step 3: (Optional) Create `vercel.json` only if needed**

If Vercel auto-detection fails (e.g. it deploys from repo root instead of `frontend/`), create this file at repo root:
```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "frontend/dist",
  "installCommand": "npm install --prefix frontend",
  "framework": "vite"
}
```
This is a fallback — the Root Directory setting in Step 2 should make this unnecessary.

---

## Verification Checklist

- [ ] `curl https://<railway-url>/health` → `{"status":"ok"}`
- [ ] No `CORS error` in browser console when app makes API calls from Vercel URL
- [ ] Anthropic tab loads news articles from Postgres cache (first load ~30s, subsequent <1s)
- [ ] Learning Hub loads topics and tasks from Railway Postgres
- [ ] `ALLOWED_ORIGIN` in Railway = exact Vercel URL (no trailing slash)
- [ ] `VITE_API_BASE_URL` in Vercel = exact Railway URL (no trailing slash)
- [ ] `DATABASE_URL` NOT manually set in Railway (it's auto-injected by the Postgres service)
- [ ] No secret API keys in any Vercel environment variable (only `VITE_API_BASE_URL`)

---

## Self-Review

**Spec coverage:**
- #038 Vercel deployment — Task 2 ✓
- #039 Railway backend + Postgres — Task 1 ✓
- #040 CORS config — Task 3 ✓

**Placeholder scan:** All steps have exact URLs, variable names, and CLI commands. No "configure appropriately".

**Sequence correctness:** Railway first → Vercel → update Railway ALLOWED_ORIGIN ✓ (the chicken-and-egg problem is solved by using a temporary ALLOWED_ORIGIN in Task 1 Step 4).
