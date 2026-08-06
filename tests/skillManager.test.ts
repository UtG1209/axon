import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as tar from 'tar'
import {
  parseGithubUrl,
  resolveSkillSource,
  installSkill,
  linkSkillIntoSection,
  type SkillManagerDeps
} from '../src/main/skillManager'

let workDir: string
beforeEach(() => {
  workDir = mkdtempSync(join(tmpdir(), 'axon-skill-'))
})
afterEach(() => rmSync(workDir, { recursive: true, force: true }))

function deps(fetchImpl: SkillManagerDeps['fetchImpl']): SkillManagerDeps {
  return { fetchImpl }
}

// GitHub's tarball API wraps repo contents in a single "<owner>-<repo>-<sha>/"
// directory, which installSkill must strip. Build a real one locally so
// extraction is exercised for real — only the network fetch is mocked.
async function fakeTarball(files: Record<string, string>): Promise<Buffer> {
  const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
  const wrapper = 'owner-repo-abc123'
  const root = join(src, wrapper)
  mkdirSync(root, { recursive: true })
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, name), content)
  const tarFile = join(src, 'out.tar.gz')
  await tar.c({ gzip: true, file: tarFile, cwd: src }, [wrapper])
  const buf = readFileSync(tarFile)
  rmSync(src, { recursive: true, force: true })
  return buf
}

function fetchReturningTarball(buf: Buffer): SkillManagerDeps['fetchImpl'] {
  return (async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    text: async () => ''
  })) as unknown as SkillManagerDeps['fetchImpl']
}

describe('parseGithubUrl', () => {
  it('parses owner/repo and strips a trailing .git', () => {
    expect(parseGithubUrl('https://github.com/anthropics/skills.git')).toEqual({
      owner: 'anthropics',
      repo: 'skills'
    })
  })
  it('returns null for non-GitHub URLs', () => {
    expect(parseGithubUrl('https://example.com/anthropics/skills')).toBeNull()
  })
  it('parses owner/repo/ref/path from a GitHub /tree/<ref>/<path> URL', () => {
    expect(
      parseGithubUrl('https://github.com/JuliusBrussee/caveman/tree/main/skills/caveman')
    ).toEqual({
      owner: 'JuliusBrussee',
      repo: 'caveman',
      ref: 'main',
      path: 'skills/caveman'
    })
  })
})

describe('resolveSkillSource', () => {
  it('resolves a direct GitHub URL without making any fetch', async () => {
    const source = await resolveSkillSource(
      'https://github.com/foo/bar',
      deps(async () => {
        throw new Error('should not fetch')
      })
    )
    expect(source).toEqual({ owner: 'foo', repo: 'bar' })
  })

  it('resolves a claudemarketplaces.com URL by extracting the GitHub link from the page', async () => {
    const fetchImpl = (async () => ({
      ok: true,
      status: 200,
      text: async () => `<a href="https://github.com/anthropics/notebooklm-skill">repo</a>`,
      arrayBuffer: async () => new ArrayBuffer(0)
    })) as unknown as SkillManagerDeps['fetchImpl']
    const source = await resolveSkillSource(
      'https://claudemarketplaces.com/skills/anthropics/notebooklm-skill',
      deps(fetchImpl)
    )
    expect(source).toEqual({ owner: 'anthropics', repo: 'notebooklm-skill' })
  })

  it('throws for an unrecognized URL', async () => {
    await expect(
      resolveSkillSource(
        'https://example.com/x',
        deps(async () => {
          throw new Error('no')
        })
      )
    ).rejects.toThrow('Unrecognized')
  })

  it('resolves when the same repo link appears multiple times on the page (nav + footer + install instructions)', async () => {
    const fetchImpl = (async () => ({
      ok: true,
      status: 200,
      text: async () => `
        <nav><a href="https://github.com/anthropics/notebooklm-skill">repo</a></nav>
        <p>Install: <a href="https://github.com/anthropics/notebooklm-skill">clone it</a></p>
        <footer><a href="https://github.com/anthropics/notebooklm-skill.git">source</a></footer>
      `,
      arrayBuffer: async () => new ArrayBuffer(0)
    })) as unknown as SkillManagerDeps['fetchImpl']
    const source = await resolveSkillSource(
      'https://claudemarketplaces.com/skills/anthropics/notebooklm-skill',
      deps(fetchImpl)
    )
    expect(source).toEqual({ owner: 'anthropics', repo: 'notebooklm-skill' })
  })

  it('throws a clear error when multiple distinct repos are found on the page, instead of guessing', async () => {
    const fetchImpl = (async () => ({
      ok: true,
      status: 200,
      text: async () => `
        <nav><a href="https://github.com/anthropics/claude-code">docs</a></nav>
        <p>Install: <a href="https://github.com/anthropics/notebooklm-skill">clone it</a></p>
      `,
      arrayBuffer: async () => new ArrayBuffer(0)
    })) as unknown as SkillManagerDeps['fetchImpl']
    await expect(
      resolveSkillSource(
        'https://claudemarketplaces.com/skills/anthropics/notebooklm-skill',
        deps(fetchImpl)
      )
    ).rejects.toThrow('Multiple GitHub repos found')
  })

  it('throws "No GitHub repo link found" when the page has no github.com links at all', async () => {
    const fetchImpl = (async () => ({
      ok: true,
      status: 200,
      text: async () => `<p>Nothing to see here.</p>`,
      arrayBuffer: async () => new ArrayBuffer(0)
    })) as unknown as SkillManagerDeps['fetchImpl']
    await expect(
      resolveSkillSource('https://claudemarketplaces.com/skills/anthropics/nope', deps(fetchImpl))
    ).rejects.toThrow('No GitHub repo link found')
  })
})

