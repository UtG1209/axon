import { mkdir, rm, readdir, writeFile, symlink, rename, lstat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import * as tar from 'tar'

export interface SkillManagerDeps {
  fetchImpl: typeof fetch
}
export interface ParsedSkillSource {
  owner: string
  repo: string
  /** branch/tag from a /tree/<ref>/<path> URL — absent for a plain repo URL (uses GitHub's default branch) */
  ref?: string
  /** subdirectory within the repo to install as the skill root — absent for a plain repo URL */
  path?: string
}

export function parseGithubUrl(url: string): ParsedSkillSource | null {
  // The optional /tree/<ref>/<path> suffix is captured as part of THIS SAME
  // match (not a second, independent regex re-scanning the whole URL) so it
  // can only ever refer to the tree segment immediately following the
  // owner/repo this call already resolved — a URL like
  // "https://github.com/tree/main/a/b" (no real owner/repo) can no longer
  // accidentally pick up an unrelated /tree/ elsewhere in the string.
  const m = url.match(/github\.com\/([^/]+)\/([^/#?]+)(?:\/tree\/([^/]+)\/([^#?]+))?/i)
  if (!m) return null
  const owner = m[1]
  const repo = m[2].replace(/\.git$/, '')
  if (m[3] && m[4]) {
    const path = m[4].replace(/\/+$/, '')
    if (path) return { owner, repo, ref: m[3], path }
  }
  return { owner, repo }
}

export async function resolveSkillSource(
  url: string,
  deps: SkillManagerDeps
): Promise<ParsedSkillSource> {
  const direct = parseGithubUrl(url)
  if (direct) return direct
  if (!/claudemarketplaces\.com/i.test(url)) throw new Error(`Unrecognized skill URL: ${url}`)
  const res = await deps.fetchImpl(url)
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`)
  const html = await res.text()
  // A marketplace page typically links the same repo multiple times (nav,
  // footer, install instructions) — collect ALL matches and dedup by
  // owner/repo/ref/path rather than trusting the first hit, which is often a
  // nav link to something unrelated. The key includes ref/path (not just
  // owner/repo) so that a page linking two DIFFERENT subdirectories of the
  // same repo is correctly treated as ambiguous rather than silently
  // collapsing to whichever link happened to appear last in the HTML — only
  // a true duplicate (same owner/repo/ref/path linked more than once) dedups
  // away. Only proceed automatically when exactly one distinct source is
  // present; otherwise this is genuinely ambiguous.
  const matches = html.match(/https:\/\/github\.com\/[^\s"'<>]+/gi)
  if (!matches) throw new Error(`No GitHub repo link found on ${url}`)
  const distinct = new Map<string, ParsedSkillSource>()
  for (const m of matches) {
    const parsed = parseGithubUrl(m)
    if (parsed) {
      const key = `${parsed.owner}/${parsed.repo}/${parsed.ref ?? ''}/${parsed.path ?? ''}`
      distinct.set(key, parsed)
    }
  }
  if (distinct.size === 0) throw new Error(`No GitHub repo link found on ${url}`)
  if (distinct.size > 1) {
    throw new Error(
      `Multiple GitHub repos found on ${url} — install directly via its github.com URL instead of the marketplace link.`
    )
  }
  return distinct.values().next().value as ParsedSkillSource
}

async function downloadAndExtract(
  source: ParsedSkillSource,
  destDir: string,
  deps: SkillManagerDeps
): Promise<void> {
  const refSegment = source.ref ? `/${encodeURIComponent(source.ref)}` : ''
  const tarballUrl = `https://api.github.com/repos/${source.owner}/${source.repo}/tarball${refSegment}`
  const res = await deps.fetchImpl(tarballUrl)
  if (!res.ok)
    throw new Error(
      `GitHub tarball fetch failed (HTTP ${res.status}) for ${source.owner}/${source.repo}`
    )
  const buf = Buffer.from(await res.arrayBuffer())

  if (!source.path) {
    // GitHub tarballs wrap contents in one top-level "<owner>-<repo>-<sha>/" dir.
    await mkdir(destDir, { recursive: true })
    const tmpFile = join(destDir, '.download.tar.gz')
    await writeFile(tmpFile, buf)
    await tar.x({ file: tmpFile, cwd: destDir, strip: 1 })
    await rm(tmpFile)
    return
  }

  // A subpath was specified (e.g. a repo that bundles several skills under
  // skills/<name>/) — tar has no notion of "extract only this one nested
  // directory and flatten it," so the whole tarball is extracted into a
  // sibling staging directory first, then that one subdirectory's contents
  // are promoted up to destDir. The staging dir is always cleaned up — on
  // success, on the not-found path, and on any other unexpected throw during
  // extraction (corrupt tarball, disk-full, a failed rename) — via the
  // finally block below, rather than a separate rm before each exit point.
  const stagingDir = `${destDir}.staging`
  await rm(stagingDir, { recursive: true, force: true })
  await mkdir(stagingDir, { recursive: true })
  try {
    const tmpFile = join(stagingDir, '.download.tar.gz')
    await writeFile(tmpFile, buf)
    await tar.x({ file: tmpFile, cwd: stagingDir, strip: 1 })
    await rm(tmpFile)
    // source.path comes straight from an unvalidated URL (either user-pasted
    // or scraped from a marketplace page) — resolve it against stagingDir and
    // verify containment before ever touching it, so a "../../.." (or an
    // absolute-looking) path can't walk the promote step outside the staging
    // directory. lstat (not existsSync, which follows symlinks) is used for
    // the existence check too — a hostile tarball could ship the requested
    // subpath itself as a symlink pointing outside the staging dir, and
    // isDirectory() on an lstat result is false for a symlink regardless of
    // what it points to, so that case is rejected the same as "not found."
    const sourceSubdir = resolve(stagingDir, source.path)
    const stagingRoot = resolve(stagingDir) + sep
    if (!sourceSubdir.startsWith(stagingRoot)) {
      throw new Error(`Invalid skill subpath: ${source.path}`)
    }
    const stat = await lstat(sourceSubdir).catch(() => null)
    if (!stat?.isDirectory()) {
      throw new Error(`Path "${source.path}" not found in ${source.owner}/${source.repo}`)
    }
    await rm(destDir, { recursive: true, force: true })
    await rename(sourceSubdir, destDir)
  } finally {
    await rm(stagingDir, { recursive: true, force: true }).catch(() => {})
  }
}

async function validateSkill(destDir: string, requestedPath?: string): Promise<void> {
  const entries = await readdir(destDir)
  if (!entries.includes('SKILL.md')) {
    throw new Error(
      requestedPath
        ? `No SKILL.md found in "${requestedPath}"`
        : 'No SKILL.md found at the repository root'
    )
  }
}

export type InstallSkillResult = { ok: true; localPath: string } | { ok: false; reason: string }

export async function installSkill(
  input: { name: string; sourceUrl: string; skillsRoot: string; slug: string },
  deps: SkillManagerDeps
): Promise<InstallSkillResult> {
  const destDir = join(input.skillsRoot, input.slug)
  try {
    const source = await resolveSkillSource(input.sourceUrl, deps)
    await downloadAndExtract(source, destDir, deps)
    await validateSkill(destDir, source.path)
    return { ok: true, localPath: destDir }
  } catch (e: unknown) {
    await rm(destDir, { recursive: true, force: true }).catch(() => {})
    const reason = e instanceof Error ? e.message : String(e)
    return { ok: false, reason }
  }
}

export function sectionWorkspaceDir(sectionsRoot: string, sectionSlug: string): string {
  return join(sectionsRoot, sectionSlug)
}

export async function ensureSectionWorkspace(sectionDir: string): Promise<void> {
  await mkdir(join(sectionDir, '.claude', 'skills'), { recursive: true })
}

export async function linkSkillIntoSection(
  sectionDir: string,
  skillSlug: string,
  skillLocalPath: string
): Promise<void> {
  // A falsy or missing target silently produces a dangling symlink on macOS
  // instead of throwing — fail loudly here so this class of bug can never
  // recur unnoticed (see: skill:install never persisting local_path).
  if (!skillLocalPath || !existsSync(skillLocalPath)) {
    throw new Error(
      `Cannot link skill "${skillSlug}": local path is missing or does not exist (${skillLocalPath || '<empty>'})`
    )
  }
  const linkPath = join(sectionDir, '.claude', 'skills', skillSlug)
  await rm(linkPath, { force: true })
  await symlink(skillLocalPath, linkPath, 'dir')
}

export async function unlinkSkillFromSection(sectionDir: string, skillSlug: string): Promise<void> {
  await rm(join(sectionDir, '.claude', 'skills', skillSlug), { force: true })
}
