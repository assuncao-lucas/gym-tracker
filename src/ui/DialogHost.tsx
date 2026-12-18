import { useEffect, useRef } from 'react'
import { useCurrentDialog } from '../dialog'
import { usePrefs } from '../prefsContext'
import { SwapLabel, TrashLabel } from './icons'

/** Shows the confirmations and alerts asked with askConfirm / showAlert, in the app's theme. */
export function DialogHost() {
  const dialog = useCurrentDialog()
  const { t } = usePrefs()
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!dialog) return
    ok.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      dialog.resolve(false)
    }
    // before the sheets' own Escape handlers, so Escape cancels only the dialog
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [dialog])
  if (!dialog) return null
  // a confirmation that deletes, discards, clears or removes says so with a trash can
  const trash = (['common.delete', 'common.discard', 'common.clear', 'common.remove'] as const).some((key) => dialog.confirmLabel === t(key))
  return (
    <div className="dialog-backdrop" onClick={() => dialog.resolve(false)}>
      <div className="dialog" role={dialog.kind === 'confirm' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-describedby="dialog-message" onClick={(e) => e.stopPropagation()}>
        <p id="dialog-message">{dialog.message}</p>
        {dialog.choices ? (
          // several actions: one under the other, the main one first, then Cancel
          <div className="dialog-buttons dialog-choices">
            {dialog.choices.map((c, i) => (
              <button key={c.value} type="button" ref={i === 0 ? ok : undefined} className={i === 0 ? 'button primary' : 'button'} onClick={() => dialog.resolve(c.value)}>
                {c.label}
              </button>
            ))}
            <button type="button" className="button" onClick={() => dialog.resolve(false)}>
              {dialog.cancelLabel ?? t('common.cancel')}
            </button>
          </div>
        ) : (
        <div className="dialog-buttons">
          {dialog.kind === 'confirm' && (
            <button type="button" className="button" onClick={() => dialog.resolve(false)}>
              {dialog.cancelLabel ?? t('common.cancel')}
            </button>
          )}
          <button type="button" ref={ok} className="button primary" onClick={() => dialog.resolve(true)}>
            {trash ? (
              <TrashLabel>{dialog.confirmLabel}</TrashLabel>
            ) : dialog.confirmLabel === t('swap.button') ? (
              <SwapLabel>{dialog.confirmLabel}</SwapLabel>
            ) : (
              (dialog.confirmLabel ?? t('common.ok'))
            )}
          </button>
        </div>
        )}
      </div>
    </div>
  )
}
