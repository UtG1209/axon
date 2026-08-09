import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createAgent,
  realDeps,
  isToolCallAllowed,
  type AgentDeps,
  type RunQueryArgs,
  type SdkEvent
} from '../src/main/agent'

// Mocks the SDK package itself (not agent.ts) — realDeps() dynamically
// imports it, and this replaces that import across the whole module graph so
// the `describe('realDeps', ...)` block below can inspect exactly what
// options `query()` was called with, without spawning a real SDK subprocess.
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: vi.fn() }))

const baseArgs: RunQueryArgs = {
  prompt: 'hi',
  model: 'claude-sonnet-5',
  token: 't',
  cwd: '/tmp/axon-section',
  tools: [],
  disallowedTools: ['Read'],
  skills: [],
  extraStartupPrompt: '',
  skillsRoot: '/tmp/axon-skills',
  pdfOutputDir: '/tmp/axon-vault/PDFs/Generated'
}

function fakeDeps(events: SdkEvent[], fail = false): AgentDeps {
  return {
    async *runQuery() {
      if (fail) throw new Error('spawn failed')
      for (const e of events) yield e
    }
  }
}

describe('agent', () => {
  it('streams deltas then reports done with session id', async () => {
    const agent = createAgent(
      fakeDeps([
        { type: 'system', subtype: 'init', session_id: 'sess-9' },
        { type: 'text_delta', text: 'Hel' },
        { type: 'text_delta', text: 'lo' },
        { type: 'result', is_error: false, result: 'Hello' }
      ])
    )
    const deltas: string[] = []
    let done: { text: string; sid: string } | null = null
    await agent.sendMessage(baseArgs, {
      onDelta: (t) => deltas.push(t),
      onDone: (text, sid) => {
        done = { text, sid }
      },
      onError: () => {
        throw new Error('should not error')
      }
    })
    expect(deltas).toEqual(['Hel', 'lo'])
    expect(done).toEqual({ text: 'Hello', sid: 'sess-9' })
  })

  it('reports SDK result errors via onError', async () => {
    const agent = createAgent(
      fakeDeps([
        { type: 'system', subtype: 'init', session_id: 's' },
        { type: 'result', is_error: true, result: 'usage limit reached' }
      ])
    )
    let err = ''
    await agent.sendMessage(baseArgs, {
      onDelta: () => {},
      onDone: () => {
        throw new Error('no')
      },
      onError: (m) => {
        err = m
      }
    })
    expect(err).toContain('usage limit')
  })

  it('reports thrown exceptions via onError', async () => {
    const agent = createAgent(fakeDeps([], true))
    let err = ''
    await agent.sendMessage(baseArgs, {
      onDelta: () => {},
      onDone: () => {},
      onError: (m) => {
        err = m
      }
    })
    expect(err).toContain('spawn failed')
  })

  it('forwards the computed policy, cwd, skills, and startup prompt to runQuery untouched', async () => {
    let seen: RunQueryArgs | null = null
    const agent = createAgent({
      async *runQuery(o) {
        seen = o
        yield { type: 'result', is_error: false, result: 'ok' }
      }
    })
    await agent.sendMessage(
      {
        ...baseArgs,
        tools: ['Read', 'Glob'],
        skills: ['paper-summarizer'],
        extraStartupPrompt: 'Be terse.'
      },
      {
        onDelta: () => {},
        onDone: () => {},
        onError: () => {
          throw new Error('no')
        }
      }
    )
    expect(seen!.tools).toEqual(['Read', 'Glob'])
    expect(seen!.skills).toEqual(['paper-summarizer'])
    expect(seen!.cwd).toBe('/tmp/axon-section')
    expect(seen!.extraStartupPrompt).toBe('Be terse.')
  })
})