describe('installSkill', () => {
  it('downloads, extracts (stripping the wrapper dir), and validates a real skill', async () => {
    const tarball = await fakeTarball({
      'SKILL.md': '# Test Skill',
      'lib.js': 'module.exports = {}'
    })
    const result = await installSkill(
      {
        name: 'Test Skill',
        sourceUrl: 'https://github.com/foo/bar',
        skillsRoot: workDir,
        slug: 'bar'
      },
      deps(fetchReturningTarball(tarball))
    )
    expect(result).toEqual({ ok: true, localPath: join(workDir, 'bar') })
    expect(existsSync(join(workDir, 'bar', 'SKILL.md'))).toBe(true)
  })

  it('fails cleanly with a reason when SKILL.md is missing, and removes the partial dir', async () => {
    const tarball = await fakeTarball({ 'readme.txt': 'no skill here' })
    const result = await installSkill(
      {
        name: 'Bad Skill',
        sourceUrl: 'https://github.com/foo/baz',
        skillsRoot: workDir,
        slug: 'baz'
      },
      deps(fetchReturningTarball(tarball))
    )
    expect(result).toEqual({ ok: false, reason: expect.stringContaining('SKILL.md') })
    expect(existsSync(join(workDir, 'baz'))).toBe(false)
  })

  it('fails cleanly with a reason on an HTTP error', async () => {
    const fetchImpl = (async () => ({
      ok: false,
      status: 404,
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => ''
    })) as unknown as SkillManagerDeps['fetchImpl']
    const result = await installSkill(
      {
        name: 'Missing',
        sourceUrl: 'https://github.com/foo/missing',
        skillsRoot: workDir,
        slug: 'missing'
      },
      deps(fetchImpl)
    )
    expect(result.ok).toBe(false)
  })
})

