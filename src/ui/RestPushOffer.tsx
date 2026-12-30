import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { usePrefs } from '../prefsContext'
import { useAccount } from '../accountContext'
import { askConfirm, showAlert } from '../dialog'
import { repo } from '../data/instance'
import { currentAvailability, currentOffer, enableRestPush, markRestPushAsked, notePush, pushState, restPushOffByUser, restPushOn } from '../restPush'

/**
 * The alarm in other apps is on by default for a signed-in account (so also right after signing up
 * or in): the app asks for it, or says where to allow Pump's notifications, once a day until it
 * works (see restPushOffer); it never turns on without a yes. Never during a
 * workout, the tour or the terms, and never again once turned off in Settings. Checked when the app
 * starts and each time it comes back on screen: an iPhone keeps it in memory for days, so coming
 * back is often not a start.
 */
export function RestPushOffer({ touring }: { touring: boolean }) {
  const { t } = usePrefs()
  const { user, termsNeeded } = useAccount()
  const workout = useLiveQuery(() => repo.activeWorkout().then((w) => w ?? null), [])
  const signedIn = !!user
  const calm = workout === null && !touring && !termsNeeded
  const [shown, setShown] = useState(0)

  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') setShown((n) => n + 1)
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  useEffect(() => {
    if (!signedIn || !calm) return
    const offer = currentOffer()
    // what was decided: when it asks, and when it does not although the alarm could be on and
    // was not turned off (not every time the app opens with it on, or off by choice)
    if (offer !== 'none' || (!restPushOn() && !restPushOffByUser() && currentAvailability() === 'ok')) {
      notePush(`offer: ${offer} (${pushState()})`)
    }
    if (offer === 'none') return
    markRestPushAsked()
    if (offer === 'unblock') {
      void showAlert(t('settings.restPushBlocked'))
      return
    }
    void (async () => {
      const yes = await askConfirm(t('push.offer'), { confirmLabel: t('push.offerYes'), cancelLabel: t('push.offerNo') })
      notePush(`offer answered: ${yes ? 'yes' : 'not now'}`)
      if (!yes) return
      // still inside the tap on "Turn on": iOS shows its permission prompt only then
      const result = await enableRestPush()
      if (result === 'denied') await showAlert(t('settings.restPushBlocked'))
      else if (result === 'error') await showAlert(t('settings.restPushError'))
    })()
  }, [signedIn, calm, t, shown])

  return null
}
