# AI Dashboard — Vision & Context

Paste this file at the start of a new session to re-orient Claude quickly.

---

## Original Description (verbatim from user)

"Keep a track on the top AI companies and startups from news and whatever is going on in the world. There is a lot going on. Create a dashboard with tabs like Anthropic, Google, Meta, Amazon, Microsoft etc, and inside each — which company has released what something new, new products, new models etc. All news should be tracked.

There should be a tab which would look at job openings in the world and check what is the most sought after skills.

There will be a learning tab in which new concepts and article links will be updated. Like the Anthropic course, Daily Dose of Data Science, or some skill is required according to JDs of jobs — YouTube playlists and books will be there under that skill.

My CV will be uploaded in it as well which will be changed by another tab according to the JD of the job I am applying to."

---

## Companies / Tabs to Track

| Company | Slug | Notes |
|---------|------|-------|
| Anthropic | `anthropic` | Priority company, Claude models |
| Google | `google` | Gemini, DeepMind, Vertex AI |
| Meta | `meta` | LLaMA models, open-source releases |
| Amazon | `amazon` | AWS Bedrock, Alexa AI |
| Microsoft | `microsoft` | Azure OpenAI, Copilot |
| OpenAI | `openai` | GPT models, o-series |

More companies can be added via `frontend/src/data/companies.json` — no code changes needed.

---

## Feature List

### Company Tabs (10 tabs — one per tracked company)

Each company is a **top-level tab** in the navbar. Inside each company tab there are **6 sub-tabs**:

| Sub-tab | What it shows |
|---------|---------------|
| **Models** | New model releases, benchmarks, capability announcements |
| **Products** | New product launches, feature releases, integrations |
| **Developments** | General news, strategy moves, partnerships, hiring |
| **Research** | Research papers, technical breakthroughs, blog posts |
| **Funding** | Funding rounds, valuations, acquisitions |
| **Ecosystem** | Tools, SDKs, plugins, CLIs — manually curated, one entry per tool |

**How categorization works:** The backend fetches articles from Newsdata.io and passes each one to Groq (`llama-3.1-8b-instant`) to classify it into one of the 5 news sub-tabs (Models/Products/Developments/Research/Funding). The result is stored in the `category` column of `news_cache`. The Ecosystem sub-tab is a separate, manually curated data structure in `companies.json`.

**Common features across all news sub-tabs:**
- Title, source, date, link
- Auto-refresh every 30 min; manual refresh button
- Search/filter within the sub-tab
- Mark as read / bookmark

All 6 company tabs are rendered by a single generic `CompanyTab` component, driven by the company slug from `companies.json`. Adding a new company only requires adding an entry to `companies.json`.

| Company | AI / Model Ecosystem | Cloud & Infrastructure |
|---------|---------------------|----------------------|
| **Anthropic** | Claude Code, MCP servers, Plugins marketplace, Claude API, Anthropic SDK, Sonnet/Opus/Haiku | — (no cloud platform) |
| **Google** | Gemini API, AI Studio, Gemini CLI, AntiGravity, Project Astra, Gemma (open models), DeepMind research, NotebookLM | GCP, Vertex AI, Google Kubernetes Engine (GKE), Cloud Run, Firebase, BigQuery |
| **Meta** | LLaMA models, llama.cpp, Ollama, Meta AI API, PyTorch, FAISS | — (open source focused) |
| **OpenAI** | GPT API, Assistants API, GPT Store, Whisper, DALL-E, Sora, Codex, Operator | Azure OpenAI (via Microsoft partnership) |
| **Microsoft** | GitHub Copilot, Copilot Studio, Copilot extensions, Phi models, Bing AI | Azure — AKS (Kubernetes), App Service, Azure OpenAI, Azure Functions, Azure DevOps, Blob Storage, Azure ML |
| **Amazon** | AWS Bedrock, Amazon Q Developer, Titan models, Nova models, Rekognition, Polly, Lex | AWS — EC2, S3, Lambda, EKS (Kubernetes), ECS, SageMaker, Elastic Beanstalk, CloudFront, RDS, DynamoDB |

---

### Cross-Cutting Tools (required regardless of company)

These are not owned by any single company but are essential skills across all cloud platforms and AI engineering roles. Tracked in the **Deployment Lab** tab and **Learning Hub**.

| Category | Tools |
|----------|-------|
| **Containers** | Docker, Docker Compose, Docker Hub |
| **Orchestration** | Kubernetes (K8s), AKS (Azure), EKS (AWS), GKE (Google), Helm |
| **CI/CD** | GitHub Actions, GitLab CI, Jenkins, CircleCI |
| **Version Control** | Git, GitHub, GitLab |
| **Infrastructure as Code** | Terraform, Pulumi, AWS CDK, Bicep (Azure) |
| **Monitoring** | Grafana, Prometheus, Datadog, CloudWatch |
| **Hosting / PaaS** | Vercel, Netlify, Railway, Render, Fly.io, Heroku |
| **Networking** | Nginx, Cloudflare, Load balancers, DNS, SSL/TLS |
| **Serverless** | AWS Lambda, Azure Functions, Google Cloud Functions, Cloudflare Workers |
| **Databases** | PostgreSQL, Redis, MongoDB, Supabase, PlanetScale |

