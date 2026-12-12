import type { TabId } from '../nav'
import { usePrefs } from '../prefsContext'
import { useRestTimer } from '../restTimerContext'
import { applyUpdate, useUpdateReady } from '../update'

/**
 * "A new version is available — Update". Placed only on calm screens (the start screen, with no
 * workout running, and Settings), and hidden while a rest is running, so updating never cuts a
 * workout short.
 */
export function UpdateNotice({ tab }: { tab: TabId }) {
  const { t } = usePrefs()
  const ready = useUpdateReady()
  const { endAt } = useRestTimer()
  if (!ready || endAt !== null) return null
  return (
    <div className="notice update-notice" role="status">
      <p>{t('update.available')}</p>
      <button className="button small primary" onClick={() => applyUpdate(tab)}>
        {t('update.apply')}
      </button>
    </div>
  )
}
