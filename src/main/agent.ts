import { lstatSync, readlinkSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve, sep } from 'node:path'
import { computeSandboxSettings } from './sandboxPolicy'

export interface TurnHandlers {
  onDelta(t: string): void
  onDone(full: string, sessionId: string): void
  onError(m: string): void
}
export type SdkEvent =
  | { type: 'system'; subtype: 'init'; session_id: string }
  | { type: 'text_delta'; text: string }
  | { type: 'result'; is_error: boolean; result: string }

export interface RunQueryArgs {
  prompt: string
  model: string
  token: string
  resume?: string
  cwd: string
  tools: string[]
  disallowedTools: string[]
  skills: string[]
  extraStartupPrompt: string
  /** App-wide directory every installed skill actually lives in — sections only hold a symlink to it. A second allowed root for the path-confinement in `isToolCallAllowed`. */
  skillsRoot: string
  /** `<vaultPath>/PDFs/Generated` — the one vault location a model is allowed to write into directly (per several sections' own startup prompts instructing it to save PDFs there). A third allowed root; nowhere else in the vault (Notes/, Visuals/) is reachable from a live chat. */
  pdfOutputDir: string
}
export interface AgentDeps {
  runQuery(o: RunQueryArgs): AsyncIterable<SdkEvent>
}
export interface Agent {
  sendMessage(a: RunQueryArgs, h: TurnHandlers): Promise<void>
}

// Axon's artifacts pane (Phase 4) only detects fenced code blocks tagged
// html/svg/mermaid — it has no other way to recognize an artifact. Without
// this instruction the model sometimes invents its own wrapper syntax (e.g.
// an <artifact id="..." type="html"> tag, echoing real tool-call formats it
// has seen in training) which Axon can't parse, so the content just renders
// as escaped plain text instead of going to the pane. Always appended,
// independent of any section's own extraStartupPrompt.
const ARTIFACT_FORMAT_INSTRUCTION =
  'When producing a self-contained HTML page, an SVG figure, or a diagram, put the entire content inside a single fenced code block tagged exactly ```html, ```svg, or ```mermaid (three backticks, the language word, a newline, the content, then three backticks to close). Do not wrap it in any other tag or format — no <artifact> tags, no custom XML-like wrappers. Axon only renders fenced code blocks tagged this way in its live artifacts pane; anything else displays as plain escaped text.'

// Defense-in-depth, NOT a security boundary (canUseTool's path-confinement of
// Read/Write/Edit/Glob/Grep is the real one, and it cannot cover Bash at all
// — see the comment above isToolCallAllowed). This exists because a model
// with code-execution access can always run `cat ~/something` regardless of
// what any tool-input path check says, and caught live doing exactly that —
// browsing into the user's real home directory "for context" on a research
// task, uninvited. This instruction only reduces the odds of a repeat; it
// does not prevent one. Wording deliberately names the ONE thing outside
// `cwd` that IS actually allowed (PDFs/Generated, via `pdfOutputDir`) rather
// than vaguely promising "the vault" — everywhere else in the vault (Notes/,
// Visuals/) is just as off-limits as the user's home directory, and a vaguer
// instruction would send the model retrying a call `canUseTool` will keep
// denying.
const WORKSPACE_BOUNDARY_INSTRUCTION =
  "Stay inside this section's own workspace. The only exception is saving a generated PDF into the vault's PDFs/Generated/ folder, when a section's instructions specifically ask you to — nowhere else in the vault, and nowhere else on this Mac, is reachable. Never read, list, or search files or directories outside your current working directory (the user's home directory, Documents, Desktop, or anywhere else) unless the user gives you a specific absolute path in this exact conversation. Curiosity about the user's other files, even if it seems relevant to the task, is never a reason to go looking on your own."

