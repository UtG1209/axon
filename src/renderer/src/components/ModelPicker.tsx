import { MODELS } from '../lib/api'

interface Props {
  value: string
  onChange: (id: string) => void
  disabled?: boolean
}

/**
 * Segmented control, not a dropdown: three options that are all worth seeing,
 * and the choice is one-shot — model is fixed when the chat is created, so this
 * only renders for a chat that has not been started yet.
 */
export function ModelPicker({ value, onChange, disabled }: Props): React.JSX.Element {
  return (
    <div
      role="radiogroup"
      aria-label="Model"
      className="inline-flex items-center gap-0.5 rounded-md border border-line bg-panel p-0.5"
    >
      {MODELS.map((m) => {
        const selected = m.id === value
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(m.id)}
            className={`rounded px-3 py-1 font-display text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              selected ? 'bg-surface text-primary' : 'text-muted hover:text-primary'
            }`}
          >
            {m.label}
          </button>
        )
      })}
    </div>
  )
}
