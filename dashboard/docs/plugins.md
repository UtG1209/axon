# Claude Code Plugins — Tracker

> This file tracks Claude-specific plugins only.
> Each AI company has its own ecosystem — tracked inside the Company tab in the dashboard.
> e.g. Google has AntiGravity, Gemini CLI, AI Studio · Meta has llama.cpp, Ollama · OpenAI has GPT Store, Operator


> Install with `/plugin install <name>` then `/reload-plugins` to activate.
> Status: Installed ✅ · Queued 🔜 · Exploring 👀 · Skipped ❌

---

## Installed

| Plugin | Installs | What it does | Installed |
|--------|----------|-------------|-----------|
| `frontend-design` | 760k | Production-grade UI — distinctive design, avoids generic AI look | 2026-05-25 |
| `superpowers` | 681k | Brainstorming, subagent dev, skill authoring, planning workflow | 2026-05-25 |
| `code-review` | 322k | AI code review with specialized agents + confidence filtering | 2026-05-25 |
| `context7` | 328k | Pulls live versioned docs (React, Tailwind, etc.) into context | 2026-05-25 |
| `vercel` | — | Deploy and manage Vercel projects from Claude | 2026-05-25 |
| `github` | 246k | Repo management, PR workflows, issue tracking | 2026-05-25 |
| `playwright` | 230k | Browser automation for UI testing | 2026-05-25 |
| `claude-md-management` | — | Keeps CLAUDE.md updated with session learnings automatically | 2026-05-25 |

---

## Explore Later

| Plugin | Installs | What it does | Notes |
|--------|----------|-------------|-------|
| `playwright` | 230k | Browser automation for UI testing | Useful once tabs are built |
| `figma` | — | Design-to-code bridge | If designing in Figma first |
| `skill-creator` | 256k | Build and publish your own Claude skills | Once comfortable with the ecosystem |
| `code-simplifier` | 265k | Refines recently modified code while keeping functionality | Post-build cleanup |
| `supabase` | — | Database ops and backend management | If the app ever needs a real backend |

---

## Platform / Deployment Plugins

| Plugin | What it does | Relevance |
|--------|-------------|-----------|
| `vercel` | Deploy frontend apps, manage domains, env vars | ⭐ High — Deployment Lab |
| `railway` | Deploy full-stack apps, databases | ⭐ High — Deployment Lab |
| `fly.io` | Deploy Docker containers globally | Medium |
| `cloudflare` | Pages, Workers, DNS management | Medium |
| `aws` | AWS services integration | Advanced |

---

## Language / Code Intelligence

| Plugin | What it does |
|--------|-------------|
| `typescript-lsp` | TypeScript language server in Claude |
| `python-lsp` | Python language server |
| `go-lsp` | Go language server |
| `rust-lsp` | Rust language server |

---

## Data & Backend

| Plugin | What it does |
|--------|-------------|
| `supabase` | Postgres + auth + storage |
| `firebase` | Google's realtime database |
| `prisma` | ORM for database schemas |
| `mongodb` | MongoDB operations |

---

## Security

| Plugin | What it does |
|--------|-------------|
| `semgrep` | Static analysis, find vulnerabilities |
| `sonarqube` | Code quality and security scanning |
| `aikido-security` | Security audit agent |

---

## Project Management

| Plugin | What it does | Notes |
|--------|-------------|-------|
| `linear` | Linear issue tracking | TASKS.md covers this for now |
| `jira` | Jira issue tracking | Overkill for solo project |
| `slack` | Team collaboration (Cowork) | If working with a team |

---

## Notes

- Total plugins available in marketplace: **150+**
- Browse all at: https://claude.com/plugins
- Plugins add skills and MCP servers — `/reload-plugins` always required after install
- Some plugins (Vercel, GitHub) need API keys configured after install