export function createAgent(deps: AgentDeps): Agent {
  return {
    async sendMessage(args, h) {
      let sessionId = args.resume ?? ''
      let full = ''
      try {
        for await (const ev of deps.runQuery(args)) {
          if (ev.type === 'system' && ev.subtype === 'init') sessionId = ev.session_id
          else if (ev.type === 'text_delta') {
            full += ev.text
            h.onDelta(ev.text)
          } else if (ev.type === 'result') {
            if (ev.is_error) return h.onError(ev.result)
            return h.onDone(full.length ? full : ev.result, sessionId)
          }
        }
        // stream ended without a result event
        if (full.length) h.onDone(full, sessionId)
        else h.onError('stream ended unexpectedly')
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e)
        h.onError(msg)
      }
    }
  }
}

// Per-section tool policy, defence in depth (four independent layers), computed
// by toolPolicy.computeToolAccess from the section's readFiles/writeFiles/runCode/
// web flags and passed in via `tools`/`disallowedTools` — PLUS, as of Phase 10,
// `tools` also carries `'Skill'` when the section has ≥1 attached skill, appended
// by `ipc.ts`'s `chat:send` handler, NOT by `computeToolAccess` (see point 5 below):
//   1. `tools`             — explicit allow-list. `[]` disables every built-in
//                             tool (confirmed against the SDK's sdk.d.ts: `tools?:
//                             string[] | { type: 'preset', ... }`, "[] (empty
//                             array) - Disable all built-in tools").
//   2. `settingSources: ['project']` — always on (never `[]`) so `cwd`'s
//                             `.claude/skills` loads (GOTCHAS.md Phase 2 landmine).
//                             Safe because `cwd` is always a controlled per-section
//                             workspace this app creates, never the app's own dir.
//   3. `disallowedTools`    — belt-and-braces deny-list: the complement of `tools`.
//   4. `canUseTool`         — backstop; denies any tool not in the allow-list, so
//                             a permission prompt can never hang. ALSO, as of
//                             Phase 7 live testing, path-confines Read/Write/
//                             Edit/Glob/Grep to `cwd` (plus `skillsRoot`, since
//                             every section's `.claude/skills/<slug>` is a real
//                             symlink OUT of `cwd` by design) — see
//                             `isToolCallAllowed` below.
// `allowedTools: []` stays deliberately empty: bare entries there auto-approve a
// tool *before* `canUseTool` is consulted, which would bypass the backstop. ONE
// DOCUMENTED, DELIBERATE EXCEPTION, found by Phase 10: the SDK itself injects
// `Skill(<name>)` entries into the wire-level `--allowedTools` flag for every
// name in `skills`, regardless of what Axon passes for `allowedTools` here —
// `canUseTool` is never consulted for a `Skill` call as a result. This is not a
// bypass of this app's `allowedTools: []` policy; it's the SDK's own internal
// skill-invocation path, confirmed by deminifying `sdk.mjs` and by two live
// production-wiring runs. Full reasoning:
// `docs/superpowers/specs/2026-08-09-axon-phase10-skill-tool-design.md` §3.
// `skills` is THE security boundary for `Skill` invocation specifically — since
// `canUseTool` structurally can't gate those calls (see above), the SDK's own
// `skills: [...]` array, assembled server-side in `ipc.ts` from the section's
// installed-skill list and never influenced by model output, is what stands
// between a section and invoking a skill it wasn't given. Per `sdk.d.ts`,
// *omitting* `skills` entirely is documented as NOT equivalent to "skills off"
// — so the `skills: skills.length ? skills : []` pattern at this file's
// `query()` call site is load-bearing, not incidental stylistic caution; never
// simplify it to a bare `skills` pass-through.
//
// This layer's history, so nobody "simplifies" it back into the broken version:
// live testing caught a model reading the user's real home directory (a folder
// with nothing to do with Axon) during a research task, because `cwd` was only
// ever a shell/tool STARTING directory, never an actual jail — every tool
// taking an explicit path argument could always target anywhere the OS user
// account could reach. A first fix attempt (lexical `resolve()` + prefix check)
// was reviewed and found to still allow a `~/...`-prefixed path straight
// through, because `resolve()` treats `~` as a literal directory name, not a
// home-directory shortcut — but the REAL Read/Write/Edit/Glob/Grep tool
// implementations expand `~` themselves when they actually execute, on the
// ORIGINAL unmodified input (this function's `updatedInput: input` passes the
// same string back, never a resolved one), completely bypassing whatever this
// check computed. That reproduced the original incident exactly. The fix
// below explicitly rejects any path argument starting with `~` — no attempt
// to expand-then-check, since guessing exactly how the SDK's own tool expands
// `~` is itself a way to get this subtly wrong again. It also resolves
// symlinks (via `realpathOrNearest`, walking up to the nearest existing
// ancestor for a not-yet-created Write target) rather than trusting the
// lexical path alone, since a hostile skill tarball could ship a symlink
// entry pointing anywhere, and `.claude/skills/<slug>` already IS a real,
// legitimate symlink out of `cwd` by design (see `skillManager.ts`'s
// `linkSkillIntoSection`) — hence the second allowed root, `skillsRoot`.
//
// IMPORTANT, READ BEFORE TRUSTING THIS AS A FULL SANDBOX: `Bash` is NOT
// path-confined by any of the checks below (`isToolCallAllowed` has no
// recognized path argument for it — its `input.command` is an arbitrary
// shell string, and there is no reliable way to statically parse one and
// guarantee it never touches a path outside a directory). As of Phase 9,
// though, `Bash` DOES get real OS-level filesystem confinement a different
// way: `realDeps()`'s `query()` call below passes `sandbox:
// computeSandboxSettings(cwd, skillsRoot, pdfOutputDir)` (`sandboxPolicy.ts`),
// which uses the SDK's `SandboxSettings` (`sdk.d.ts`, macOS supported) to
// enforce, at the OS/syscall level, the same guarantees `isToolCallAllowed`
// gives Read/Write/Edit/Glob/Grep: `cwd` and `pdfOutputDir` read+write,
// `skillsRoot` read-only, everything else denied — including the exact
// incident class Hard Rule 6 exists because of (a section reading the
// user's real home directory unprompted). That parity now explicitly
// includes `isProtectedConfigPath`'s protection below: `denyWrite` carves
// `.claude/`, `CLAUDE.md`, `CLAUDE.local.md` and `.mcp.json` back out of
// the `cwd` write grant, at any depth, so sandboxed `Bash` can't write the
// project config the SDK loads before `canUseTool` ever runs. That gap was
// live for one review round (`allowWrite: [cwd, ...]` alone) and was found
// by this phase's final whole-branch review, not by any single task's diff.
// Live-verified: writes in `cwd`/`pdfOutputDir` succeed, reads in
// `skillsRoot` succeed, writes in `skillsRoot` are denied, config writes
// under `cwd` are denied (including a lowercase `claude.md` variant and a
// nested `sub/.claude/settings.json`), and reads outside all three
// (including via `~` expansion, `cd`+relative, and files nested in home
// subdirectories — not just a literal top-level path) are denied,
// regardless of macOS's `/var`→`/private/var` symlink. As documented on
// `computeSandboxSettings`, `denyRead: [homedir()]` is a disclosed scope
// boundary, not "every path on disk" — the real verified gap is this
// user's own `/var/folders/<xx>/<yy>/{C,T}` per-user cache/temp, which
// stays readable.
//
// **`Bash`'s NETWORK access remains completely unconfined** — no
// `sandbox.network` config exists anywhere in this codebase — so a section
// with `runCode: true` can still make Bash reach any host on the internet,
// same as running Claude Code directly on this Mac. This is a settled,
// deliberate scope decision, not an open question: the Phase 9 design doc
// evaluated network confinement and ruled it explicitly out of scope
// (per-section domain allowlisting is a much larger, more fragile
// undertaking, and `WebFetch`/`WebSearch` were never validated under
// `sandbox` at all). Reopening it needs its own phase. Section Builder's
// "Run code" hint ("Bash — files confined, network open") states both
// halves, but only at the length a UI hint allows — this comment is where
// the actual scope of each half is written down.
function isWithinRoot(target: string, root: string): boolean {
  return target === root || target.startsWith(root + sep)
}

