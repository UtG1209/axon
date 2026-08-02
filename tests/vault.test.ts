import { describe, it, expect } from 'vitest'
import { mkdtempSync, existsSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureVault, reserveNotePath, deleteChatVaultFiles } from '../src/main/vault'

function freshVaultPath(): string {
  return join(mkdtempSync(join(tmpdir(), 'axon-vault-')), 'AssistantVault')
}

describe('ensureVault', () => {
  it('creates the full directory structure', async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    expect(existsSync(join(vaultPath, '.obsidian'))).toBe(true)
    expect(existsSync(join(vaultPath, 'Notes'))).toBe(true)
    expect(existsSync(join(vaultPath, 'Visuals'))).toBe(true)
    expect(existsSync(join(vaultPath, 'PDFs', 'Generated'))).toBe(true)
  })

  it('is idempotent — calling it again on an existing vault does not throw', async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    await expect(ensureVault(vaultPath)).resolves.toBeUndefined()
  })
})

describe('reserveNotePath', () => {
  it('returns the existing path unchanged when one is already set, without touching disk', async () => {
    const vaultPath = freshVaultPath()
    const path = await reserveNotePath(vaultPath, 'deep-research', 'Some Chat', 'Notes/old/path.md')
    expect(path).toBe('Notes/old/path.md')
    expect(existsSync(join(vaultPath, 'Notes'))).toBe(false)
  })

  it('computes a new slugified path and creates the section directory', async () => {
    const vaultPath = freshVaultPath()
    const path = await reserveNotePath(vaultPath, 'deep-research', 'My First Chat!', null)
    expect(path).toBe('Notes/deep-research/my-first-chat.md')
    expect(existsSync(join(vaultPath, 'Notes', 'deep-research'))).toBe(true)
  })

  it('dedupes a filesystem collision with a numeric suffix', async () => {
    const vaultPath = freshVaultPath()
    mkdirSync(join(vaultPath, 'Notes', 'deep-research'), { recursive: true })
    writeFileSync(join(vaultPath, 'Notes', 'deep-research', 'my-chat.md'), 'existing')
    const path = await reserveNotePath(vaultPath, 'deep-research', 'My Chat', null)
    expect(path).toBe('Notes/deep-research/my-chat-2.md')
  })
})

describe('deleteChatVaultFiles', () => {
  it('deletes the note and any matching Visuals files', async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    mkdirSync(join(vaultPath, 'Notes', 'deep-research'), { recursive: true })
    writeFileSync(join(vaultPath, 'Notes', 'deep-research', 'my-chat.md'), 'note')
    writeFileSync(join(vaultPath, 'Visuals', 'my-chat-html-1.html'), 'artifact')
    writeFileSync(join(vaultPath, 'Visuals', 'my-chat-svg-2.svg'), 'artifact')
    writeFileSync(join(vaultPath, 'Visuals', 'unrelated-chat-html-1.html'), 'keep me')

    await deleteChatVaultFiles(vaultPath, 'Notes/deep-research/my-chat.md')

    expect(existsSync(join(vaultPath, 'Notes', 'deep-research', 'my-chat.md'))).toBe(false)
    const visuals = readdirSync(join(vaultPath, 'Visuals'))
    expect(visuals).toEqual(['unrelated-chat-html-1.html'])
  })

  it('does not throw when the note or its Visuals files are already missing', async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    await expect(
      deleteChatVaultFiles(vaultPath, 'Notes/deep-research/never-existed.md')
    ).resolves.toBeUndefined()
  })

  it("does not delete a different chat's Visuals files when their slugs share a prefix (collision-suffix case)", async () => {
    const vaultPath = freshVaultPath()
    await ensureVault(vaultPath)
    mkdirSync(join(vaultPath, 'Notes', 'deep-research'), { recursive: true })
    writeFileSync(join(vaultPath, 'Notes', 'deep-research', 'my-chat.md'), 'note')
    writeFileSync(join(vaultPath, 'Visuals', 'my-chat-html-1.html'), 'mine')
    writeFileSync(
      join(vaultPath, 'Visuals', 'my-chat-2-html-1.html'),
      'a different chat, do not delete'
    )

    await deleteChatVaultFiles(vaultPath, 'Notes/deep-research/my-chat.md')

    const visuals = readdirSync(join(vaultPath, 'Visuals'))
    expect(visuals).toEqual(['my-chat-2-html-1.html'])
  })
})
