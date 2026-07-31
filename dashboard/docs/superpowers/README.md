# Superpowers

This folder documents Claude Code superpower features used in this project.

## What Are Superpowers?

Superpowers are advanced Claude Code capabilities invoked during planning and execution:

| Superpower | How to Invoke | When to Use |
|------------|--------------|-------------|
| **Plan Mode** | Claude enters it automatically before implementation | Any non-trivial feature — review the plan before code is written |
| **Plan Agent** | `/plan` or via Agent with `subagent_type=Plan` | Architectural decisions, multi-file changes, new tabs |
| **Multi-agent** | `Agent(run_in_background=true)` | Parallel research (e.g. comparing two APIs simultaneously) |
| **Subagent Explore** | `Agent(subagent_type=Explore)` | Finding where something is defined across the codebase |

## Convention for This Project

- **Every new tab or major feature** must have a plan in `docs/plans/` before coding starts.
- Plans are created with the Plan agent and approved by the user before implementation.
- Superpowers used during a session are noted in the relevant plan file.
