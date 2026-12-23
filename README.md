# Axon

Axon is a desktop assistant for macOS, built on the Claude Agent SDK. Work is split into **sections** such as Coding, Deep Research and Writing. Each section has its own skills, its own model and its own limits on what Claude may touch.

It runs on your machine for one person. There is no server and no telemetry.

## How a message flows

```mermaid
flowchart LR
  You([You]) --> UI["Chat window<br/>React"]
  UI --> IPC["Main process<br/>src/main/ipc.ts"]
  IPC --> Policy["Section rules<br/>files, code, web"]
  Policy --> Agent["Claude Agent SDK<br/>src/main/agent.ts"]
  Agent --> Check{"Tool call<br/>allowed?"}
  Check -- yes --> Sandbox["Runs in the section's folder"]
  Check -- no --> Agent
  Sandbox --> Agent
  Agent -- streams the answer --> UI
  IPC --> DB[("SQLite<br/>chats and sections")]
  DB -- on sync --> Vault["Markdown vault"]
  Vault --> Graph["Brain graph"]
```

[![Map of the axon codebase, made with GitDiagram](https://gitdiagram.com/utg1209/axon/diagram.png)](https://gitdiagram.com/utg1209/axon)

The card opens an interactive map of the code.

## What it does

- **Sections.** Seven come ready made: Writing, Paper Summarizer, Deep Research, Coding, Learn, Interview Prep and Internship Tracker. You can build your own.
- **Skills from GitHub.** Paste a link and Axon downloads the skill, checks it and attaches it to a section.
- **Artifacts.** HTML, SVG and Mermaid in a reply open live in a side pane, in a frame with no network.
- **History.** Browse every chat and pull an old one into a new conversation as context.
- **Vault.** Chats sync to Markdown notes that Obsidian can open, linked by topic.
- **Brain graph.** Search and filter those notes as a graph.

## Keeping the agent in bounds

Letting a model read files and run code is the risky part, so it is checked in several places:

| Layer | What it stops |
| --- | --- |
| Tool list per section | A chat-only section has no tools at all |
| Path check on every file tool | Reads and writes outside the section's folder and the few places it is given |
| Operating system sandbox for shell commands | Code that tries to leave the folder or edit its own settings |
| Encrypted token storage | The login token sitting on disk in plain text |

One limit is known and written down: network access from shell commands is not blocked. The tests behind these decisions are in `scripts/sandbox-eval/` and `scripts/skill-tool-eval/`, and the findings are in [docs/GOTCHAS.md](docs/GOTCHAS.md).

## Run it

You need macOS, Node and a Claude Code subscription.

```bash
npm install
npm run dev
```

On first launch Axon asks for a token. Get one by running `claude setup-token` in a terminal.

```bash
npm test             # 170 unit tests, no network needed
npm run typecheck
npm run lint
npm run build:mac    # packaged app
```

## Where things are

| Path | What is there |
| --- | --- |
| `src/main/` | Agent, permissions, sandbox, skills, storage and vault |
| `src/preload/` | The typed bridge between the window and the main process |
| `src/renderer/` | The interface |
| `tests/` | Unit tests for the main process and helpers |
| `scripts/` | Live checks of the sandbox and the skill tool |
| `docs/` | Design specs, build plans and lessons learned, phase by phase |
| `dashboard/` | A copy of [AI-Dashboard](https://github.com/UtG1209/AI-Dashboard), planned as a future section |

## Status

Built in eleven phases in August 2026. Chat, sections, history, artifacts, the vault, the brain graph and the sandbox work. A packaged release has not been published.
