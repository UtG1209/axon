import { mkdir, rm, readdir, writeFile, symlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as tar from 'tar'

export interface SkillManagerDeps {
  fetchImpl: typeof fetch
}
export interface ParsedSkillSource {
  owner: string
  repo: string
}

export function parseGithubUrl(url: string): ParsedSkillSource | null {
  const m = url.match(/github\.com\/([^/]+)\/([^/#?]+)/i)
  if (!m) return null
  return { owner: m[1], repo: m[2].replace(/\.git$/, '') }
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
  // owner/repo rather than trusting the first hit, which is often a nav link
  // to something unrelated. Only proceed automatically when exactly one
  // distinct repo is present; otherwise this is genuinely ambiguous.
  const matches = html.match(/https:\/\/github\.com\/[^\s"'<>]+/gi)
  if (!matches) throw new Error(`No GitHub repo link found on ${url}`)
  const distinct = new Map<string, ParsedSkillSource>()
  for (const m of matches) {
    const parsed = parseGithubUrl(m)
    if (parsed) distinct.set(`${parsed.owner}/${parsed.repo}`, parsed)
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
  const tarballUrl = `https://api.github.com/repos/${source.owner}/${source.repo}/tarball`
  const res = await deps.fetchImpl(tarballUrl)
  if (!res.ok)
    throw new Error(
      `GitHub tarball fetch failed (HTTP ${res.status}) for ${source.owner}/${source.repo}`
    )
  const buf = Buffer.from(await res.arrayBuffer())
  await mkdir(destDir, { recursive: true })
  const tmpFile = join(destDir, '.download.tar.gz')
  await writeFile(tmpFile, buf)
  // GitHub tarballs wrap contents in one top-level "<owner>-<repo>-<sha>/" dir.
  await tar.x({ file: tmpFile, cwd: destDir, strip: 1 })
  await rm(tmpFile)
}

async function validateSkill(destDir: string): Promise<void> {
  const entries = await readdir(destDir)
  if (!entries.includes('SKILL.md')) throw new Error('No SKILL.md found at the repository root')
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
    await validateSkill(destDir)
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
