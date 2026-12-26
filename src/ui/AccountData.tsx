// Whose data is on this phone: signing out (keeping it or removing it), and another account
// signing in where the data belongs to someone else. Accounts are never mixed. Plan: PLAN.md, M6.4.
import { useEffect, useState } from 'react'
import { useAccount } from '../accountContext'
import { clearLocalData } from '../data/sync'
import { repo } from '../data/instance'
import { askConfirm } from '../dialog'
import { maskEmail } from '../domain/email'
import { clearPlanPrefs } from '../domain/syncedPrefs'
import { usePrefs } from '../prefsContext'
import { useRestTimer } from '../restTimerContext'
import { useSync } from '../syncContext'
import { Sheet } from './common'
import { ExportBackupButton } from './BackupSection'
import { TrashLabel } from './icons'

/**
 * Signing out: keep the data on this phone (the app goes on without an account, and what is done
 * meanwhile is sent when the same account signs in again), or remove it (it stays in the account).
 * Removing waits until every change is sent: nothing is ever lost without being asked.
 */
export function SignOutSheet({ onClose }: { onClose(): void }) {
  const { t } = usePrefs()
  const account = useAccount()
  const sync = useSync()
  const timer = useRestTimer()
  const otherAccount = sync.status.state === 'otherAccount'
  // changes not sent yet are tried once more first (they are another account's when it is not this one)
  const [sending, setSending] = useState(sync.pending > 0 && !otherAccount)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!sending) return
    let stopped = false
    void sync.sendAll().finally(() => !stopped && setSending(false))
    return () => {
      stopped = true
    }
    // once, when the sheet opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const blocked = sync.pending > 0

  const signOut = async (erase: boolean) => {
    setBusy(true)
    // first signed out, so that nothing from here on is sent (not even the built-ins added back)
    await account.signOut()
    if (erase) {
      timer.stop()
      await clearLocalData(repo.db)
      clearPlanPrefs()
    }
    onClose()
  }

  return (
    <Sheet title={t('signOut.title')} onClose={onClose}>
      <p>{t('signOut.intro')}</p>
      <div className="sign-out-choice">
        <button className="button primary" disabled={busy} onClick={() => void signOut(false)}>
          {t('signOut.keep')}
        </button>
        <p className="muted small">{t('signOut.keepHint')}</p>
        {sync.pending > 0 && !sending && <p className="muted small">{sync.pending === 1 ? t('sync.signOutPendingOne') : t('sync.signOutPending', { count: sync.pending })}</p>}
      </div>
      <div className="sign-out-choice">
        <button className="button danger" disabled={busy || sending || blocked} onClick={() => void signOut(true)}>
          <TrashLabel>{t('signOut.erase')}</TrashLabel>
        </button>
        {sending ? (
          <p className="muted small">{t('signOut.sending')}</p>
        ) : blocked ? (
          <p className="error small">{sync.pending === 1 ? t('signOut.eraseBlockedOne') : t('signOut.eraseBlocked', { count: sync.pending })}</p>
        ) : (
          <p className="muted small">{t('signOut.eraseHint')}</p>
        )}
      </div>
      <button className="button" onClick={onClose}>
        {t('common.cancel')}
      </button>
    </Sheet>
  )
}

/**
 * The data on this phone belongs to another account: use this account here (the other's data
 * leaves the phone, staying in its account) or sign out to sign in with the other one.
 */
export function OtherAccountChoices({ onDone }: { onDone?(): void }) {
  const { t } = usePrefs()
  const account = useAccount()
  const sync = useSync()
  const timer = useRestTimer()
  const [busy, setBusy] = useState(false)
  const email = sync.status.ownerEmail
  const pending = sync.pending

  const chooseThis = async () => {
    if (pending > 0 && !(await askConfirm(pending === 1 ? t('otherAccount.confirmLoseOne') : t('otherAccount.confirmLose', { count: pending }), { confirmLabel: t('otherAccount.useThis') }))) return
    setBusy(true)
    timer.stop()
    await sync.switchToThisAccount()
    onDone?.()
  }
  const signOut = async () => {
    setBusy(true)
    await account.signOut()
    onDone?.()
  }

  return (
    <div className="other-account">
      <p>{email ? t('otherAccount.whose', { email: maskEmail(email) }) : t('otherAccount.whoseUnknown')}</p>
      <p className="muted small">{t('otherAccount.explain')}</p>
      {pending > 0 && (
        <div className="other-account-pending">
          <p className="error small">{pending === 1 ? t('otherAccount.pendingOne') : t('otherAccount.pending', { count: pending })}</p>
          <ExportBackupButton />
        </div>
      )}
      <div className="account-actions">
        <button className="button primary" disabled={busy} onClick={() => void chooseThis()}>
          {t('otherAccount.useThis')}
        </button>
        <button className="button" disabled={busy} onClick={() => void signOut()}>
          {t('account.signOut')}
        </button>
      </div>
    </div>
  )
}

/** Right after signing in with another account than the phone's data: the choice, once per sign-in. */
export function OtherAccountPrompt() {
  const { t } = usePrefs()
  const { user } = useAccount()
  const { status } = useSync()
  const [dismissed, setDismissed] = useState<string | null>(null)
  if (!user || status.state !== 'otherAccount' || dismissed === user.id) return null
  const close = () => setDismissed(user.id)
  return (
    <Sheet title={t('otherAccount.title')} onClose={close}>
      <OtherAccountChoices onDone={close} />
      <button className="button" onClick={close}>
        {t('otherAccount.later')}
      </button>
    </Sheet>
  )
}
