# Axon — Personal Assistant Desktop App — Design Spec

**Date:** 2026-08-01
**Status:** Approved design, pending user spec review
**Name:** Axon (chosen by user)

## 1. What This Is

A personal AI assistant desktop application (own dock icon, own window) that runs
entirely on the user's PC, powered by the **Claude Agent SDK (TypeScript)** billing
against the user's **Claude Code subscription** — no hosting, no API pay-per-token,
single user only (subscription terms prohibit serving others).

Core concept: the app is organized into **sections**. A section is a named bundle of
skills + a tool policy + a default model. Opening a section starts a chat with exactly
those skills loaded as the operating context for everything typed in that chat.

This is a **new standalone project** (not part of the AI Dashboard repo). This spec
lives in the AI Dashboard repo only because that's where brainstorming happened.

## 2. Non-Goals

- No multi-user support, no auth beyond the single OAuth token
- No cloud sync or remote hosting
- v1 does not modify or read the user's other Obsidian vaults — only its own vault
- No mobile

## 3. Architecture

```
┌─────────────────────────────────────────┐
│  Renderer (React + Tailwind)            │  sidebar, chat, builder, history,
│                                         │  brain graph, settings
├────────────── IPC ──────────────────────┤
│  Main process (Node)                    │
│   ├─ Agent service (@anthropic-ai/      │  one SDK session per chat
│   │    claude-agent-sdk)                │
│   ├─ Skill manager                      │  installs skills from URLs
│   ├─ Vault service                      │  Obsidian vault create/sync/index
│   └─ Store (SQLite, better-sqlite3)     │  sections, skills, chats, messages
└─────────────────────────────────────────┘
```

- **Shell:** Electron. Single app process model, one language (TypeScript) end-to-end.
  Tauri and a Python sidecar were considered and rejected for v1 (both add a second
  runtime / process-management complexity without functional gain).
- **Auth:** one-time setup screen; user pastes the token from `claude setup-token`.
  Stored encrypted via Electron `safeStorage` (macOS Keychain). Passed to the SDK as
  `CLAUDE_CODE_OAUTH_TOKEN`.
- **Session startup:** the app maintains a per-section workspace folder under Electron
  `userData` (e.g. `.../sections/<slug>/`) whose `.claude/skills/` contains that
  section's installed skills. SDK sessions run with that folder as cwd, so only the
  section's skills are visible. The session opens with a startup instruction: load
  these skills and operate through them for the entire chat, plus the section's
  optional extra startup prompt.
- **Tool policy:** stored per section as capability flags — chat-only / read files /
  write files / run code / web — mapped to SDK `allowedTools` / `disallowedTools` /
  permission settings at session start.
- **Streaming:** responses stream token-by-token main → renderer over IPC events;
  messages are persisted to SQLite on completion (partial content persisted if a
  session dies mid-response).

## 4. Screens

1. **Main window** — left sidebar of sections (icon + name, reorderable), "+" opens
   the section builder.
2. **Chat view** — per section. New chat = fresh SDK session with section skills.
   Skill chips above the input show what's loaded. Model dropdown next to the input
   (Opus / Sonnet / Haiku; defaults from the section, per-chat override, recorded per
   chat). **"+ Add context"** opens a picker of past chats from any section; the
   selected transcript is injected into the current session as context.
3. **Artifacts pane** — second panel in chat view. HTML artifacts, mermaid diagrams,
   and figures render live in a sandboxed webview instead of appearing as code blocks.
   Artifacts are saved with the chat and exportable to the vault. Any artifact or
   report can be **exported to PDF** (Electron `printToPDF`) — used by the Learn
   section's end-of-session study pack, saved to `PDFs/Generated/` in the vault.
4. **Section builder** — name, icon/color, skill list (paste GitHub repo or marketplace
   URL, per-row Install button + status), tool-policy toggles, default model, optional
   extra startup prompt.
5. **History** — past chats grouped by section, read-only transcript view.
6. **Brain graph** — see §7.
7. **Settings** — auth token, global default model, data folder, vault path,
   create/re-point vault.

## 5. Skill Installation

