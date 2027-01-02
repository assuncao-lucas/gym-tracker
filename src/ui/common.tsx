import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { parseDecimal } from '../domain/calc'
import { usePrefs } from '../prefsContext'
import { CloseIcon } from './icons'

/** How many sheets are open (one may open over another). */
let openSheets = 0

/** A panel that slides up from the bottom, over the current screen. */
export function Sheet({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const { t } = usePrefs()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  // While a sheet is open the page behind it stays still: dragging a sheet too short to scroll
  // would otherwise scroll the page (its scroll bar showing through)
  useEffect(() => {
    if (openSheets++ === 0) document.documentElement.classList.add('sheet-open')
    return () => {
      if (--openSheets === 0) document.documentElement.classList.remove('sheet-open')
    }
  }, [])
  // With the keyboard up, the sheet fits in the part of the screen still visible (iOS lays the
  // keyboard over the page instead of shrinking it), so the list is not hidden under it; there it
  // takes all that room and its bottom action bar steps aside (.keyboard-up), back when it closes.
  // Only then: back from the phone's lock screen, the visible part's sizes can be wrong for a while
  // (the page moved up or down, or hardly any height), which would put the sheet out of sight, and
  // every sheet after it; without the keyboard the backdrop simply covers the screen.
  const backdrop = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const view = window.visualViewport
    const el = backdrop.current
    if (!view || !el) return
    const fit = () => {
      const keyboard = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement
      const up = keyboard && window.innerHeight - view.height > 120 && view.height > 150
      el.style.top = up ? `${Math.max(0, view.offsetTop)}px` : ''
      el.style.height = up ? `${view.height}px` : ''
      el.style.bottom = up ? 'auto' : ''
      el.classList.toggle('keyboard-up', up)
    }
    fit()
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    document.addEventListener('visibilitychange', fit)
    el.addEventListener('focusout', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
      document.removeEventListener('visibilitychange', fit)
      el.removeEventListener('focusout', fit)
    }
  }, [])
  // Closing with the keyboard up (a search result tapped): it is put away before its field goes,
  // which on the iPhone could otherwise leave the screen short, the bottom bars mid-screen. A layout
  // effect's cleanup runs while the sheet is still on the page.
  useLayoutEffect(() => {
    const el = backdrop.current
    return () => {
      const field = document.activeElement
      if (el && field instanceof HTMLElement && el.contains(field)) field.blur()
    }
  }, [])
  return (
    <div className="sheet-backdrop" ref={backdrop} onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2>{title}</h2>
          <button className="icon-button sheet-close" onClick={onClose} aria-label={t('common.close')}>
            <CloseIcon />
          </button>
        </div>
        <div
          className="sheet-body"
          // scrolling a list while searching puts the keyboard away, so the whole list can be read
          onTouchMove={(e) => {
            const field = document.activeElement
            if (field instanceof HTMLInputElement && field.type === 'search' && !(e.target as Element).closest('input')) field.blur()
          }}
        >
          {children}
        </div>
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
  live,
  placeholder = '0',
  locked,
}: {
  value: number
  format(value: number): string
  onCommit(value: number): void
  integer?: boolean
  ariaLabel: string
  /** Also commit while typing (after a short pause), so a closed or crashed app loses nothing. */
  live?: boolean
  /** Shown when the value is 0 (empty). */
  placeholder?: string
  /** Not editable yet: a tap tells why (e.g. the set above is not done) instead of typing. */
  locked?: () => void
}) {
  const shown = value === 0 ? '' : format(value)
  const [text, setText] = useState(shown)
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(shown)
  }, [shown])

  const parse = (raw: string) => {
    const parsed = raw.trim() === '' ? 0 : parseDecimal(raw)
    return parsed === undefined || (integer && !Number.isInteger(parsed)) ? undefined : parsed
  }
  // the last value handed to onCommit, so that saving while typing and on blur commit it once
  const committed = useRef(value)
  useEffect(() => {
    committed.current = value
  }, [value])
  const save = (raw: string) => {
    const parsed = parse(raw)
    if (parsed === undefined || parsed === committed.current) return
    committed.current = parsed
    onCommit(parsed)
  }

  const commit = () => {
    focused.current = false
    const parsed = parse(text)
    if (parsed === undefined) {
      setText(shown)
      return
    }
    if (parsed !== committed.current) save(text)
    else setText(shown)
  }

  // Save what is being typed when the app goes to the background (it may be closed there) and,
  // for live fields, after a short pause in typing.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && focused.current && save(text)
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  })
  useEffect(() => {
    if (!live || !focused.current) return
    const timer = setTimeout(() => save(text), 600)
    return () => clearTimeout(timer)
  })

  return (
    <input
      className={locked ? 'number-field locked' : 'number-field'}
      readOnly={!!locked}
      aria-disabled={locked ? true : undefined}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      enterKeyHint="done"
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={text}
      onFocus={(e) => {
        if (locked) {
          e.target.blur()
          locked()
          return
        }
        focused.current = true
        e.target.select()
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}
