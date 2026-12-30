import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { usePrefs } from '../prefsContext'
import { useAccount } from '../accountContext'
import { askConfirm, showAlert } from '../dialog'
import { repo } from '../data/instance'
import { currentOffer, enableRestPush, markRestPushAsked } from '../restPush'

/**
 * The alarm in other apps is on by default for a signed-in account (so also right after signing up
 * or in): with notifications allowed it turns on by itself; otherwise the app asks for it, or says
 * where to allow Pump's notifications, once a day until it works (see restPushOffer). Never during a
 * workout, the tour or the terms, and never again once turned off in Settings.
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
    if (offer === 'enable') {
      void enableRestPush()
      return
    }
    markRestPushAsked()
    if (offer === 'unblock') {
      void showAlert(t('settings.restPushBlocked'))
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
