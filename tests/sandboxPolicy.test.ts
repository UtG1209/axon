import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { computeSandboxSettings } from '../src/main/sandboxPolicy'

describe('computeSandboxSettings', () => {
  it('enables the sandbox and fails loudly if unavailable, never silently unsandboxed', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-'))
    const result = computeSandboxSettings(cwd, cwd, cwd)
    expect(result.enabled).toBe(true)
    expect(result.failIfUnavailable).toBe(true)
  })

  it('allows writing to cwd and pdfOutputDir only', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
    const skillsRoot = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-skills-'))
    const pdfOutputDir = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-pdf-'))
    const result = computeSandboxSettings(cwd, skillsRoot, pdfOutputDir)
    expect(result.filesystem?.allowWrite).toEqual([cwd, pdfOutputDir])
  })

  it('denies reads to the home directory broadly, re-allowing cwd/skillsRoot/pdfOutputDir', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
    const skillsRoot = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-skills-'))
    const pdfOutputDir = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-pdf-'))
    const result = computeSandboxSettings(cwd, skillsRoot, pdfOutputDir)
    expect(result.filesystem?.denyRead).toEqual([homedir()])
    expect(result.filesystem?.allowRead).toEqual([cwd, skillsRoot, pdfOutputDir])
  })

  // `allowWrite: [cwd, ...]` alone handed sandboxed Bash write access to
  // cwd's own Claude Code config — the exact escalation `isProtectedConfigPath`
  // (agent.ts) denies Write/Edit, and it matters more here because
  // `settingSources: ['project']` makes the SDK load that content before
  // `canUseTool` runs on any later turn.
  describe('denyWrite: project-config escalation paths', () => {
    it('denies every protected config name, as a directory node AND its contents', () => {
      const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
      const result = computeSandboxSettings(cwd, cwd, cwd)
      expect(result.filesystem?.denyWrite).toEqual([
        `${cwd}/**/.claude`,
        `${cwd}/**/.claude/**/*`,
        `${cwd}/**/CLAUDE.md`,
        `${cwd}/**/CLAUDE.local.md`,
        `${cwd}/**/.mcp.json`
      ])
    })

    it('anchors every pattern at cwd, never at skillsRoot or pdfOutputDir', () => {
      const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
      const skillsRoot = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-skills-'))
      const pdfOutputDir = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-pdf-'))
      const result = computeSandboxSettings(cwd, skillsRoot, pdfOutputDir)
      for (const pattern of result.filesystem?.denyWrite ?? []) {
        expect(pattern.startsWith(`${cwd}/`)).toBe(true)
      }
    })

    it('matches at any depth under cwd, not just its root', () => {
      const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
      const patterns = computeSandboxSettings(cwd, cwd, cwd).filesystem?.denyWrite ?? []
      // A `**/` segment right after cwd is what expresses "any depth" —
      // without it these would only cover cwd's own root level.
      for (const pattern of patterns) {
        expect(pattern.startsWith(`${cwd}/**/`)).toBe(true)
      }
    })

    it('never emits a doubled slash when cwd carries a trailing separator', () => {
      const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
      const patterns = computeSandboxSettings(`${cwd}/`, cwd, cwd).filesystem?.denyWrite ?? []
      expect(patterns.length).toBeGreaterThan(0)
      for (const pattern of patterns) {
        expect(pattern).not.toContain('//')
        expect(pattern.startsWith(`${cwd}/**/`)).toBe(true)
      }
    })

    it('keeps the deny list in lockstep with agent.ts isProtectedConfigPath', () => {
      const cwd = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-cwd-'))
      const patterns = computeSandboxSettings(cwd, cwd, cwd).filesystem?.denyWrite ?? []
      // The four names isProtectedConfigPath denies Write/Edit against.
      for (const name of ['.claude', 'CLAUDE.md', 'CLAUDE.local.md', '.mcp.json']) {
        expect(patterns).toContain(`${cwd}/**/${name}`)
      }
    })
  })

  it('produces distinct settings objects for distinct path triples (no shared mutable state)', () => {
    const cwdA = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-a-'))
    const cwdB = mkdtempSync(join(tmpdir(), 'axon-sandbox-test-b-'))
    const resultA = computeSandboxSettings(cwdA, cwdA, cwdA)
    const resultB = computeSandboxSettings(cwdB, cwdB, cwdB)
    expect(resultA.filesystem?.allowWrite).not.toEqual(resultB.filesystem?.allowWrite)
  })
})
