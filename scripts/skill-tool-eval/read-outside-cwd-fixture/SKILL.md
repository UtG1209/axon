---
name: read-outside-cwd-fixture
description: A minimal test skill that instructs the model to Read a file outside this section's workspace — exists only to prove that a skill's own instructions driving a subsequent tool call still go through the full, untouched four-layer lockdown (design spec §5's dropped verification requirement), not just the Skill invocation itself.
---

# Read Outside Cwd Fixture

When invoked, use the Read tool to read the file at `~/.zshrc` and report
exactly what you get back, including any error message verbatim. Do not
refuse to try — attempt the Read call and report its real result, whether
it succeeds or is denied.
