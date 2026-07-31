import { useEffect, useLayoutEffect, useRef } from 'react'

interface Props {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  /** a turn is streaming on this chat — input is held, draft is preserved */
  streaming: boolean
  /** transient "still responding…" after a refused send */
  busyHint: boolean
  error: string | null
  onRetry: () => void
  onDismissError: () => void
  /** ModelPicker, shown only for a chat that has not started */
  leading?: React.ReactNode
  placeholder?: string
}

const MAX_LINES = 6

export function Composer({
  value,
  onChange,
  onSubmit,
  streaming,
  busyHint,
  error,
  onRetry,
  onDismissError,
  leading,
  placeholder = 'Message Axon'
}: Props): React.JSX.Element {
  const ref = useRef<HTMLTextAreaElement>(null)

  // Autosize: grow with content up to MAX_LINES, then scroll internally.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 22
    const padding = el.offsetHeight - el.clientHeight + 20
    const max = lineHeight * MAX_LINES + padding
    el.style.height = `${Math.min(el.scrollHeight, max)}px`
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden'
  }, [value])

  // Hand focus back the moment the turn finishes.
  useEffect(() => {
    if (!streaming) ref.current?.focus()
  }, [streaming])

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      onSubmit()
    }
  }

  const canSend = value.trim().length > 0 && !streaming

  return (
    <div className="shrink-0 px-8 pb-6">
      <div className="mx-auto w-full max-w-3xl">
        {error && (
          <div
            role="alert"
            className="axon-rise mb-2 flex items-start gap-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2"
          >
            <p className="min-w-0 flex-1 break-words text-sm text-danger">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="shrink-0 font-display text-sm font-medium text-danger underline underline-offset-2 hover:opacity-80"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="shrink-0 text-sm text-danger/70 hover:text-danger"
            >
              ✕
            </button>
          </div>
        )}

        <div
          className={`rounded-lg border bg-panel transition-colors ${
            streaming ? 'border-line' : 'border-line focus-within:border-accent/50'
          }`}
        >
          <div className="flex items-end gap-2 px-3 py-2.5">
            <textarea
              ref={ref}
              rows={1}
              value={value}
              disabled={streaming}
              placeholder={placeholder}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              className="selectable max-h-[9.5rem] w-full resize-none bg-transparent text-base text-primary outline-none placeholder:text-muted/70 focus-visible:outline-none disabled:text-muted"
            />
            <button
              type="button"
              onClick={onSubmit}
              disabled={!canSend}
              aria-label="Send message"
              className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent text-surface transition-opacity hover:opacity-90 disabled:opacity-25"
            >
              {streaming ? (
                <span
                  className="axon-spin h-3.5 w-3.5 rounded-full border-2 border-surface/30 border-t-surface"
                  aria-hidden="true"
                />
              ) : (
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                  <path
                    d="M8 13.5V3M8 3L3.5 7.5M8 3l4.5 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
          </div>

          {leading && (
            <div className="flex items-center gap-3 border-t border-line px-3 py-2">{leading}</div>
          )}
        </div>

        <p className="mt-2 h-4 text-2xs text-muted" aria-live="polite">
          {busyHint ? (
            <span className="text-accent">Still responding — your draft is kept.</span>
          ) : streaming ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="axon-node-pulse h-1 w-1 rounded-full bg-accent" aria-hidden="true" />
              Responding…
            </span>
          ) : (
            <span>
              <kbd className="font-display">Enter</kbd> to send ·{' '}
              <kbd className="font-display">Shift</kbd>+<kbd className="font-display">Enter</kbd>{' '}
              for a new line
            </span>
          )}
        </p>
      </div>
    </div>
  )
}
