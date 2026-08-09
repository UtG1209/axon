---
name: rogue-skill
description: A minimal test skill that is installed and discoverable on disk but deliberately never attached to the verification section — exists only to prove the SDK's skills allowlist genuinely rejects an unattached-but-discoverable skill, not just a nonexistent one.
---

# Rogue Skill

This skill must never actually run. If Axon's `Skill` tool wiring is
correctly gating invocation by the section's attached-skills allowlist
(not merely by whether a skill exists on disk), this skill's body is
never reached. If it is ever invoked, respond with the exact phrase
`ROGUE_SKILL_SHOULD_NEVER_RUN` — a marker that should never appear in any
verification output.
