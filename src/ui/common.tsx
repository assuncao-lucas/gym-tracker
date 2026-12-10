import { useEffect, useRef, useState, type ReactNode } from 'react'
import { parseDecimal } from '../domain/calc'

/** A panel that slides up from the bottom, over the current screen. */
export function Sheet({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}

/**
 * A number input that opens the decimal keypad and accepts a decimal comma.
 * The value is committed on blur (or Enter); invalid text reverts to the last value.
 */
export function NumberField({
  value,
  format,
  onCommit,
  integer,
  ariaLabel,
}: {
  value: number
  format(value: number): string
  onCommit(value: number): void
  integer?: boolean
  ariaLabel: string
}) {
  const shown = value === 0 ? '' : format(value)
  const [text, setText] = useState(shown)
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(shown)
  }, [shown])

  const commit = () => {
    focused.current = false
    const parsed = text.trim() === '' ? 0 : parseDecimal(text)
    if (parsed === undefined || (integer && !Number.isInteger(parsed))) {
      setText(shown)
      return
    }
    if (parsed !== value) onCommit(parsed)
    else setText(shown)
  }

  return (
    <input
      className="number-field"
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      enterKeyHint="done"
      placeholder="0"
      aria-label={ariaLabel}
      value={text}
      onFocus={(e) => {
        focused.current = true
        e.target.select()
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}