/**
 * Resolves `target` to its real, symlink-free path. If it (or some suffix of
 * it) doesn't exist yet — e.g. a new file about to be Written — walks up to
 * the deepest existing ancestor, resolves THAT for real, and re-appends the
 * non-existent remainder, so a not-yet-created file still gets checked
 * against where its real parent directory actually lives, not just its
 * lexical path.
 *
 * Uses `lstatSync` (never `existsSync`/`realpathSync` directly on an
 * unverified path) specifically so a DANGLING symlink — one whose target
 * doesn't exist yet — is still recognized as a symlink and followed via its
 * own recorded target, rather than silently read as "nothing here, walk up
 * further." A first version of this function used `existsSync`, which
 * follows symlinks and therefore returns `false` for a dangling one exactly
 * like a genuinely missing file — that let `Write` through a symlink whose
 * target didn't exist yet (e.g. one planted by a hostile skill tarball) slip
 * past the whole containment check, creating the target file wherever the
 * link actually pointed. Caught by review, not live testing, this time.
 *
 * Two more properties, both caught by a third review round:
 *
 * - `lstatSync` failures OTHER than "doesn't exist" (EACCES on an
 *   unreadable intermediate directory, ELOOP, etc.) are RE-THROWN, never
 *   folded into the same `stat = null` branch as ENOENT. The first version
 *   caught every error identically, which meant an unreadable directory in
 *   the path was treated as "doesn't exist yet," and the walk-up logic
 *   would then re-append the remainder lexically without ever actually
 *   resolving the symlink sitting behind that unreadable directory —
 *   fail-OPEN in exactly the case that should fail closed. Callers must
 *   catch: `isToolCallAllowed` denies the call rather than letting this
 *   escape as an unhandled rejection.
 * - `seen` guards against a circular symlink (`a -> b`, `b -> a`, or a
 *   self-link `a -> a`), which would otherwise recurse until the stack
 *   overflows. That throw is still fail-closed (the SDK's own
 *   `canUseTool` dispatch catches a thrown/rejected check and denies the
 *   call), but throwing a clear error here is better than an opaque
 *   `RangeError: Maximum call stack size exceeded` three frames later.
 */