// isToolCallAllowed does real existsSync/realpathSync calls (that's the whole
// point — a first version that only did lexical resolve() was reviewed and
// found to still allow a `~/...`-prefixed path straight through, and to have
// no defense against a symlink pointing outside the allowed roots), so these
// tests run against real temp directories, matching this project's
// established policy of never mocking fs for main-process filesystem logic.
describe('isToolCallAllowed', () => {
  const allowed = new Set(['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash'])
  let root: string
  let cwd: string
  let skillsRoot: string
  let pdfOutputDir: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'axon-agent-'))
    cwd = join(root, 'sections', 'deep-research')
    skillsRoot = join(root, 'skills')
    pdfOutputDir = join(root, 'vault', 'PDFs', 'Generated')
    mkdirSync(cwd, { recursive: true })
    mkdirSync(skillsRoot, { recursive: true })
    mkdirSync(pdfOutputDir, { recursive: true })
  })

  afterEach(() => rmSync(root, { recursive: true, force: true }))

  function check(
    toolName: string,
    input: Record<string, unknown>,
    allowedTools: Set<string> = allowed
  ): { allowed: true } | { allowed: false; reason: string } {
    return isToolCallAllowed(toolName, input, allowedTools, cwd, skillsRoot, pdfOutputDir)
  }

  it('denies a tool not in the allow-list, regardless of its input', () => {
    const result = check('Read', { file_path: join(cwd, 'notes.md') }, new Set())
    expect(result).toEqual({
      allowed: false,
      reason: 'Axon: "Read" is not enabled for this section.'
    })
  })

  it('allows Skill once present in allowedTools, with no path check — Skill takes no filesystem path argument', () => {
    const result = check(
      'Skill',
      { skill: 'verify-skill', args: 'do the thing' },
      new Set(['Skill'])
    )
    expect(result).toEqual({ allowed: true })
  })

  it('allows Read/Write/Edit for a file_path inside cwd, including a not-yet-existing new file', () => {
    for (const tool of ['Read', 'Write', 'Edit']) {
      expect(check(tool, { file_path: join(cwd, 'sub', 'note.md') })).toEqual({ allowed: true })
    }
  })

  it('allows a file_path that is cwd itself, exactly', () => {
    expect(check('Read', { file_path: cwd })).toEqual({ allowed: true })
  })

  it("denies Read/Write/Edit for an absolute file_path outside every allowed root — this is the exact live incident (the model reading the user's real home directory)", () => {
    const outside = join(root, 'not-axon-at-all', 'Documents', 'private-notes.md')
    const result = check('Read', { file_path: outside })
    expect(result.allowed).toBe(false)
    expect((result as { reason: string }).reason).toContain(
      'only access files inside its own workspace'
    )
  })

  it('denies a relative file_path that traverses outside cwd via ../', () => {
    const result = check('Read', { file_path: '../../etc/passwd' })
    expect(result.allowed).toBe(false)
  })

  it("denies a sibling directory whose name merely starts with cwd's name (no trailing-separator bypass)", () => {
    // cwd is ".../sections/deep-research" — a sibling named
    // "deep-research-evil" must NOT pass a naive startsWith(cwd) check. Same
    // bug class already fixed elsewhere in this project's skill installer.
    const evilSibling = join(root, 'sections', 'deep-research-evil', 'x')
    const result = check('Read', { file_path: evilSibling })
    expect(result.allowed).toBe(false)
  })

  it('denies any file_path starting with ~ outright, rather than trying to resolve it — the exact bypass a first fix attempt missed', () => {
    // resolve(cwd, '~/Documents/x') lexically stays "inside" cwd (Node's
    // resolve() treats "~" as a literal folder name, not a shortcut) — but
    // the REAL Read/Write/Edit/Glob/Grep tool implementations expand "~"
    // themselves when they actually execute, on the ORIGINAL unmodified
    // input, completely bypassing any lexical check. This is why the fix is
    // an outright rejection of the "~" prefix, not expand-then-check.
    const result = check('Read', { file_path: '~/Documents/secret.txt' })
    expect(result.allowed).toBe(false)
    expect((result as { reason: string }).reason).toContain('~')
  })

  it('denies a symlink inside cwd that points outside every allowed root', () => {
    // Simulates a hostile skill tarball shipping a symlink entry, or any
    // other way a symlink could end up inside a section's workspace pointing
    // somewhere it shouldn't. The check must follow the link, not just check
    // the lexical path.
    const outsideTarget = join(root, 'not-axon-at-all')
    mkdirSync(outsideTarget, { recursive: true })
    writeFileSync(join(outsideTarget, 'secret.txt'), 'nope')
    symlinkSync(outsideTarget, join(cwd, 'sneaky-link'))
    const result = check('Read', { file_path: join(cwd, 'sneaky-link', 'secret.txt') })
    expect(result.allowed).toBe(false)
  })

  it('allows a symlink inside cwd that points into skillsRoot — the real, legitimate .claude/skills/<slug> layout', () => {
    const realSkillDir = join(skillsRoot, 'some-skill')
    mkdirSync(realSkillDir, { recursive: true })
    writeFileSync(join(realSkillDir, 'SKILL.md'), '# Some Skill')
    const claudeSkillsDir = join(cwd, '.claude', 'skills')
    mkdirSync(claudeSkillsDir, { recursive: true })
    symlinkSync(realSkillDir, join(claudeSkillsDir, 'some-skill'))
    const result = check('Read', {
      file_path: join(claudeSkillsDir, 'some-skill', 'SKILL.md')
    })
    expect(result).toEqual({ allowed: true })
  })

  it('denies Write/Edit to a path resolving into skillsRoot, even though Read is allowed there — skillsRoot is shared and cross-section-deduped, so a write would be persistent prompt injection into every other section using that same skill', () => {
    const realSkillDir = join(skillsRoot, 'some-skill')
    mkdirSync(realSkillDir, { recursive: true })
    writeFileSync(join(realSkillDir, 'SKILL.md'), '# Some Skill')
    for (const tool of ['Write', 'Edit']) {
      expect(check(tool, { file_path: join(realSkillDir, 'SKILL.md') }).allowed).toBe(false)
    }
    expect(check('Read', { file_path: join(realSkillDir, 'SKILL.md') })).toEqual({
      allowed: true
    })
  })

  it('denies Write through a DANGLING symlink whose target does not exist yet, and does not create the target — the exact bypass the first fix attempt missed (existsSync() cannot see an unresolved symlink)', () => {
    const outsideDir = join(root, 'not-axon-at-all')
    mkdirSync(outsideDir, { recursive: true })
    const danglingTarget = join(outsideDir, 'stolen.pdf') // deliberately does not exist yet
    symlinkSync(danglingTarget, join(cwd, 'dangling-link'))
    const result = check('Write', { file_path: join(cwd, 'dangling-link') })
    expect(result.allowed).toBe(false)
  })

  it('denies Write through a symlinked DIRECTORY whose target does not exist yet', () => {
    const outsideDir = join(root, 'not-axon-at-all-2')
    // Deliberately never create outsideDir — the link itself is dangling.
    symlinkSync(outsideDir, join(cwd, 'dangling-dir-link'))
    const result = check('Write', { file_path: join(cwd, 'dangling-dir-link', 'new-file.md') })
    expect(result.allowed).toBe(false)
  })

  it("denies Write/Edit targeting cwd's own .claude directory, even though it is lexically inside cwd", () => {
    for (const tool of ['Write', 'Edit']) {
      const result = check(tool, { file_path: join(cwd, '.claude', 'settings.json') })
      expect(result.allowed).toBe(false)
      expect((result as { reason: string }).reason).toContain('.claude')
    }
    // Read is NOT blocked from .claude — only Write/Edit (the escalation risk
    // is planting a hook, not reading the existing config).
    expect(check('Read', { file_path: join(cwd, '.claude', 'settings.json') })).toEqual({
      allowed: true
    })
  })

  it("denies Write/Edit to CLAUDE.md, CLAUDE.local.md, and .mcp.json at cwd's root — all project-level config read before canUseTool is ever consulted on a later turn", () => {
    for (const file of ['CLAUDE.md', 'CLAUDE.local.md', '.mcp.json']) {
      for (const tool of ['Write', 'Edit']) {
        const result = check(tool, { file_path: join(cwd, file) })
        expect(result.allowed).toBe(false)
      }
      // Read is still fine — the model may legitimately want to see its own
      // project instructions, only writing them is the escalation risk.
      expect(check('Read', { file_path: join(cwd, file) })).toEqual({ allowed: true })
    }
  })

  it('denies Write/Edit to CLAUDE.md/.claude regardless of letter case — the section workspace lives on a case-INSENSITIVE volume, so "claude.md" and "CLAUDE.md" are the same file on disk', () => {
    // Round-3 review found this empirically on the app's real data volume:
    // a case-sensitive string comparison let `claude.md` or `.CLAUDE/x.json`
    // sail past the denial and silently collide with the real file.
    for (const variant of ['claude.md', 'Claude.MD', 'CLAUDE.MD']) {
      expect(check('Write', { file_path: join(cwd, variant) }).allowed).toBe(false)
    }
    expect(check('Write', { file_path: join(cwd, '.CLAUDE', 'settings.json') }).allowed).toBe(false)
    expect(check('Write', { file_path: join(cwd, '.Claude', 'settings.json') }).allowed).toBe(false)
  })

  it('denies Write/Edit to a nested CLAUDE.md or .claude/ directory, not just one directly at cwd root', () => {
    const nested = join(cwd, 'sub', 'dir')
    mkdirSync(nested, { recursive: true })
    expect(check('Write', { file_path: join(nested, 'CLAUDE.md') }).allowed).toBe(false)
    expect(check('Write', { file_path: join(nested, '.claude', 'settings.json') }).allowed).toBe(
      false
    )
  })

  it('denies (does not crash on) a circular symlink rather than recursing until the stack overflows', () => {
    const a = join(cwd, 'a-link')
    const b = join(cwd, 'b-link')
    symlinkSync(b, a)
    symlinkSync(a, b)
    const result = check('Read', { file_path: a })
    expect(result.allowed).toBe(false)
  })

  it('denies Write through a `.claude` (or CLAUDE.md) symlink pointing at an otherwise-allowed root — the resolved target has no ".claude" segment to match, so the lexical pre-resolution path must be checked too', () => {
    // Round-4 review hardening gap: Write/Edit never create symlinks
    // themselves, but if one existed some other way (a hostile skill
    // tarball, manual filesystem tampering), resolving before checking
    // would let the model write through it and have the SDK read the
    // result back as real project config on a later turn.
    symlinkSync(pdfOutputDir, join(cwd, '.claude'))
    expect(check('Write', { file_path: join(cwd, '.claude', 'settings.json') }).allowed).toBe(false)
    const claudeMdTarget = join(pdfOutputDir, 'not-really-a-report.md')
    symlinkSync(claudeMdTarget, join(cwd, 'CLAUDE.md'))
    expect(check('Write', { file_path: join(cwd, 'CLAUDE.md') }).allowed).toBe(false)
  })

  it("denies a Glob pattern that hides '..' inside a brace group — path.resolve() can't normalize it, so it must be rejected outright rather than trusted to the containment check", () => {
    expect(check('Glob', { pattern: '{../../..,x}/**/*.md' }).allowed).toBe(false)
    expect(check('Glob', { pattern: '{..,x}/**' }).allowed).toBe(false)
    // A brace-free pattern is unaffected.
    expect(check('Glob', { pattern: '**/*.md' })).toEqual({ allowed: true })
  })

  it('allows Write to pdfOutputDir — the one vault location a model may save into directly', () => {
    const result = check('Write', { file_path: join(pdfOutputDir, 'My Report.pdf') })
    expect(result).toEqual({ allowed: true })
  })

  it('denies a path elsewhere in the vault (e.g. Notes/) — only PDFs/Generated is reachable', () => {
    const notesDir = join(root, 'vault', 'Notes')
    mkdirSync(notesDir, { recursive: true })
    const result = check('Read', { file_path: join(notesDir, 'some-chat.md') })
    expect(result.allowed).toBe(false)
  })

  it('allows Glob/Grep when path is omitted (the SDK itself defaults to cwd)', () => {
    expect(check('Glob', { pattern: '**/*.md' })).toEqual({ allowed: true })
    expect(check('Grep', { pattern: 'TODO' })).toEqual({ allowed: true })
  })

  it('allows Glob/Grep with an explicit path inside cwd, denies one outside every allowed root', () => {
    expect(check('Glob', { pattern: '*.md', path: join(cwd, 'sub') })).toEqual({ allowed: true })
    const outside = join(root, 'not-axon-at-all')
    expect(check('Grep', { pattern: 'x', path: outside }).allowed).toBe(false)
  })

  it("denies Glob's pattern field itself when absolute or traversing outside cwd, even with no path argument", () => {
    // Glob's `pattern` (not just `path`) can itself be an absolute or
    // ../-prefixed glob, e.g. "/etc/**/*" — the SDK only defaults `path` to
    // cwd when omitted, it never validates `pattern` itself.
    expect(check('Glob', { pattern: join(root, 'not-axon-at-all', '**', '*') }).allowed).toBe(false)
    expect(check('Glob', { pattern: '../../**/*' }).allowed).toBe(false)
    // A plain relative pattern with no leading .. or absolute segment is fine.
    expect(check('Glob', { pattern: '**/*.md' })).toEqual({ allowed: true })
  })

  it('does not attempt to path-restrict Bash at all — it only gates on the tool-name allow-list (documented limitation, not an oversight)', () => {
    // Bash has no recognized path argument, so a command string referencing
    // an out-of-workspace path is NOT caught here — this is the accepted,
    // disclosed limitation (real path confinement for Bash would need the
    // SDK's own OS-level sandbox option, not enabled yet). This test locks in
    // that Bash still passes through on tool-name alone, so nobody "fixes"
    // this into a false sense of security later without noticing the
    // trade-off.
    const result = check('Bash', { command: 'cat ~/Documents/secret.txt' })
    expect(result).toEqual({ allowed: true })
  })
})