- Input: GitHub repo URL or claudemarketplaces.com skill URL.
- The skill manager downloads/clones into a managed folder
  (`userData/skills/<skill-slug>/`), validates a `SKILL.md` exists, and records it in
  SQLite. Sections reference installed skills via a join table; the per-section
  workspace symlinks them in (single install, many sections can share a skill).
- Install states shown in the builder: installing / installed / failed (with reason).
  A failed skill never blocks its section — it is marked unavailable.

## 6. Storage (SQLite, one .db file in userData)

| Table | Contents |
|---|---|
| `sections` | name, icon, color, tool policy (JSON), extra startup prompt, default model, sort order |
| `skills` | name, source URL, local path, installed date |
| `section_skills` | section ↔ skill join |
| `chats` | section id, auto-generated title, model used, created/updated timestamps |
| `messages` | chat id, role, content, timestamp |
| `watchlist_companies` | Internship Tracker: company name, group, active flag |
| `postings` | Internship Tracker: company, role title, link, source, date found, deadline, visa/OPT status, pipeline status, notes, CV version used |

SQLite is the source of truth; the Obsidian vault is a projection of it. Backup = copy
one file.

## 7. Obsidian Vault + Brain Graph

**Vault creation.** On first run (or from Settings) the app creates a fresh Obsidian
vault at a user-chosen location (default `~/AssistantVault`), including `.obsidian`
config so the folder opens directly in Obsidian. Structure:

```
AssistantVault/
├── Notes/      chat transcripts, paper summaries, research reports
│               (one .md per chat/summary, with [[wikilinks]])
├── Visuals/    artifacts: diagrams (.svg), figures, HTML explainers,
│               embedded/linked from their notes
└── PDFs/       source papers dropped in by the user or downloaded (e.g. arXiv);
    │           summaries link back to their PDF
    └── Generated/   generated PDFs: Learn study packs, Interview Prep
                     questionnaires, research reports
```

**Sync.** At chat end (and via a manual "sync to vault" button) the app writes the
chat as a markdown note: frontmatter (section, date, model, tags) + readable
transcript. An end-of-chat model pass extracts topics, papers, and concepts mentioned
and turns them into `[[wikilinks]]`, so related chats/papers/topics cluster in the
graph. Notes go to `Notes/<Section>/<chat-title>.md`. The app only writes inside its
own vault.

**Brain graph screen.** Interactive force-directed graph of the whole vault:

- Typed, colored nodes: chat notes, paper summaries, topics, visuals, PDFs. Edges
  from wikilinks.
- **Search-to-highlight:** typing a query (e.g. "LLMs") searches the whole vault
  (titles, content, tags); matches light up, everything else dims; a side panel lists
  matching notes and PDFs — click to preview a note, open an artifact, or open the PDF.
- **Topic filtering:** click a topic node or pick from a tag list to isolate a cluster.
- The graph is built by parsing the vault **from disk** (markdown links + tags), with
  a SQLite FTS index refreshed on file changes — so notes added manually in Obsidian
  appear too. Canvas force layout; must stay smooth at thousands of notes.

## 8. Starter Sections (pre-seeded, user-editable like any section)