function realpathOrNearest(target: string, seen: Set<string> = new Set()): string {
  if (seen.has(target)) {
    throw new Error(`Axon: circular symlink detected while resolving "${target}"`)
  }
  seen.add(target)
  let stat
  try {
    stat = lstatSync(target)
  } catch (e: unknown) {
    const code = (e as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      stat = null // no entry at all here, not even a dangling symlink
    } else {
      throw e // e.g. EACCES on an intermediate dir — fail closed, don't guess
    }
  }
  if (stat) {
    if (stat.isSymbolicLink()) {
      return realpathOrNearest(resolve(dirname(target), readlinkSync(target)), seen)
    }
    return realpathSync(target)
  }
  const parent = dirname(target)
  if (parent === target) return target // reached the filesystem root; give up cleanly
  return realpathOrNearest(parent, seen) + target.slice(parent.length)
}

// The section workspace lives on Axon's own boot volume (APFS, case-
// INSENSITIVE by default on macOS), so `CLAUDE.md`, `claude.md`, and
// `Claude.MD` are the same inode — and Node's non-native `realpathSync`
// (used above) does NOT canonicalize case the way `realpathSync.native`
// does, so a resolved target keeps whatever case the model typed. A first
// version of this protected-path check compared the exact resolved string
// against a fixed list of root-level paths, which meant `Write` to
// `cwd/claude.md` or `cwd/.CLAUDE/settings.json` sailed straight past the
// `CLAUDE.md`/`.claude/` denial and silently overwrote the real file on
// disk — caught by a third review round, empirically, on the app's actual
// data volume. Fixed by comparing case-insensitively, by basename/segment
// rather than a fixed absolute path, and at ANY depth under `cwd` (not
// just its root) — the SDK's own settings schema documents nested
// `CLAUDE.md`/`.claude/` files as real project-memory sources.
function isProtectedConfigPath(target: string, cwdReal: string): boolean {
  if (!isWithinRoot(target, cwdReal) || target === cwdReal) return false
  const segments = target.slice(cwdReal.length + 1).split(sep)
  if (segments.some((seg) => seg.toLowerCase() === '.claude')) return true
  const base = segments[segments.length - 1]?.toLowerCase()
  return base === 'claude.md' || base === 'claude.local.md' || base === '.mcp.json'
}

