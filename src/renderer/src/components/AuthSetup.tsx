import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'

const ENCRYPTION_UNAVAILABLE = 'System keychain unavailable — cannot store token securely'

/**
 * First run. Nothing else in the app is reachable until a token is stored, so
 * this is a full-screen single-purpose surface rather than a modal.
 * The token is never echoed back or logged — the input stays type="password".
 */
export function AuthSetup({ onDone }: { onDone: () => void }): React.JSX.Element {
  const [token, setToken] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [encryptionAvailable, setEncryptionAvailable] = useState(true)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    api.authStatus().then((s) => {
      if (alive) setEncryptionAvailable(s.encryptionAvailable)
    })
    inputRef.current?.focus()
    return () => {
      alive = false
    }
  }, [])

  async function save(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    const value = token.trim()
    if (!value || saving) return
    setSaving(true)
    setError(null)
    const res = await api.authSave(value)
    if (res.ok) {
      setToken('')
      onDone()
      return
    }
    setSaving(false)
    setError(res.error ?? 'Could not save the token.')
  }

  const blocked = !encryptionAvailable
  const message = blocked ? ENCRYPTION_UNAVAILABLE : error

  return (
    <div className="grid h-screen place-items-center bg-surface px-6 text-primary">
      <form onSubmit={save} className="axon-rise w-full max-w-sm">
        <div className="flex items-baseline gap-2">
          <h1 className="font-display text-2xl font-medium tracking-tight">Axon</h1>
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        </div>
        <p className="mt-3 text-sm text-muted">
          Paste the token from{' '}
          <code className="rounded bg-panel px-1.5 py-0.5 font-display text-xs text-primary">
            claude setup-token
          </code>
        </p>

        <label htmlFor="axon-token" className="sr-only">
          Claude token
        </label>
        <input
          id="axon-token"
          ref={inputRef}
          type="password"
          value={token}
          autoComplete="off"
          spellCheck={false}
          disabled={saving || blocked}
          placeholder="sk-ant-…"
          onChange={(e) => setToken(e.target.value)}
          className="mt-6 w-full rounded-md border border-line bg-panel px-3 py-2.5 text-base text-primary outline-none transition-colors placeholder:text-muted/50 focus:border-accent/60 focus-visible:outline-none disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={saving || blocked || token.trim().length === 0}
          className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-md bg-accent font-display text-base font-medium text-surface transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:bg-panel disabled:text-muted"
        >
          {saving && (
            <span
              className="axon-spin h-3.5 w-3.5 rounded-full border-2 border-surface/30 border-t-surface"
              aria-hidden="true"
            />
          )}
          {saving ? 'Saving' : 'Save token'}
        </button>

        <p className="mt-4 min-h-[2.5rem] text-sm" role="status" aria-live="polite">
          {message ? (
            <span className="text-danger">{message}</span>
          ) : (
            <span className="text-muted">
              The token is stored encrypted on this machine and never leaves it.
            </span>
          )}
        </p>
      </form>
    </div>
  )
}
