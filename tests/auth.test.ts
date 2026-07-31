import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAuth, type SafeStorageLike } from '../src/main/auth'

// fake safeStorage: reversible base64 "encryption"
const fakeSS: SafeStorageLike = {
  encryptString: (s) => Buffer.from(Buffer.from(s).toString('base64')),
  decryptString: (b) => Buffer.from(b.toString(), 'base64').toString(),
  isEncryptionAvailable: () => true
}

let file: string
beforeEach(() => { file = join(mkdtempSync(join(tmpdir(), 'axon-')), 'token.bin') })

describe('auth', () => {
  it('starts with no token', () => {
    const auth = createAuth(file, fakeSS)
    expect(auth.hasToken()).toBe(false)
    expect(auth.getToken()).toBeNull()
  })

  it('round-trips a token, encrypted at rest', () => {
    const auth = createAuth(file, fakeSS)
    auth.saveToken('sk-ant-oat-TEST')
    expect(auth.getToken()).toBe('sk-ant-oat-TEST')
    const raw = readFileSync(file, 'utf8')
    expect(raw).not.toContain('sk-ant-oat-TEST')   // never plaintext on disk
  })

  it('clears the token', () => {
    const auth = createAuth(file, fakeSS)
    auth.saveToken('sk-ant-oat-TEST')
    auth.clearToken()
    expect(auth.hasToken()).toBe(false)
  })

  it('throws when encryption unavailable', () => {
    const auth = createAuth(file, { ...fakeSS, isEncryptionAvailable: () => false })
    expect(() => auth.saveToken('x')).toThrow('encryption-unavailable')
  })
})