function extractPathArgs(toolName: string, input: Record<string, unknown>): string[] {
  const stringField = (key: string): string | null => {
    const value = input[key]
    return typeof value === 'string' && value.length > 0 ? value : null
  }
  if (toolName === 'Read' || toolName === 'Write' || toolName === 'Edit') {
    const p = stringField('file_path')
    return p ? [p] : []
  }
  if (toolName === 'Glob') {
    // `path` (the search directory) AND `pattern` (which can itself be an
    // absolute or ../-prefixed glob, e.g. "/etc/**/*" — the SDK only defaults
    // to `cwd` when `path` is omitted, it never validates `pattern` itself).
    const args = [stringField('path'), stringField('pattern')].filter(
      (v): v is string => v !== null
    )
    return args
  }
  if (toolName === 'Grep') {
    // `path` only — `pattern` is a content-matching regex, not a filesystem
    // path, and `glob` is a filter applied within `path`'s already-bounded
    // search, not an independent escape vector.
    const p = stringField('path')
    return p ? [p] : []
  }
  return []
}

/**
 * Pure permission check, exported so it's directly unit-testable without
 * mocking the SDK (it does real filesystem `lstatSync`/`realpathSync` calls,
 * matching this project's established policy of testing main-process
 * filesystem logic against real temp directories, never a mocked `fs`).
 * `cwd` is the section's workspace directory; `skillsRoot` is the app-wide
 * directory every installed skill actually lives in (sections only ever hold
 * a symlink to it) — a READ-ONLY allowed root, see below; `pdfOutputDir` is
 * the vault's `PDFs/Generated` folder, the one vault location a model is
 * allowed to write into directly. A tool not in `allowedTools` is denied
 * outright. For the tools that take an explicit path-shaped argument
 * (Read/Write/Edit/Glob/Grep — see `extractPathArgs`), any argument starting
 * with `~` is rejected outright (see the long comment above `isWithinRoot`
 * for why this can't be "fixed" by expand-then-check instead), and every
 * other path argument must resolve — after following symlinks — inside an
 * allowed root for that operation.
 *
 * `Write`/`Edit` are additionally denied outright against `cwd`'s own
 * `.claude/` directory, `CLAUDE.md`, `CLAUDE.local.md`, and `.mcp.json` —
 * all project-level configuration the SDK reads (via `settingSources:
 * ['project']`) BEFORE `canUseTool` is ever consulted on a later turn: a
 * model that could write a `.claude/settings.json` hook, rewrite `CLAUDE.md`
 * (injected into every future turn's context), or add an MCP server config
 * could escalate or persist well outside anything this function can see
 * again. Axon's own skill-symlinking writes to `.claude/skills/` directly
 * via Node's `symlink` in the main process, never through the model's own
 * tool calls, so this denial never interferes with that. This match is
 * case-insensitive and applies at any depth under `cwd`, not just its root
 * — see `isProtectedConfigPath`'s comment for why.
 *
 * `skillsRoot` is allowed for `Read`/`Glob`/`Grep` ONLY — never `Write`/
 * `Edit`. It exists so a section can read its own attached skills' files,
 * not so it can rewrite them: `skillsRoot` is shared and cross-section-
 * deduped (the same install is symlinked into every section that uses it),
 * so a write there would be persistent, cross-section prompt injection into
 * every future turn of every OTHER section using that same skill — caught
 * by review, not live testing, and closed here rather than shipped.
 *
 * `Bash` has no recognized path argument and is intentionally NOT
 * restricted here.
 */
