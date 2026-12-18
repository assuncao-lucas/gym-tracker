import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { usePrefs } from '../prefsContext'
import { useAccount } from '../accountContext'
import { askConfirm, showAlert } from '../dialog'
import { repo } from '../data/instance'
import { currentOffer, enableRestPush, markRestPushOffered } from '../restPush'

/**
 * The alarm in other apps is on by default for a signed-in account: once per phone (new accounts,
 * and those from before it existed, after the update) it turns on, or the app asks for it. Never
 * during a workout, the tour or the terms.
 */
export function RestPushOffer({ touring }: { touring: boolean }) {
  const { t } = usePrefs()
  const { user, termsNeeded } = useAccount()
  const workout = useLiveQuery(() => repo.activeWorkout().then((w) => w ?? null), [])
  const signedIn = !!user
  const calm = workout === null && !touring && !termsNeeded

  useEffect(() => {
    if (!signedIn || !calm) return
    const offer = currentOffer()
    if (offer === 'none') return
    markRestPushOffered()
    if (offer === 'enable') {
      void enableRestPush()
      return
    }
    void (async () => {
      const yes = await askConfirm(t('push.offer'), { confirmLabel: t('push.offerYes'), cancelLabel: t('push.offerNo') })
      if (!yes) return
      // still inside the tap on "Turn on": iOS shows its permission prompt only then
      const result = await enableRestPush()
      if (result === 'denied') await showAlert(t('settings.restPushBlocked'))
      else if (result === 'error') await showAlert(t('settings.restPushError'))
    })()
  }, [signedIn, calm, t])

  return null
}
