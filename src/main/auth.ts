import { readFileSync, writeFileSync, existsSync, unlinkSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export interface SafeStorageLike { encryptString(s: string): Buffer; decryptString(b: Buffer): string; isEncryptionAvailable(): boolean }
export interface Auth { saveToken(t: string): void; getToken(): string | null; hasToken(): boolean; clearToken(): void }

export function createAuth(filePath: string, ss: SafeStorageLike): Auth {
  return {
    saveToken(token) {
      if (!ss.isEncryptionAvailable()) throw new Error('encryption-unavailable')
      mkdirSync(dirname(filePath), { recursive: true })
      writeFileSync(filePath, ss.encryptString(token), { mode: 0o600 })
    },
    getToken() {
      if (!existsSync(filePath)) return null
      try { return ss.decryptString(readFileSync(filePath)) } catch { return null }
    },
    hasToken() { return this.getToken() !== null },
    clearToken() { if (existsSync(filePath)) unlinkSync(filePath) }
  }
}