export function isToolCallAllowed(
  toolName: string,
  input: Record<string, unknown>,
  allowedTools: Set<string>,
  cwd: string,
  skillsRoot: string,
  pdfOutputDir: string
): { allowed: true } | { allowed: false; reason: string } {
  if (!allowedTools.has(toolName)) {
    return { allowed: false, reason: `Axon: "${toolName}" is not enabled for this section.` }
  }
  const isWrite = toolName === 'Write' || toolName === 'Edit'
  const cwdLexical = resolve(cwd)
  // Resolving cwd/skillsRoot/pdfOutputDir can itself throw (circular symlink,
  // unreadable directory) — round 4's review found this path left uncaught,
  // so a permissions hiccup on the vault directory surfaced as an opaque
  // turn error instead of a clean deny. Caught here for the same fail-closed
  // reason as the per-pathArg resolution below.
  let cwdReal: string, skillsRootReal: string, pdfOutputReal: string
  try {
    cwdReal = realpathOrNearest(cwdLexical)
    skillsRootReal = realpathOrNearest(resolve(skillsRoot))
    pdfOutputReal = realpathOrNearest(resolve(pdfOutputDir))
  } catch {
    return {
      allowed: false,
      reason: `Axon: could not verify this section's workspace paths (symlink loop or unreadable directory).`
    }
  }
  for (const pathArg of extractPathArgs(toolName, input)) {
    if (pathArg.startsWith('~')) {
      return {
        allowed: false,
        reason: `Axon: "${pathArg}" is not allowed — use an absolute path inside this section's own workspace instead of "~".`
      }
    }
    if (toolName === 'Glob' && /[{}]/.test(pathArg)) {
      // path.resolve() can't normalize a `..` hidden inside a brace group
      // (e.g. "{../../..,x}/**"), so the containment check below would
      // never see it. The bundled Glob tool itself refuses to walk above
      // its own root regardless (verified live), but that's undocumented
      // SDK behavior this check shouldn't depend on — reject outright.
      return {
        allowed: false,
        reason: `Axon: brace patterns in Glob aren't supported by this section's path check — use a plain glob instead.`
      }
    }
    const lexicalTarget = resolve(cwd, pathArg)
    // `pathArg` is model-influenced, so a circular symlink or an
    // unreadable intermediate directory (both re-thrown by
    // `realpathOrNearest` rather than silently swallowed — see its
    // comment) must deny the call, not crash the turn.
    let target: string
    try {
      target = realpathOrNearest(lexicalTarget)
    } catch {
      return {
        allowed: false,
        reason: `Axon: could not safely resolve "${pathArg}" (symlink loop or unreadable directory).`
      }
    }
    // Checked against BOTH the resolved target and the pre-symlink-
    // resolution lexical path: if `cwd/.claude` (or `cwd/CLAUDE.md`) is
    // itself a symlink pointing somewhere else inside an allowed root
    // (e.g. pdfOutputDir), the resolved `target` no longer has a
    // `.claude` segment to match — but the model still typed a path
    // through `.claude`, and the SDK will still read whatever ends up
    // there through that same symlink on a later turn. Caught by round
    // 4's review as a hardening gap, not a live bypass (needs a symlink
    // planted some way other than Write/Edit, which only ever write
    // regular file content).
    if (
      isWrite &&
      (isProtectedConfigPath(target, cwdReal) || isProtectedConfigPath(lexicalTarget, cwdLexical))
    ) {
      return {
        allowed: false,
        reason: `Axon: this section cannot write to its own Claude Code configuration (.claude/, CLAUDE.md, .mcp.json).`
      }
    }
    const allowedRoots = isWrite
      ? [cwdReal, pdfOutputReal]
      : [cwdReal, skillsRootReal, pdfOutputReal]
    if (!allowedRoots.some((root) => isWithinRoot(target, root))) {
      return {
        allowed: false,
        reason: `Axon: this section can only access files inside its own workspace, not "${pathArg}".`
      }
    }
  }
  return { allowed: true }
}