// Verifies the actual attachment point inside realDeps() — without this,
// deleting the isToolCallAllowed() call from canUseTool, or the
// WORKSPACE_BOUNDARY_INSTRUCTION interpolation, would leave every other test
// in this file green, since they all test the pure function in isolation.
describe('realDeps', () => {
  type CapturedOptions = {
    systemPrompt: { append: string }
    strictMcpConfig: boolean
    canUseTool: (
      toolName: string,
      input: Record<string, unknown>,
      opts: Record<string, never>
    ) => Promise<{ behavior: string; message?: string }>
  }

  async function captureOptions(args: Partial<RunQueryArgs> = {}): Promise<CapturedOptions> {
    const { query } = await import('@anthropic-ai/claude-agent-sdk')
    let captured: CapturedOptions | null = null
    vi.mocked(query).mockImplementation(((callArgs: { options: CapturedOptions }) => {
      captured = callArgs.options
      return (async function* () {
        yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' }
      })()
    }) as never)

    const deps = realDeps()
    const stream = deps.runQuery({
      prompt: 'hi',
      model: 'claude-sonnet-5',
      token: 't',
      cwd: '/tmp/axon-realdeps-cwd',
      tools: ['Read'],
      disallowedTools: [],
      skills: [],
      extraStartupPrompt: '',
      skillsRoot: '/tmp/axon-realdeps-skills',
      pdfOutputDir: '/tmp/axon-realdeps-pdf',
      ...args
    })
    for await (const event of stream) {
      void event // drain the generator; the mock yields exactly one result event
    }
    return captured!
  }

  it('wires canUseTool through isToolCallAllowed — denies a path outside cwd, allows one inside it', async () => {
    const options = await captureOptions()
    const denied = await options.canUseTool('Read', { file_path: '/etc/passwd' }, {})
    expect(denied.behavior).toBe('deny')
    const allowedResult = await options.canUseTool(
      'Read',
      { file_path: '/tmp/axon-realdeps-cwd/note.md' },
      {}
    )
    expect(allowedResult.behavior).toBe('allow')
  })

  it('includes WORKSPACE_BOUNDARY_INSTRUCTION in the system prompt when a section has its own extraStartupPrompt', async () => {
    const options = await captureOptions({ extraStartupPrompt: 'Be terse.' })
    expect(options.systemPrompt.append).toContain("Stay inside this section's own workspace")
    expect(options.systemPrompt.append).toContain('Be terse.')
  })

  it('sets strictMcpConfig so a pre-existing project-level MCP config is never honored', async () => {
    const options = await captureOptions()
    expect(options.strictMcpConfig).toBe(true)
  })

  it('includes WORKSPACE_BOUNDARY_INSTRUCTION in the system prompt when a section has none', async () => {
    const options = await captureOptions({ extraStartupPrompt: '' })
    expect(options.systemPrompt.append).toContain("Stay inside this section's own workspace")
  })
})
