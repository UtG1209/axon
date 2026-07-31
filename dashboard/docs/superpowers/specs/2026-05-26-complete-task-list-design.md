---
name: complete-task-list
description: Expanded To Do breakdown — one task per sub-feature across all 5 tabs + infra
metadata:
  type: project
---

# Task List Expansion — Design

**Session:** 2026-05-26  
**Status:** Approved by user

## Problem

The original TASKS.md had 16 coarse tasks that bundled multiple sub-features per row (e.g. `#017` covered all of Job Market, `#018` covered all of Learning Hub). This made it impossible to write focused per-task plans or track granular progress.

## Decision

Expand to one task per sub-feature. Total task count: **38 To Do tasks** (was 16).

Four original tasks are retired and replaced by sub-tasks:
- `#017` → `#017a–e` (Job Market)
- `#018` → `#018a–f` (Learning Hub)
- `#019` → `#019a–d` (CV Manager)
- `#020` → `#020a–c` (Deployment Lab)

Net-new tasks added (no prior ID):
- `#011b` — Groq SDK + LLM routing helper
- `#011c` — Zustand store schema
- `#013b` — News badge classification (Groq)
- `#013c` — Search/filter within news feed
- `#013d` — Auto-refresh + manual refresh
- `#014b` — Groq article summarization in useNews pipeline
- `#017c–e` — Job Market filters + salary
- `#018c–f` — Learning Hub tag system, progress, pinned, required-for-jobs
- `#019c–d` — CV diff view + download/copy
- `#020a–c` — Deployment Lab cards split

## Task Breakdown (complete)

### Setup / Infra
| ID | P | Task |
|----|---|------|
| #010 | P1 | Scaffold React + Vite + Tailwind + Zustand + React Router |
| #011 | P1 | Recreate `.env.example` (was deleted) |
| #011b | P1 | Groq SDK integration + LLM routing helper (`src/lib/llm.js`) |
| #011c | P1 | Zustand store schema — all slices (news, cv, learning, bookmarks) |
| #012 | P1 | Navbar + routing skeleton (all 5 tabs wired) |

### Company News
| ID | P | Task |
|----|---|------|
| #013 | P1 | Company selector + news feed layout |
| #013b | P2 | News badge classification via Groq |
| #013c | P2 | Search/filter within company news feed |
| #013d | P2 | Auto-refresh (30 min) + manual refresh button |
| #014 | P1 | useNews hook — fetch, normalize, cache 30 min TTL |
| #014b | P2 | Groq one-line article summarization in useNews pipeline |
| #015 | P1 | companies.json — 10 companies, slugs, OR-queries |
| #016 | P2 | Ecosystem panel per company |
| #022 | P3 | Bookmark / mark-as-read |

### Job Market
| ID | P | Task |
|----|---|------|
| #017a | P2 | Adzuna API integration + job listings display |
| #017b | P2 | Skills frequency chart |
| #017c | P2 | Filter by role |
| #017d | P2 | Filter by location / remote |
| #017e | P3 | Salary range display |

### Learning Hub
| ID | P | Task |
|----|---|------|
| #018a | P2 | Resources by skill + seeded learning.json |
| #018b | P2 | Add/edit resource UI |
| #018c | P2 | Tag system |
| #018d | P2 | Progress tracking per resource |
| #018e | P3 | Pinned resources section |
| #018f | P3 | "Required for jobs" tag (auto from Job Market) |

### CV Manager
| ID | P | Task |
|----|---|------|
| #019a | P1 | CV upload/paste + JD paste UI |
| #019b | P1 | Claude streaming integration (isMounted guard) |
| #019c | P2 | Side-by-side diff view |
| #019d | P2 | Download as .txt / copy to clipboard |
| #023 | P3 | CV tailoring history |

### Deployment Lab
| ID | P | Task |
|----|---|------|
| #020a | P2 | Platform cards (Vercel, Netlify, AWS, Azure, GCP) |
| #020b | P2 | Cross-cutting tool cards (Docker, K8s, GitHub Actions, Terraform) |
| #020c | P2 | Concept cards (DNS, CDN, serverless vs containers) |
| #021 | P2 | Deployment skill path roadmap |
| #024 | P3 | Personal deployment log |
| #025 | P3 | Project ideas / deploy guides |

### Persistence
| ID | P | Task |
|----|---|------|
| #026 | P2 | IndexedDB migration (idb package) |
| #027 | P3 | Supabase migration |
