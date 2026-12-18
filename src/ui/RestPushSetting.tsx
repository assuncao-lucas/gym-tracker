import { useState } from 'react'
import { usePrefs } from '../prefsContext'
import { useAccount } from '../accountContext'
import { showAlert } from '../dialog'
import { currentAvailability, disableRestPush, enableRestPush, restPushOn, setRestAlarm } from '../restPush'

/** Settings → Rest: the alarm in other apps (a push when the rest ends with Pump closed), per phone. */
export function RestPushSetting() {
  const { t } = usePrefs()
  const { available, user } = useAccount()
  const [on, setOn] = useState(restPushOn)
  const [availability, setAvailability] = useState(currentAvailability)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  if (!available) return null

  // what keeps it from working on this phone now, if anything
  const blocker = !user ? 'account' : availability !== 'ok' ? availability : null
  const hint = {
    account: 'settings.restPushAccount',
    install: 'settings.restPushInstall',
    unsupported: 'settings.restPushUnsupported',
    blocked: 'settings.restPushBlocked',
  } as const

  const toggle = async (next: boolean) => {
    setBusy(true)
    setError(false)
    if (next) {
      const result = await enableRestPush()
      setOn(result === 'on')
      if (result === 'denied') setAvailability('blocked')
      if (result === 'error') setError(true)
    } else {
      await disableRestPush()
      setOn(false)
    }
    setBusy(false)
  }

  const test = () => {
    setRestAlarm(Date.now() + 10_000, { title: t('push.restTitle'), body: t('push.testBody') })
    void showAlert(t('settings.restPushTestSent'))
  }

  return (
    <>
      <label className="checkbox setting-check">
        <input
          type="checkbox"
          checked={on && !blocker}
          // it can always be turned off; on only when nothing blocks it
          disabled={busy || (!!blocker && !on)}
          onChange={(e) => void toggle(e.target.checked)}
        />
        {t('settings.restPush')}
      </label>
      <p className="muted small">{t(blocker ? hint[blocker] : 'settings.restPushHint')}</p>
      {error && <p className="error small">{t('settings.restPushError')}</p>}
      {on && !blocker && (
        <button className="button small" onClick={test}>
          {t('settings.restPushTest')}
        </button>
      )}
    </>
  )
}
