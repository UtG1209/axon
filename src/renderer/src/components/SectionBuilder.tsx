// src/renderer/src/components/SectionBuilder.tsx
import { useRef, useState } from 'react'
import { api, DEFAULT_MODEL, EMPTY_TOOL_POLICY, type Section, type ToolPolicy } from '../lib/api'
import { ModelPicker } from './ModelPicker'

interface StagedSkill {
  key: number
  name: string
  sourceUrl: string
  status: 'pending' | 'installing' | 'installed' | 'failed'
  reason?: string
}

interface Props {
  onClose: () => void
  onCreated: (section: Section) => void
}

const POLICY_FIELDS: Array<{ key: keyof ToolPolicy; label: string; hint: string }> = [
  { key: 'readFiles', label: 'Read files', hint: 'Read, Glob, Grep' },
  { key: 'writeFiles', label: 'Write files', hint: 'Write, Edit (includes read)' },
  { key: 'runCode', label: 'Run code', hint: 'Bash — same reach as Claude Code locally' },
  { key: 'web', label: 'Web', hint: 'WebFetch, WebSearch' }
]

export function SectionBuilder({ onClose, onCreated }: Props): React.JSX.Element {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('')
  const [color, setColor] = useState('#5eead4')
  const [defaultModel, setDefaultModel] = useState(DEFAULT_MODEL)
  const [toolPolicy, setToolPolicy] = useState<ToolPolicy>(EMPTY_TOOL_POLICY)
  const [extraStartupPrompt, setExtraStartupPrompt] = useState('')
  const [skillUrl, setSkillUrl] = useState('')
  const [staged, setStaged] = useState<StagedSkill[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Set once the section row exists in the DB. A staged skill that failed to
  // install stops the flow here (instead of auto-closing via onCreated) so the
  // user can retry it in place. Full post-creation section editing is out of
  // scope — this exists only to unblock a failed install, not to reopen the
  // rest of the form.
  const [createdSection, setCreatedSection] = useState<Section | null>(null)
  const nextKeyRef = useRef(0)

  function addSkillUrl(): void {
    const url = skillUrl.trim()
    if (!url) return
    setStaged((s) => [
      ...s,
      {
        key: nextKeyRef.current++,
        name: url.split('/').filter(Boolean).pop() || url,
        sourceUrl: url,
        status: 'pending'
      }
    ])
    setSkillUrl('')
  }

  function removeStaged(key: number): void {
    setStaged((s) => s.filter((row) => row.key !== key))
  }

  /** Installs one staged row against an already-created section; returns its final status. */
  async function installRow(section: Section, row: StagedSkill): Promise<StagedSkill['status']> {
    setStaged((s) =>
      s.map((r) => (r.key === row.key ? { ...r, status: 'installing', reason: undefined } : r))
    )
    // Defense in depth: api.skillInstall / api.skillAttach should always resolve
    // with a structured result now (skill:attach no longer lets a main-process
    // throw escape as a rejected IPC promise — see ipc.ts), but this try/catch
    // guarantees that even an unexpected rejection anywhere in the chain still
    // lands the row on 'failed' with a working Retry button, never a spinner
    // stuck forever.
    try {
      const skill = await api.skillInstall({ name: row.name, sourceUrl: row.sourceUrl })
      if (skill.status === 'installed') {
        const attachRes = await api.skillAttach(section.id, skill.id)
        if (!attachRes.ok) {
          const reason = attachRes.error ?? 'Could not attach the installed skill.'
          setStaged((s) =>
            s.map((r) => (r.key === row.key ? { ...r, status: 'failed', reason } : r))
          )
          return 'failed'
        }
      }
      setStaged((s) =>
        s.map((r) =>
          r.key === row.key
            ? { ...r, status: skill.status, reason: skill.failReason ?? undefined }
            : r
        )
      )
      return skill.status
    } catch (e: unknown) {
      const reason = e instanceof Error ? e.message : 'Something went wrong installing this skill.'
      setStaged((s) => s.map((r) => (r.key === row.key ? { ...r, status: 'failed', reason } : r)))
      return 'failed'
    }
  }

  function retryStaged(key: number): void {
    if (!createdSection) return
    const row = staged.find((r) => r.key === key)
    if (!row || row.status !== 'failed') return
    void installRow(createdSection, row)
  }

  async function create(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (saving) return
    setError(null)

    // The section already exists (this submit is the "Continue" click after a
    // retry) — nothing left to create or install, just finish.
    if (createdSection) {
      onCreated(createdSection)
      return
    }

    const trimmed = name.trim()
    if (!trimmed) return
    setSaving(true)
    try {
      const section = await api.sectionCreate({
        name: trimmed,
        icon: icon.trim(),
        color,
        toolPolicy,
        extraStartupPrompt: extraStartupPrompt.trim(),
        defaultModel
      })
      setCreatedSection(section)

      let anyFailed = false
      for (const row of staged) {
        const status = await installRow(section, row)
        if (status === 'failed') anyFailed = true
      }

      // Common case (nothing staged, or everything installed cleanly): finish
      // immediately, no extra click needed. A failure stops here so the user
      // can retry it before continuing.
      if (!anyFailed) onCreated(section)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not create the section.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-10 grid place-items-center bg-surface/80 px-6"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={create}
        className="axon-rise max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg border border-line bg-panel p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-medium tracking-tight text-primary">
            New section
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-sm text-muted hover:text-primary"
          >
            ✕
          </button>
        </div>

        <fieldset disabled={!!createdSection} className="contents">
          <label htmlFor="section-name" className="mt-5 block text-sm text-muted">
            Name
          </label>
          <input
            id="section-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Deep Research"
            className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-primary outline-none placeholder:text-muted/50 focus:border-accent/60 disabled:opacity-50"
          />

          <div className="mt-4 flex gap-3">
            <div className="flex-1">
              <label htmlFor="section-icon" className="block text-sm text-muted">
                Icon
              </label>
              <input
                id="section-icon"
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                placeholder="🔎"
                maxLength={2}
                className="mt-1.5 w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-primary outline-none placeholder:text-muted/50 focus:border-accent/60 disabled:opacity-50"
              />
            </div>
            <div>
              <label htmlFor="section-color" className="block text-sm text-muted">
                Color
              </label>
              <input
                id="section-color"
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="mt-1.5 h-[38px] w-14 rounded-md border border-line bg-surface disabled:opacity-50"
              />
            </div>
          </div>

          <p className="mt-4 text-sm text-muted">Default model</p>
          <div className="mt-1.5">
            <ModelPicker
              value={defaultModel}
              onChange={setDefaultModel}
              disabled={!!createdSection}
            />
          </div>

          <p className="mt-4 text-sm text-muted">Tool policy</p>
          <div className="mt-1.5 space-y-1.5">
            {POLICY_FIELDS.map(({ key, label, hint }) => (
              <label key={key} className="flex items-center gap-2 text-sm text-primary">
                <input
                  type="checkbox"
                  checked={toolPolicy[key]}
                  onChange={(e) => setToolPolicy((p) => ({ ...p, [key]: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-accent"
                />
                {label}
                <span className="text-2xs text-muted">{hint}</span>
              </label>
            ))}
          </div>

          <label htmlFor="section-prompt" className="mt-4 block text-sm text-muted">
            Extra startup prompt (optional)
          </label>
          <textarea
            id="section-prompt"
            rows={2}
            value={extraStartupPrompt}
            onChange={(e) => setExtraStartupPrompt(e.target.value)}
            className="mt-1.5 w-full resize-none rounded-md border border-line bg-surface px-3 py-2 text-base text-primary outline-none placeholder:text-muted/50 focus:border-accent/60 disabled:opacity-50"
          />

          <p className="mt-4 text-sm text-muted">Skills</p>
          <div className="mt-1.5 flex gap-2">
            <input
              value={skillUrl}
              onChange={(e) => setSkillUrl(e.target.value)}
              placeholder="github.com/owner/skill or claudemarketplaces.com/…"
              className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm text-primary outline-none placeholder:text-muted/50 focus:border-accent/60 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={addSkillUrl}
              className="shrink-0 rounded-md border border-line px-3 py-2 text-sm text-primary hover:bg-surface/60 disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </fieldset>
        {staged.length > 0 && (
          <ul className="mt-2 space-y-1">
            {staged.map((row) => (
              <li key={row.key} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-primary">{row.name}</span>
                <span
                  className={`shrink-0 text-2xs ${row.status === 'failed' ? 'text-danger' : row.status === 'installed' ? 'text-accent' : 'text-muted'}`}
                  title={row.reason}
                >
                  {row.status}
                </span>
                {row.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => removeStaged(row.key)}
                    aria-label="Remove"
                    className="shrink-0 text-sm text-muted hover:text-danger"
                  >
                    ✕
                  </button>
                )}
                {row.status === 'failed' && (
                  <button
                    type="button"
                    onClick={() => retryStaged(row.key)}
                    className="shrink-0 text-2xs font-medium text-accent hover:underline"
                  >
                    Retry
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {error && <p className="mt-3 text-sm text-danger">{error}</p>}

        <button
          type="submit"
          disabled={saving || (!createdSection && name.trim().length === 0)}
          className="mt-6 flex h-10 w-full items-center justify-center gap-2 rounded-md bg-accent font-display text-base font-medium text-surface transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
        >
          {saving && (
            <span
              className="axon-spin h-3.5 w-3.5 rounded-full border-2 border-surface/30 border-t-surface"
              aria-hidden="true"
            />
          )}
          {saving ? 'Creating' : createdSection ? 'Continue' : 'Create section'}
        </button>
      </form>
    </div>
  )
}