### Feature Tab — Job Market
- Aggregated job listings (via Adzuna API or similar)
- Skills frequency chart: what skills appear most in AI job postings
- Filter by role (MLE, Data Scientist, AI Engineer, Research Scientist)
- Filter by location / remote
- Salary range display where available
- Link out to original job posting

### Feature Tab — Learning Board

A **Kanban-style task board** with two layers: a pre-seeded structured curriculum for the full AI Engineer + Data Scientist path, plus dynamic tasks generated from news and manual additions.

---

#### Layer 1 — Pre-seeded Curriculum (available from day one)

Organised as **Topics → Tasks**. A topic is a major concept (e.g. "RAG"). Under each topic are specific learning tasks (e.g. "Understand vector embeddings", "Build a basic RAG pipeline with LangChain"). Tasks are seeded from curated sources (docs, courses, repos) and loaded into Postgres on first run via `storage/seeds/learning_seed.sql`.

**Topic categories and examples:**

| Category | Topics |
|----------|--------|
| **LLM Engineering** | Prompt Engineering, RAG, Fine-tuning (LoRA/QLoRA), LLM APIs, Embeddings, Vector Databases |
| **Agents & Systems** | AI Agents, Multi-Agent Systems, MCP (Model Context Protocol), Tool Use, Memory & Planning |
| **Data Science** | Python (Pandas/NumPy/Scikit-learn), Statistics & A/B Testing, EDA, Data Visualisation |
| **Data Engineering** | SQL, PySpark, dbt, Airflow, Kafka, Data Warehouses (BigQuery, Redshift, Snowflake) |
| **MLOps** | MLflow, Model Serving, Drift Detection, SageMaker, Docker + K8s for ML |
| **Cloud** | AWS Bedrock + SageMaker, GCP Vertex AI + BigQuery, Azure OpenAI + Azure ML |
| **Development** | FastAPI, Docker, GitHub Actions, Git |

---

#### Layer 2 — Dynamic Tasks (news-driven + manual)

**News routing logic (backend):**
1. Article is fetched and summarized by Groq
2. Groq then matches the article to one of the existing `learning_topics` (e.g. "New RAG paper from Google" → matches "RAG" topic)
3. If a match is found → a new task is added **inside that existing topic**
4. If no topic matches → a **new topic is created** (name + category suggested by Groq) and the task is placed inside it
5. Each auto-generated task stores: `reason` (why it was added — the Groq-generated context sentence), `source_article_url`, and `added_at` timestamp

**Clicking a task** opens a detail panel showing:

- Title + description
- Added at (timestamp)
- Why it was added (reason — e.g. "Added from Anthropic news: Claude 4 introduces new tool-use patterns relevant to the Agents topic")
- Source type: `news` · `curriculum` · `manual`
- Source article link (for news tasks)
- Status selector — freely changeable in **any direction**: To Do ↔ In Progress ↔ Done (not a one-way pipeline)
- Notes (editable free text)

**Learning Log** (per task — the key review feature):
A list of resources the user saved while learning this topic. Each entry:
- URL (link to article, video, doc, course chapter, etc.)
- Title (auto-fetched or user-typed)
- Text note (key takeaway, summary, what they learned from it)
- Saved at timestamp

User adds entries as they learn. Later, clicking the task shows the full log — everything they read, watched, or noted while working through it. Stored in `learning_task_resources` table in Postgres.

**Manual:**
- User adds a task to any existing topic at any time
- "Add to Learn" button on any news card also routes into an existing topic (user picks which one if ambiguous)

---

#### Board Structure

- Left panel: list of all topics (grouped by category, filterable)
- Right panel: Kanban for selected topic — columns: **To Do | In Progress | Done**
- All topics also visible in a flat "All Tasks" view with topic + status filters

---

#### Data Model

`learning_topics` — `(id, name, category, description)`
`learning_tasks` — `(id, topic_id, title, description, resource_url, status [todo|in_progress|done], source_type [curriculum|news|manual], reason, source_article_url, notes, company_source, added_at, completed_at)`
`learning_task_resources` — `(id, task_id, url, title, notes, saved_at)` — the learning log; each row is one resource the user saved while studying this task

All CRUD operations go through the backend API → Postgres.

### Feature Tab — CV Manager
- Upload or paste CV as plain text
- Paste a job description
- Click "Tailor CV" — Claude rewrites CV to match JD keywords and priorities
- Side-by-side diff view: original vs tailored
- Download tailored CV as `.txt` or copy to clipboard
- History of past tailored versions (keyed by JD snippet + date)

### Feature Tab — Deployment Lab
Everything needed to go from code on a laptop to running in production.

