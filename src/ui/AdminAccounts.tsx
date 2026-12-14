import { useCallback, useEffect, useState } from 'react'
import { useAccount, type AdminAccount } from '../accountContext'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { askConfirm, showAlert } from '../dialog'

type List = 'approved' | 'pending' | 'rejected'

const TITLE = { approved: 'admin.activeTitle', pending: 'admin.pendingTitle', rejected: 'admin.rejectedTitle' } as const
const EMPTY = { approved: 'admin.noneActive', pending: 'admin.nonePending', rejected: 'admin.noneRejected' } as const

/**
 * Settings → Accounts, for the owner only: three rows with counts (active accounts, sign-ups
 * waiting for approval, rejected ones), each opening its list in a sheet so the settings page
 * stays short. Active accounts show how many workouts they finished in the last week, the last
 * month and in all.
 */
export function AdminAccounts() {
  const { t, date } = usePrefs()
  const account = useAccount()
  const [accounts, setAccounts] = useState<AdminAccount[] | null | undefined>(undefined)
  const [open, setOpen] = useState<List | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => account.listAccounts().then(setAccounts), [account])
  useEffect(() => {
    // the list comes from the server; setting it happens when the request answers
    void load()
  }, [load])

  const review = async (a: AdminAccount, approve: boolean) => {
    if (!approve && !(await askConfirm(t('admin.confirmReject', { email: a.email }), { confirmLabel: t('admin.reject') }))) return
    setBusy(a.userId)
    const ok = await account.review(a.userId, approve)
    setBusy(null)
    if (!ok) await showAlert(t('admin.failed'))
    void load()
  }

  const of = (status: List) => accounts?.filter((a) => a.status === status) ?? []

  const item = (a: AdminAccount, list: List) => (
    <li key={a.userId} className="admin-item">
      <div className="admin-text">
        <strong>{a.email}</strong>
        {list === 'approved' ? (
          <>
            <span className="muted small">{t('admin.workouts', { week: a.workouts7d, month: a.workouts30d, total: a.workoutsTotal })}</span>
            <span className="muted small">{a.lastWorkout ? t('admin.lastWorkout', { date: date(a.lastWorkout) }) : t('admin.noWorkout')}</span>
          </>
        ) : (
          <span className="muted small">{t('admin.requested', { date: date(a.createdAt) })}</span>
        )}
      </div>
      {list !== 'approved' && (
        <div className="admin-actions">
          {list === 'pending' && (
            <button className="button small" disabled={busy === a.userId} onClick={() => void review(a, false)}>
              {t('admin.reject')}
            </button>
          )}
          <button className="button small primary" disabled={busy === a.userId} onClick={() => void review(a, true)}>
            {t('admin.approve')}
          </button>
        </div>
      )}
    </li>
  )

  const row = (list: List) => {
    const count = of(list).length
    return (
      <button key={list} className={list === 'pending' && count > 0 ? 'admin-link waiting' : 'admin-link'} onClick={() => setOpen(list)}>
        <span>{t(TITLE[list])}</span>
        <span className="admin-count">{count}</span>
      </button>
    )
  }

  return (
    <section className="account admin-accounts">
      {open && (
        <Sheet title={t(TITLE[open])} onClose={() => setOpen(null)}>
          {of(open).length === 0 ? (
            <p className="muted center">{t(EMPTY[open])}</p>
          ) : (
            <ul className="admin-list">{of(open).map((a) => item(a, open))}</ul>
          )}
        </Sheet>
      )}
      <h3>{t('admin.title')}</h3>
      {accounts === undefined && <p className="muted small">{t('account.wait')}</p>}
      {accounts === null && <p className="error small">{t('admin.loadFailed')}</p>}
      {accounts && <div className="admin-links">{(['approved', 'pending', 'rejected'] as const).map(row)}</div>}
    </section>
  )
}
