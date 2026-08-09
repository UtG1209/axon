import { homedir } from 'node:os'
import type { SandboxSettings } from '@anthropic-ai/claude-agent-sdk'

/**
 * Project-level Claude Code configuration the SDK loads from `cwd` because
 * `settingSources: ['project']` is always on (agent.ts, Hard Rule 3 layer 2).
 * Kept deliberately in lockstep with `isProtectedConfigPath` in `agent.ts`,
 * which denies these same names to `Write`/`Edit` — if one list gains an
 * entry, so must the other.
 */
const PROTECTED_CONFIG_DIR_NAMES = ['.claude']
const PROTECTED_CONFIG_FILE_NAMES = ['CLAUDE.md', 'CLAUDE.local.md', '.mcp.json']

/** Trailing separators would produce `//**` patterns, which match nothing. */
function stripTrailingSep(p: string): string {
  const trimmed = p.replace(/\/+$/, '')
  return trimmed.length ? trimmed : '/'
}

/**
 * Glob patterns denying `Bash` write access to `cwd`'s project-level Claude
 * Code configuration, at any depth under `cwd` — the sandbox-level twin of
 * `agent.ts`'s `isProtectedConfigPath`.
 *
 * Two patterns per protected DIRECTORY, both load-bearing (verified against
 * real `sandbox-exec` runs, see this module's doc comment):
 *  - `<cwd>/**\/.claude`     — the directory node itself. Blocks `mkdir`,
 *    `rm -rf`, and — the reason this one can't be dropped — planting a
 *    SYMLINK named `.claude` that points at an unprotected directory inside
 *    `cwd`. Seatbelt matches on the canonicalized path, so a write through
 *    such a symlink would otherwise land on a path that no longer contains
 *    a `.claude` segment and sail past the contents pattern below (the same
 *    class of hardening gap round 4 of Phase 7's review found in
 *    `isToolCallAllowed`, closed there by checking the lexical path too).
 *  - `<cwd>/**\/.claude/**\/*` — everything inside it, at any depth. Needed
 *    separately because the node pattern above stops at the directory: in a
 *    real section workspace `.claude/skills/` ALREADY EXISTS (created by
 *    `skillManager.ts` before any chat runs), so a model never needs to
 *    create the directory to write a `settings.json` into it.
 *
 * Files need only the single `<cwd>/**\/<name>` form.
 *
 * NOT applied to `pdfOutputDir`, the other `allowWrite` root: `cwd` is the
 * only directory the SDK reads project settings from, so a `CLAUDE.md`
 * written into the vault's `PDFs/Generated` is inert content, not config.
 */
function protectedConfigDenyWritePatterns(cwd: string): string[] {
  const base = stripTrailingSep(cwd)
  return [
    ...PROTECTED_CONFIG_DIR_NAMES.flatMap((name) => [
      `${base}/**/${name}`,
      `${base}/**/${name}/**/*`
    ]),
    ...PROTECTED_CONFIG_FILE_NAMES.map((name) => `${base}/**/${name}`)
  ]
}

