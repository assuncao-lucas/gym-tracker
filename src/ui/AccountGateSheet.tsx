import { requestSignUp } from '../accountContext'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { closeGateSheet, useAccountGate, useGateSheetOpen, useGateState } from './accountGate'
import { Cat } from './Cat'
import { Sheet } from './common'

/** The two ways to an account, to Settings → Account on that form. */
function AccountButtons({ onGo }: { onGo?(): void }) {
  const { t } = usePrefs()
  const nav = useNav()
  const go = (mode: 'signUp' | 'signIn') => {
    onGo?.()
    requestSignUp(mode)
    nav.openTab('settings')
  }
  return (
    <div className="gate-actions">
      <button className="button primary" onClick={() => go('signUp')}>
        {t('gate.signUp')}
      </button>
      <button className="button" onClick={() => go('signIn')}>
        {t('gate.signIn')}
      </button>
    </div>
  )
}

/** Mounted once: keeps the gate known to guardStart() and shows the sheet it opens. */
export function AccountGateHost() {
  const { t, cat } = usePrefs()
  useGateState(useAccountGate())
  const open = useGateSheetOpen()
  if (!open) return null
  return (
    <Sheet title={t('gate.title')} onClose={closeGateSheet}>
      <div className="gate">
        <Cat cat={cat} pose="face" className="gate-cat" />
        <p>{t('gate.text')}</p>
        <p className="muted small">{t('gate.kept')}</p>
        <AccountButtons onGo={closeGateSheet} />
      </div>
    </Sheet>
  )
}

/** On the start screen, for whoever uses the app without an account: one more workout, or none. */
export function AccountNudge() {
  const { t } = usePrefs()
  const { nudge } = useAccountGate()
  if (!nudge) return null
  return (
    <div className="notice account-nudge" role="status">
      <p>{t(nudge === 'last' ? 'gate.nudgeLast' : 'gate.nudgeLocked')}</p>
      <AccountButtons />
    </div>
  )
}