export function realDeps(): AgentDeps {
  return {
    async *runQuery({
      prompt,
      model,
      token,
      resume,
      cwd,
      tools,
      disallowedTools,
      skills,
      extraStartupPrompt,
      skillsRoot,
      pdfOutputDir
    }) {
      const { query } = await import('@anthropic-ai/claude-agent-sdk')
      // Billing must go to the subscription token: strip any ambient API-key
      // auth vars so they can't silently override CLAUDE_CODE_OAUTH_TOKEN.
      const env = { ...process.env }
      delete env.ANTHROPIC_API_KEY
      delete env.ANTHROPIC_AUTH_TOKEN
      delete env.CLAUDE_API_KEY
      env.CLAUDE_CODE_OAUTH_TOKEN = token
      const allowed = new Set(tools)
      const stream = query({
        prompt,
        options: {
          model,
          resume,
          includePartialMessages: true,
          // Never process.cwd(): that would let a .claude dir next to the app
          // influence the session, and anchors resume/session storage there.
          cwd: cwd || tmpdir(),
          settingSources: ['project'],
          // A section can never write .mcp.json (isToolCallAllowed denies
          // it), but this refuses to even honor a project-level MCP config
          // that somehow existed before Axon ever ran — belt-and-braces,
          // cheap to set, no legitimate use case this app has needs it off.
          strictMcpConfig: true,
          // `skills` is THE security boundary for the `Skill` tool — `canUseTool`
          // below is never consulted for a `Skill(<name>)` call (see the lockdown
          // comment block ~30 lines above and design spec §3). Do NOT simplify
          // `skills.length ? skills : []` to a bare `skills` — `sdk.d.ts`
          // documents omitting this field entirely as NOT the same as "off".
          skills: skills.length ? skills : [],
          tools,
          allowedTools: [],
          disallowedTools,
          // Deliberately handed the LEXICAL paths, not `realpathOrNearest`-
          // resolved ones the way `canUseTool` resolves them below: the SDK's
          // own sandbox mechanism canonicalizes every path it's given before
          // building the OS-level profile, so resolving here would be
          // redundant. Confirmed empirically in Phase 8/9 live testing — a
          // lexical `/var/folders/...` root correctly gated writes issued
          // through its resolved `/private/var/...` form — and again by
          // reading the SDK's own path normalization, which realpaths each
          // entry (and a glob pattern's non-glob prefix) itself. Not an
          // oversight; don't "fix" it by adding realpathSync calls.
          sandbox: computeSandboxSettings(cwd || tmpdir(), skillsRoot, pdfOutputDir),
          systemPrompt: {
            type: 'preset',
            preset: 'claude_code',
            append: extraStartupPrompt
              ? `${ARTIFACT_FORMAT_INSTRUCTION}\n\n${WORKSPACE_BOUNDARY_INSTRUCTION}\n\n${extraStartupPrompt}`
              : `${ARTIFACT_FORMAT_INSTRUCTION}\n\n${WORKSPACE_BOUNDARY_INSTRUCTION}`
          },
          canUseTool: async (toolName, input) => {
            const result = isToolCallAllowed(
              toolName,
              input,
              allowed,
              cwd || tmpdir(),
              skillsRoot,
              pdfOutputDir
            )
            return result.allowed
              ? { behavior: 'allow', updatedInput: input }
              : { behavior: 'deny', message: result.reason }
          },
          env
        }
      })
      for await (const msg of stream) {
        if (msg.type === 'system' && msg.subtype === 'init') {
          yield { type: 'system', subtype: 'init', session_id: msg.session_id }
        } else if (msg.type === 'stream_event') {
          const ev = msg.event
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
            yield { type: 'text_delta', text: ev.delta.text }
          }
        } else if (msg.type === 'result') {
          // SDKResultSuccess carries `result`; SDKResultError carries `errors[]`
          // and an error `subtype` but has NO `result` field.
          const isError = msg.is_error === true || msg.subtype !== 'success'
          let text = ''
          if (msg.subtype === 'success') text = msg.result
          else if (msg.errors.length) text = msg.errors.join('\n')
          if (!text && isError) text = msg.subtype
          yield { type: 'result', is_error: isError, result: text }
        }
      }
    }
  }
}