describe('installSkill — GitHub subpath (tree) URLs', () => {
  it('installs a skill nested under a subdirectory of a multi-skill repo, without leaking sibling directories', async () => {
    // Simulates the caveman-shaped repo: several sibling skill dirs, only
    // one of which is the one actually requested.
    const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
    const wrapper = 'owner-repo-abc123'
    mkdirSync(join(src, wrapper, 'skills', 'caveman'), { recursive: true })
    writeFileSync(join(src, wrapper, 'skills', 'caveman', 'SKILL.md'), '# Caveman')
    mkdirSync(join(src, wrapper, 'skills', 'other-skill'), { recursive: true })
    writeFileSync(join(src, wrapper, 'skills', 'other-skill', 'SKILL.md'), '# Other')
    const tarFile = join(src, 'out.tar.gz')
    await tar.c({ gzip: true, file: tarFile, cwd: src }, [wrapper])
    const buf = readFileSync(tarFile)
    rmSync(src, { recursive: true, force: true })

    const result = await installSkill(
      {
        name: 'caveman',
        sourceUrl: 'https://github.com/JuliusBrussee/caveman/tree/main/skills/caveman',
        skillsRoot: workDir,
        slug: 'caveman'
      },
      deps(fetchReturningTarball(buf))
    )
    expect(result).toEqual({ ok: true, localPath: join(workDir, 'caveman') })
    expect(existsSync(join(workDir, 'caveman', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(workDir, 'caveman', 'other-skill'))).toBe(false)
    expect(existsSync(join(workDir, 'caveman', 'skills'))).toBe(false)
    expect(existsSync(join(workDir, 'caveman.staging'))).toBe(false)
  })

  it('fails cleanly with a reason when the requested subpath does not exist in the repo, and leaves no staging directory behind', async () => {
    const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
    const wrapper = 'owner-repo-abc123'
    mkdirSync(join(src, wrapper), { recursive: true })
    writeFileSync(join(src, wrapper, 'readme.txt'), 'nothing here')
    const tarFile = join(src, 'out.tar.gz')
    await tar.c({ gzip: true, file: tarFile, cwd: src }, [wrapper])
    const buf = readFileSync(tarFile)
    rmSync(src, { recursive: true, force: true })

    const result = await installSkill(
      {
        name: 'nope',
        sourceUrl: 'https://github.com/foo/bar/tree/main/skills/does-not-exist',
        skillsRoot: workDir,
        slug: 'nope'
      },
      deps(fetchReturningTarball(buf))
    )
    expect(result).toEqual({ ok: false, reason: expect.stringContaining('not found') })
    expect(existsSync(join(workDir, 'nope'))).toBe(false)
    expect(existsSync(join(workDir, 'nope.staging'))).toBe(false)
  })

  it('requests the specified ref (branch) in the tarball URL instead of the default branch', async () => {
    const src = mkdtempSync(join(tmpdir(), 'axon-src-'))
    const wrapper = 'owner-repo-abc123'
    mkdirSync(join(src, wrapper, 'skills', 'x'), { recursive: true })
    writeFileSync(join(src, wrapper, 'skills', 'x', 'SKILL.md'), '# X')
    const tarFile = join(src, 'out.tar.gz')
    await tar.c({ gzip: true, file: tarFile, cwd: src }, [wrapper])
    const buf = readFileSync(tarFile)
    rmSync(src, { recursive: true, force: true })

    let seenUrl = ''
    const fetchImpl = (async (url: string) => {
      seenUrl = url
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        text: async () => ''
      }
    }) as unknown as SkillManagerDeps['fetchImpl']

    await installSkill(
      {
        name: 'x',
        sourceUrl: 'https://github.com/foo/bar/tree/some-branch/skills/x',
        skillsRoot: workDir,
        slug: 'x'
      },
      deps(fetchImpl)
    )
    expect(seenUrl).toBe('https://api.github.com/repos/foo/bar/tarball/some-branch')
  })

  it('cleans up the staging directory even when extraction throws unexpectedly partway through (e.g. a corrupt tarball)', async () => {
    const fetchImpl = (async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new TextEncoder().encode('not a valid gzip tarball').buffer,
      text: async () => ''
    })) as unknown as SkillManagerDeps['fetchImpl']

    const result = await installSkill(
      {
        name: 'broken',
        sourceUrl: 'https://github.com/foo/bar/tree/main/skills/broken',
        skillsRoot: workDir,
        slug: 'broken'
      },
      deps(fetchImpl)
    )
    expect(result.ok).toBe(false)
    expect(existsSync(join(workDir, 'broken.staging'))).toBe(false)
    expect(existsSync(join(workDir, 'broken'))).toBe(false)
  })

  it('rejects a subpath containing path-traversal segments instead of promoting a directory outside the staging dir', async () => {
    const tarball = await fakeTarball({ 'SKILL.md': '# Test Skill' })
    const result = await installSkill(
      {
        name: 'traversal',
        sourceUrl: 'https://github.com/foo/bar/tree/main/../../../../etc',
        skillsRoot: workDir,
        slug: 'traversal'
      },
      deps(fetchReturningTarball(tarball))
    )
    expect(result).toEqual({ ok: false, reason: expect.stringContaining('Invalid skill subpath') })
    expect(existsSync(join(workDir, 'traversal'))).toBe(false)
    expect(existsSync(join(workDir, 'traversal.staging'))).toBe(false)
  })
})

describe('linkSkillIntoSection', () => {
  it('throws instead of silently creating a dangling symlink when the target path is empty', async () => {
    const sectionDir = join(workDir, 'section-a')
    mkdirSync(join(sectionDir, '.claude', 'skills'), { recursive: true })
    await expect(linkSkillIntoSection(sectionDir, 'some-skill', '')).rejects.toThrow(
      /local path is missing or does not exist/
    )
  })

  it('throws when the target path does not exist on disk', async () => {
    const sectionDir = join(workDir, 'section-b')
    mkdirSync(join(sectionDir, '.claude', 'skills'), { recursive: true })
    await expect(
      linkSkillIntoSection(sectionDir, 'some-skill', join(workDir, 'nowhere'))
    ).rejects.toThrow(/local path is missing or does not exist/)
  })

  it('succeeds and creates a real symlink when the target path exists', async () => {
    const sectionDir = join(workDir, 'section-c')
    mkdirSync(join(sectionDir, '.claude', 'skills'), { recursive: true })
    const target = join(workDir, 'real-skill')
    mkdirSync(target, { recursive: true })
    await linkSkillIntoSection(sectionDir, 'some-skill', target)
    expect(existsSync(join(sectionDir, '.claude', 'skills', 'some-skill'))).toBe(true)
  })
})