**Platform Cards** — one card per platform:
- Vercel, Netlify, Railway, Render, Fly.io, Cloudflare Pages (PaaS / easy hosting)
- AWS (EC2, S3, Lambda, EKS, Elastic Beanstalk, SageMaker)
- Azure (App Service, AKS, Azure Functions, Azure DevOps, Blob Storage)
- GCP (Cloud Run, GKE, Firebase, BigQuery, Vertex AI)
- Each card: what it's for · free tier · difficulty · best for · link to docs

**Cross-Cutting Tool Cards** — essential tools used everywhere:
- Docker + Docker Compose (containers)
- Kubernetes + AKS / EKS / GKE (orchestration)
- GitHub + GitHub Actions (version control + CI/CD)
- Terraform / Pulumi (infrastructure as code)
- Nginx, Cloudflare (networking + DNS)
- Grafana, Prometheus (monitoring)

**Concept Cards** — bite-sized explanations:
- DNS, CDN, reverse proxy, SSL/TLS, load balancing
- Environment variables, secrets management
- Serverless vs containers vs VMs
- CI/CD pipeline anatomy

**Skill Path** — Beginner → Intermediate → Advanced roadmap:
- Beginner: GitHub → Vercel → Docker basics → GitHub Actions
- Intermediate: Kubernetes → Terraform → AWS/Azure fundamentals
- Advanced: Multi-cloud, service mesh, observability, cost optimisation

**Personal Deployment Log** — track what you've deployed, where, and lessons learned

**Project Ideas** — step-by-step guides for deploying this dashboard, a FastAPI, a Next.js app

---

## Decisions Already Made

| Decision | Choice | Reason |
|----------|--------|--------|
| Frontend framework | React + Vite | Standard, fast, good ecosystem |
| Styling | Tailwind CSS | Rapid iteration, no CSS files to manage |
| State management | Zustand | Client-side cache only — source of truth is Postgres |
| Backend | Node.js + Express | API proxy + DB queries; keeps all secrets off the client |
| Database | PostgreSQL (Docker locally, Railway in prod) | Local Docker for dev, Railway Postgres for production |
| Company navigation | One top-level tab per company | Original user vision; inside each: 6 sub-tabs |
| News source | Newsdata.io (backend only) | 200 credits/day free (= 2,000 articles); works from Railway; replaces NewsAPI which is localhost-only |
| AI models | Dual-LLM — Claude + Groq (both backend only) | Claude for complex tasks, Groq (free) for simple tasks. See routing table below. |
| No auth | — | Personal tool, no login needed |
| Job data | Adzuna API (free tier, backend only) | Has skill/keyword data in listings |
| Frontend hosting | Vercel (free tier) | Auto-deploy on push, global CDN, zero config for Vite |
| Backend hosting | Railway (free tier) | Hosts Express + Postgres together, auto-deploy on push |
| Responsive | Mobile-first layout | Must be accessible from phone from anywhere |

### LLM Routing — Which Model for What

| Task | Model | Why |
|------|-------|-----|
| CV tailoring | `claude-sonnet-4-6` | Needs high quality, nuanced rewriting |
| Skill extraction from JDs | `groq/llama-3.1-8b-instant` | Simple NLP, fast, free |
| News article summarization | `groq/llama-3.1-8b-instant` | One-line summaries, high volume |
| News badge classification (Model Release, Funding etc.) | `groq/llama-3.1-8b-instant` | Classification task, cheap |
| Learning resource tagging | `groq/llama-3.1-8b-instant` | Simple categorisation |
| Complex reasoning / analysis | `claude-sonnet-4-6` | Anything requiring judgement |

**Groq models available (free):**
- `llama-3.1-8b-instant` — fastest, use for all simple tasks
- `llama-3.1-70b-versatile` — smarter, use when 8b isn't good enough but Claude is overkill
- `mixtral-8x7b-32768` — large context window (32k), good for long JDs

---

## What Has Been Built So Far

- [x] CLAUDE.md — onboarding doc
- [x] CONTEXT.md — this file
- [x] GOTCHAS.md — pitfall log
- [x] docker-compose + Postgres — 2026-05-27
- [x] Backend (Express + pg pool) — 2026-05-27
- [x] DB schema (001_init.sql) — 2026-05-27
- [x] Frontend scaffold (Vite + React + Tailwind + Zustand) — 2026-05-27
- [x] Navbar + routing (6 company tabs + 4 feature tabs) — 2026-05-27
- [x] Generic CompanyTab component (Models/Products/Developments/Research/Funding/Ecosystem sub-tabs) — 2026-05-27
- [x] Backend news pipeline (Newsdata.io + Groq classify/summarize + Postgres 30-min cache) — 2026-05-27
- [x] useNews hook + ArticleCard + ArticleList (real news rendering) — 2026-05-27
- [ ] Job Market tab
- [ ] Learning Hub tab
- [ ] CV Manager tab
- [ ] Deployment Lab tab

Update the checklist above as features are completed.

---

## Next Session — Planning Session

**Do not write any code.** The next session is dedicated to planning every To Do task using the Plan agent. Each plan gets saved to `docs/plans/YYYY-MM-DD_<feature-slug>.md` and approved before any implementation begins. Building starts only after all plans are written and approved.
