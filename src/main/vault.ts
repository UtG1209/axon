import { mkdir, readdir, rm, unlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { slugify } from './store'

export { slugify }

/**
 * Idempotent — safe to call on every app startup. An empty `.obsidian`
 * directory is all Obsidian needs to recognize and open the folder as a
 * vault; it populates its own config on first real open.
 */
export async function ensureVault(vaultPath: string): Promise<void> {
  await mkdir(join(vaultPath, '.obsidian'), { recursive: true })
  await mkdir(join(vaultPath, 'Notes'), { recursive: true })
  await mkdir(join(vaultPath, 'Visuals'), { recursive: true })
  await mkdir(join(vaultPath, 'PDFs', 'Generated'), { recursive: true })
}

/**
 * Returns the stable relative note path for a chat. If `existingPath` is
 * already set (a re-sync), it's returned untouched — re-syncing always
 * overwrites the same file, never creates a second one for the same chat.
 * Otherwise computes a fresh `Notes/<sectionSlug>/<slug>.md`, appending a
 * numeric suffix on a filesystem collision (mirrors store.ts's `uniqueSlug`
 * DB-collision pattern, adapted to check file existence instead of a query).
 */
export async function reserveNotePath(
  vaultPath: string,
  sectionSlug: string,
  chatTitle: string,
  existingPath: string | null
): Promise<string> {
  if (existingPath) return existingPath
  const dir = join(vaultPath, 'Notes', sectionSlug)
  await mkdir(dir, { recursive: true })
  const base = slugify(chatTitle)
  let slug = base
  let n = 2
  while (existsSync(join(dir, `${slug}.md`))) slug = `${base}-${n++}`
  return join('Notes', sectionSlug, `${slug}.md`)
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Deletes a chat's note and every Visuals/ file it owns. The chat-slug
 * prefix used for Visuals filenames is always the note's own basename (see
 * vaultSync.ts's file-naming, `<chat-slug>-<kind>-<n>.<ext>`), so it's
 * recovered directly from `notePath` — no separate tracking needed. Missing
 * files are not an error: delete is idempotent, matching this project's
 * established "vault moved/deleted" tolerance (parent spec §9).
 */
export async function deleteChatVaultFiles(vaultPath: string, notePath: string): Promise<void> {
  const chatSlug = basename(notePath, '.md')
  await unlink(join(vaultPath, notePath)).catch(() => {})
  const visualsDir = join(vaultPath, 'Visuals')
  const entries = await readdir(visualsDir).catch(() => [] as string[])
  const pattern = new RegExp(`^${escapeRegExp(chatSlug)}-(html|svg)-\\d+\\.(html|svg)$`)
  await Promise.all(
    entries.filter((f) => pattern.test(f)).map((f) => rm(join(visualsDir, f), { force: true }))
  )
}