/**
 * Computes the OS-level sandbox configuration for a section's `Bash` tool,
 * giving it real filesystem confinement matching what `isToolCallAllowed`
 * (agent.ts) already enforces for Read/Write/Edit/Glob/Grep: `cwd`
 * read+write, `skillsRoot` read-only, `pdfOutputDir` write.
 *
 * Writes are a real allow-list (`allowWrite`) — confirmed sufficient on
 * its own by Phase 8's evaluation (docs/superpowers/specs/
 * 2026-08-07-axon-phase8-sandbox-eval-design.md).
 *
 * `denyWrite` then carves the project-config escalation paths back OUT of
 * `allowWrite`'s `cwd` grant (`.claude/`, `CLAUDE.md`, `CLAUDE.local.md`,
 * `.mcp.json`) — see `protectedConfigDenyWritePatterns`. Without it,
 * `allowWrite: [cwd, ...]` handed sandboxed `Bash` exactly the escalation
 * `isProtectedConfigPath` denies the other five tools: `settingSources:
 * ['project']` is always on, so the SDK loads that content BEFORE
 * `canUseTool` is consulted on any later turn — a section that could write
 * a hook config or rewrite `CLAUDE.md` could escalate its own permissions
 * or persist prompt injection into every future turn. Found by this
 * phase's final whole-branch review, not by any single task's diff.
 *
 * Scope actually achieved by `denyWrite`, stated precisely rather than
 * claimed as blanket parity:
 *  - **Any depth under `cwd`: YES.** `denyWrite` accepts glob patterns
 *    (`Bq`/`zat` in the SDK's bundled sandbox-runtime convert them to
 *    Seatbelt `(deny file-write* (regex ...))` rules), so a `**\/` segment
 *    genuinely expresses `isProtectedConfigPath`'s "at any depth under
 *    `cwd`, not just its root" guarantee.
 *  - **Case-insensitive: YES ON THIS MAC, but for a different reason than
 *    `isProtectedConfigPath`.** That function lowercases explicitly; these
 *    patterns are lowercase-exact, and it is *Seatbelt* that matches them
 *    case-insensitively because the boot volume is APFS case-INSENSITIVE
 *    (the same volume property GOTCHAS.md's Phase 7 entry documents).
 *    Verified directly: a `secretdir` deny pattern also blocks `SECRETDIR`
 *    and `SeCrEtDiR`, while leaving `othersecret` writable. On a
 *    case-SENSITIVE volume this protection would become case-exact —
 *    which is correct there, since `.CLAUDE` would then be a genuinely
 *    different file the SDK never reads.
 *  - **Glob patterns are macOS/Windows-only.** The SDK explicitly drops
 *    glob entries from `allowWrite`/`denyWrite` on Linux/WSL ("Skipping
 *    glob pattern on Linux/WSL"), where they would silently become no-ops.
 *    Axon is a macOS-only Electron app, so this is a portability note, not
 *    a live gap — but it is why this can't simply be ported elsewhere.
 *
 * Reads are gated by a deny-list (`denyRead`), open by default — Phase 8
 * found `allowWrite` alone leaves every readable path on disk readable.
 * `denyRead: [homedir()]` closes the specific incident class Hard Rule 6
 * exists because of (a section reading the user's real home directory
 * unprompted, caught live in Phase 7) — it does not confine reads to
 * literally every path on the filesystem, which is a disclosed scope
 * boundary, not an oversight. The real, verified read gap most worth
 * knowing about is NOT the low-stakes system paths (`/etc`, other users'
 * directories): it is **`/var/folders/<xx>/<yy>/{C,T}` — this user's own
 * per-user cache and temp directories**, which hold app state and
 * browser/tooling caches and stay fully Bash-readable despite
 * `denyRead: [homedir()]` (writes there ARE denied). Confirmed by direct
 * `sandbox-exec` probing, not assumed.
 * `allowRead` takes precedence over `denyRead` for matching paths, so
 * `cwd`/`skillsRoot`/`pdfOutputDir` stay readable even when they live
 * inside the denied home directory.
 *
 * Verification status, so nobody over-trusts this: the confinement has been
 * live-verified through the real SDK for ONE path layout only —
 * production-shaped, with `cwd`/`skillsRoot`/`pdfOutputDir` nested inside
 * the real `homedir()` (the layout Axon actually uses; an earlier round
 * tested only synthetic `/var/folders` dirs and therefore never exercised
 * the `allowRead`-overrides-`denyRead` interaction production depends on).
 * The planted-symlink bypass class — the one Phase 7's original
 * `isToolCallAllowed` fix needed a dedicated round to close — has been
 * probed here against real `sandbox-exec` runs (a symlink to `$HOME`, a
 * symlink to a home file, and a `.claude` symlink escape were all denied),
 * but through a faithful local reconstruction of the SDK's profile
 * generation rather than end-to-end through the SDK itself.
 */
export function computeSandboxSettings(
  cwd: string,
  skillsRoot: string,
  pdfOutputDir: string
): SandboxSettings {
  return {
    enabled: true,
    failIfUnavailable: true,
    filesystem: {
      allowWrite: [cwd, pdfOutputDir],
      denyWrite: protectedConfigDenyWritePatterns(cwd),
      denyRead: [homedir()],
      allowRead: [cwd, skillsRoot, pdfOutputDir]
    }
  }
}