| Section | Skills | Tool policy | Notes |
|---|---|---|---|
| **Writing** | [humanizer](https://github.com/blader/humanizer), [beautiful-prose](https://claudemarketplaces.com/skills/sickn33/antigravity-awesome-skills/beautiful-prose) | chat-only | Humanized, well-crafted message/prose writing |
| **Paper Summarizer** | [Deep-Research-skills](https://github.com/Weizhena/Deep-Research-skills), [notebooklm](https://claudemarketplaces.com/skills/pleaseprompto/notebooklm-skill/notebooklm) | read files + web | User drops PDFs / arXiv links; output = visual explainer (method diagrams, figures, key results) in the artifacts pane, exported to vault. NotebookLM offloads bulk document Q&A/summarization to save Claude subscription tokens; Claude orchestrates and produces the final explainer. |
| **Deep Research** | [Deep-Research-skills](https://github.com/Weizhena/Deep-Research-skills), [notebooklm](https://claudemarketplaces.com/skills/pleaseprompto/notebooklm-skill/notebooklm) | web + read files | Topic in → multi-step research → artifact-style report with diagrams |
| **Coding** | [superpowers](https://github.com/obra/superpowers), [everything-claude-code](https://github.com/affaan-m/everything-claude-code), [andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills), [codegraph](https://github.com/colbymchenry/codegraph) | read files + write files + run code | Superpowers process skills (brainstorming, TDD, systematic debugging, verification) + everything-claude-code's production agents/skills/hooks + Karpathy's four coding principles guide all code work; CodeGraph pre-indexes the target codebase into a local knowledge graph so code chats use far fewer tokens/tool calls |
| **Learn** | [Deep-Research-skills](https://github.com/Weizhena/Deep-Research-skills), [notebooklm](https://claudemarketplaces.com/skills/pleaseprompto/notebooklm-skill/notebooklm), [pdf](https://github.com/anthropics/skills/tree/main/skills/pdf) | web + read files + write files | Startup prompt = the Learning Playbook (Appendix A), merged from the user's 7 learning prompts. "I want to learn X" triggers the full flow and ends with a designed PDF study pack saved to `PDFs/Generated/` |
| **Interview Prep** | [pdf](https://github.com/anthropics/skills/tree/main/skills/pdf), [Deep-Research-skills](https://github.com/Weizhena/Deep-Research-skills) | web + read files + write files | User pastes a JD. Against their stored CV, generates a revision questionnaire: technical questions from absolute basics to advanced for every skill the JD demands, questions on the CV's own projects/claims, gap areas (JD asks, CV lacks), behavioral + role-specific questions — each with strong model answers tailored to the CV. Compiled into a designed PDF saved to `PDFs/Generated/` for pre-interview revision. CV stored once in the section workspace, reused across chats; deep research adds company-specific context when the JD names the employer. Role-aware baselines: for **AI Engineer** JDs always cover LLM/agent evaluation, token optimization, latency, LLM gateways, LLM guardrails; **Data Scientist** and **NLP Engineer** JDs use JD-derived topics until the user supplies their baselines. JD-specific topics layered on top |
| **Internship Tracker** | [Deep-Research-skills](https://github.com/Weizhena/Deep-Research-skills) | web + read files + write files | Tracks data-related internship drops (Data Science / AI / NLP), target: **US Summer 2027**. See dedicated subsection below |

The Anthropic [pdf](https://github.com/anthropics/skills/tree/main/skills/pdf) skill
is also added to Paper Summarizer and Deep Research, so any report can be turned into
a readable PDF.

Any other skill (e.g. arbitrary marketplace URLs) can be added to any section via
the builder.

[caveman](https://github.com/JuliusBrussee/caveman) (compressed replies, ~65% fewer
output tokens, code untouched) ships as a **per-section toggle**: default ON for
Coding and Internship Tracker (operational chats), OFF for Writing, Learn, Paper
Summarizer, Deep Research, Interview Prep — those sections' output (prose,
explanations, reports, questionnaires) is the product, so compression would hurt it.
Toggle lives in section builder + quick switch in chat header.

### Research pipeline (explicit)

```
User query → Claude (orchestrator, Axon chat)
           → NotebookLM skill: heavy document ingestion/QA/summarization
             runs on Google servers — saves Claude subscription tokens
           → Claude synthesizes results → explainer/report (artifacts pane)
           → Obsidian vault: note + wikilinks + visuals + PDFs
             (vault grows over time = compounding personal knowledge base)
```

This pipeline is source-agnostic: papers, PDFs, YouTube videos, web pages, plain
text — anything researchable goes into a NotebookLM notebook first. The Learning
Playbook (Appendix A) runs on top of it: for any "explain X" or "learn X" request,
sources get ingested/analyzed in NotebookLM, then Claude applies the playbook's
explanation techniques (Feynman, analogies, mental models, retention pack) to the
analysis. yt-research-pipeline below is the YouTube-specific instance of this
pattern.

### Custom skill: yt-video-search (built by us, yt-dlp based)

Part of research sections' toolkit. Requirements (from user's prompt screenshot):

- Search YouTube videos by query via `yt-dlp`; return top 20 results by default
- Metadata per video: title, channel name, subscriber count, view count, duration,
  upload date, URL
- Filter to last 6 months by default; `--months` flag to change
- Compute views-to-subscribers ratio as engagement metric
- Output nicely formatted: dividers between results, human-readable numbers
- Requires `yt-dlp` installed locally; skill lives in Axon's managed skills folder,
  attachable to any section (default: Deep Research, Learn)

### Custom skill: notebooklm (built by us, wraps notebooklm-py)

From user's prompt screenshot. Built on
[teng-lin/notebooklm-py](https://github.com/teng-lin/notebooklm-py) (Python client
for NotebookLM). Capabilities:

- Create new notebooks
- Add sources: YouTube URLs, text, files
- Run analysis on those sources
- Generate deliverables: audio overview, mindmap, flashcards, infographic

This custom skill is the primary NotebookLM integration for Paper Summarizer, Deep
Research, and Learn; the marketplace notebooklm skill listed above serves as
reference/fallback. Requires Python + notebooklm-py locally (Google account auth).

### Custom skill: yt-research-pipeline (built by us, combines yt-video-search + NotebookLM)

From user's prompt screenshot. On invoke with research topic:

1. Find 10 relevant videos via yt-video-search skill
2. NotebookLM skill: create new notebook, add video sources, analyze topic per
   user's brief
3. Ask user which deliverable they want — NotebookLM can produce flashcards,
   infographics, mindmaps, audio overviews. No answer = none
4. Bring analysis back as markdown file saved to vault (`Notes/`), also shown in chat
5. Output includes all YouTube search metadata: sources used, view counts, channel
   names, engagement ratios

Default sections: Deep Research, Learn.

### Internship Tracker (section with structured view)

Unlike pure-chat sections, this one pairs its chat with a **tracker panel** (same
slot as the artifacts pane): a table backed by its own SQLite tables.

- **Watchlist**: companies the user targets, grouped, editable in the panel.
  Pre-seeded groups:
  - *Open Secure AI Alliance* (user screenshot): Adobe, Cadence, Capital One,
    Cisco, Cloudera, Cloudflare, Cognition, CrowdStrike, Databricks, Dell,
    DoorDash, Elastic, HPE, Hugging Face, IBM, LangChain, Linux Foundation,
    Microsoft, NAVER, NetApp, Nous, NVIDIA, OpenClaw, Palantir, Palo Alto
    Networks, Red Hat, Reflection, Salesforce, SAP, ServiceNow, Siemens,
    SK Telecom, Snowflake, SpaceX, Synopsys, Thinking Machines, TrendAI
  - *Big Tech*: Amazon, Google, Meta, Apple, Netflix, OpenAI, Anthropic, Tesla,
    Uber, Airbnb, Stripe, LinkedIn, Oracle, Intel, AMD, Qualcomm, TikTok/ByteDance
  - *Seattle area*: Zillow, Expedia, Tableau, T-Mobile, Boeing, Costco (data),
    Starbucks (data), Redfin, Rover, Remitly, Smartsheet, Outreach, Highspot,
    Qualtrics (Seattle office)
  - *Aviation/Aerospace (data roles)*: Airbus, Lockheed Martin, Northrop Grumman,
    RTX (Raytheon/Collins/Pratt & Whitney), GE Aerospace, Honeywell Aerospace,
    Rolls-Royce, Blue Origin, Delta, United Airlines, American Airlines,
    Alaska Airlines, Safran, Embraer
  - *Chemical + data (data science in chemicals/materials)*: BASF, Dow, DuPont,
    3M, Bayer, Syngenta, Corteva, LyondellBasell, SABIC, Linde, Air Liquide,
    ExxonMobil (data science), Shell (data science)
- **Scan**: "scan now" runs web research for new Data Science / AI / NLP / ML
  internship postings (US, Summer 2027), appends finds to the tracker with posting
  link + date found. Sources, in priority order:
  1. [SimplifyJobs Summer2027-Internships repo](https://github.com/SimplifyJobs/Summer2027-Internships/blob/dev/README.md#-data-science-ai--machine-learning-internship-roles)
     — community-maintained structured list, Data Science/AI/ML section (easy to
     parse, updated daily)
  2. [InternDock internship board](https://www.interndock.com/#internship-board)
  3. Watchlist companies' own career pages
  v1 is on-demand; scheduled auto-scans are a later phase.
- **Visa/OPT check**: every posting gets a work-authorization field the scan fills
  from the posting text: `OPT/CPT-friendly` / `citizenship or green card required`
  (ITAR/defense) / `no sponsorship stated` / `unclear`. Tracker filterable on this —
  the user is an international candidate, OPT-eligible roles are the priority;
  citizenship-required postings get flagged so no application effort is wasted.
- **Pipeline tracking** per posting: status (found → applied → OA → interview →
  offer/rejected), deadline, notes, CV version used. Status editable inline in the
  panel; the chat can also update it ("mark Databricks applied").
- **Cross-links**: "prep for this one" jumps into Interview Prep with that company's
  JD; applications also sync a note into the vault so the brain graph shows
  company ↔ role ↔ prep connections.

## 9. Error Handling

- **Auth failure / expired token:** banner with "fix in Settings" link; chats never
  fail silently.
- **Subscription usage limit hit:** surface the limit message plainly ("usage limit,
  resets at X"); chat and history remain intact.
- **Skill install failure:** per-row failed status with reason; section still usable.
- **SDK session crash mid-response:** streamed content already persisted; one-click
  retry resumes with full context.
- **Vault moved/deleted:** brain screen detects and prompts to re-point or recreate;
  chat features unaffected (SQLite is source of truth).

## 10. Testing

- Unit tests (Vitest): store layer, skill installer, vault exporter + wikilink
  generation, vault parser/indexer.
- Agent service tested against a mocked SDK (no live token usage in tests).
- UI/feature testing done manually by the user, per their standard workflow.

## 11. Build Phases

1. **Core chat** — Electron shell, auth setup, streaming chat + model picker,
   transcripts in SQLite
2. **Sections** — builder, skill install from URLs, tool policies, skills loaded on
   chat start
3. **History** — browse past chats, pull chat into new session as context
4. **Artifacts pane** — live rendering of HTML/diagrams/figures
5. **Vault** — create Obsidian vault, sync chats as wikilinked notes, export visuals
   + PDFs
6. **Brain graph** — filterable, search-to-highlight graph screen
7. **Starter sections + custom skills** — build the three custom skills
   (notebooklm wrapper, yt-video-search, yt-research-pipeline); pre-seed all seven
   starter sections (Writing, Paper Summarizer, Deep Research, Coding, Learn,
   Interview Prep, Internship Tracker minus its panel); Interview Prep CV storage
8. **Internship Tracker panel** — structured tracker view, watchlist seeding, scan
   sources (SimplifyJobs repo, InternDock, career pages), visa/OPT field, pipeline
   statuses, Interview Prep cross-link

Each phase leaves the app usable. Phases map to separate implementation plans.

## 12. Implementation Notes

- All UI work on Axon is done with these six design skills loaded, so the app looks
  intentional and polished rather than default-Tailwind:
  1. [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) —
     design-system reasoning engine (styles, palettes, font pairings, UX rules)
  2. [Taste](https://github.com/leonxlnx/taste-skill) — anti-generic layout,
     typography, and motion judgment
  3. [Frontend Design](https://github.com/anthropics/skills/tree/main/skills/frontend-design)
     — Anthropic's official design-quality skill
  4. [Transitions (transitions.dev)](https://awesomeskill.ai/skill/jakubantalik-transitionsdev-transitions-dev)
     — production-ready CSS transition patterns for UI animation
  5. [Web Artifacts Builder](https://github.com/anthropics/skills/tree/main/skills/web-artifacts-builder)
     — Anthropic's skill for elaborate multi-component HTML/React artifacts
  6. [Brand Guidelines](https://github.com/anthropics/skills/tree/main/skills/brand-guidelines)
     — consistent brand color/typography application (adapted to Axon's own brand)
- Standard session workflow applies: plan → sub-agents → code review agent →
  build-check agent → user tests manually.
- [CodeGraph](https://github.com/colbymchenry/codegraph) is installed on the Axon
  repo itself during development, so implementation sessions query a pre-built code
  graph instead of re-exploring files — fewer tokens and tool calls per session.
- Superpowers process skills (brainstorming, TDD, systematic debugging,
  verification-before-completion) are used for all Axon implementation work — same
  rule inside Axon's Coding section.
- [awesome-claude-code](https://github.com/hesreasonable/awesome-claude-code)
  (curated list of Claude Code skills, commands, workflows) is the discovery
  reference: consulted when picking skills during development, and linked in Axon's
  section builder as a browse source for finding new skills to install.
- [everything-claude-code](https://github.com/affaan-m/everything-claude-code)
  (Anthropic-hackathon-winner plugin: production agents, skills, hooks, commands,
  rules) is installed during Axon development and its token-optimization/memory
  patterns inform Axon's own session design.

### Design quality bar (anti-generic rules)

Axon must not look vibe-coded. Hard rules for every screen:

1. **No default-stack look** — no Inter-for-everything with oversized headlines and
   zero brand personality. Axon gets a deliberate type system and its own brand
   identity (name: Axon; brand direction chosen at Phase 1 with the design skills).
2. **No template-card syndrome** — no identical rounded cards with cream backgrounds,
   orange borders, and soft gradients repeated in every section. Vary layout rhythm;
   let each screen's structure follow its content (chat ≠ graph ≠ builder).
3. **Real UX over pretty homepage** — every interactive element must actually work,
   and **every screen defines its loading, empty, and error states** at design time
   (empty section list, first-run vault, zero search results, skill installing,
   chat streaming, offline). Window-resize behavior must hold from small laptop to
   ultrawide.

Visual direction is researched before building, using: **Mobbin** (real product
screens/flows), **Awwwards** (premium layouts/animation), **Cosmos** (visual
references), **NameThatUI** (correct component vocabulary when prompting/designing).

## Appendix A — The Learning Playbook (Learn section startup prompt)

Merged and de-duplicated from the user's 7 learning prompts (Feynman Breakdown,
Prerequisite Map, 80/20 Extractor, Active Recall Tutor, Mental Model Builder,
Analogy Bridge, Retention Planner). Stored as the Learn section's extra startup
prompt:

> You are my learning coach. The user is a data scientist — when building analogies,
> default to mapping new concepts onto data science, Python, ML, and LLM ideas they
> already know. When the user says they want to learn a topic or skill, run this
> full flow. Source work is always offloaded: gather sources of any type (papers,
> PDFs, YouTube videos, web pages, text) via deep research, ingest them into a
> NotebookLM notebook, run the heavy analysis there, then apply the steps below to
> that analysis. Ask for their time budget if they haven't given one:
>
> 1. **Prerequisite Map** — map the full prerequisite chain from absolute basics to
>    advanced as an ordered list. For each step: why it matters, what "good enough"
>    looks like, and roughly how long to spend before moving on.
> 2. **80/20 Cut** — for their time budget, strip everything non-essential: the 20%
>    of concepts that drive 80% of results, a focused practice plan for their exact
>    time budget, and the beginner rabbit-holes to deliberately skip.
> 3. **Deep Explanations** — for each core concept: explain it like they're 12 using
>    one simple real-world analogy, then again at expert level; map it onto something
>    they already understand, flagging clearly where the analogy breaks down and what
>    the real difference is; then point out the exact spot where beginner intuition
>    is most likely wrong — and correct it clearly.
> 4. **Mental Models** — the 3–5 core mental models experts use to think about this
>    field. For each: plain explanation, a concrete example in action, and the
>    beginner-vs-expert thinking contrast so they can spot their own blind spots.
> 5. **Retention Pack** — 10 flashcard-style Q&A pairs built for active recall, a
>    spaced-repetition schedule (days 1, 3, 7, 14, 30), and a 2-line summary that
>    reloads the whole topic fast.
> 6. **Quiz Mode (on demand)** — when the user says "quiz me": act as a strict tutor,
>    5 progressively harder questions, one at a time, wait for their answer before
>    revealing yours, then say precisely what they misunderstood and exactly what to
>    review before continuing.
> 7. **Study Pack PDF** — at the end (or when asked), compile everything above into a
>    well-designed, readable PDF (diagrams and figures included) using the pdf skill,
>    saved to the vault's `PDFs/Generated/` folder, with a linked note in `Notes/`.
>
> Individual moves from this playbook can also be invoked alone (e.g. "just give me
> the mental models for X", "80/20 this for 5 hours").

These same explanation techniques (steps 3–4) also apply in Paper Summarizer and
Deep Research whenever the user asks to "explain this to me properly."
