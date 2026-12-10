import { useState, type FormEvent } from 'react'
import { useAccount, type AccountError } from '../accountContext'
import { usePrefs } from '../prefsContext'
import { useSync } from '../syncContext'

/** Settings → Account: sign in or create an account (e-mail and password), or sign out. */
export function AccountSection() {
  const { t } = usePrefs()
  const account = useAccount()
  const sync = useSync()
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ error?: AccountError; info?: 'confirm' } | null>(null)

  if (!account.available || account.user === undefined) return null

  if (account.user) {
    return (
      <section className="account">
        <h3>{t('account.title')}</h3>
        <p>{t('account.signedInAs', { email: account.user.email })}</p>
        <SyncStatusLine />
        <div className="account-actions">
          <button
            className="button"
            disabled={sync.status.state === 'syncing' || sync.status.state === 'otherAccount'}
            onClick={sync.syncNow}
          >
            {t('sync.now')}
          </button>
          <button
            className="button"
            onClick={() => {
              const warning = sync.pending > 0 ? `${t('sync.signOutPending', { count: sync.pending })}\n\n` : ''
              if (confirm(warning + t('account.confirmSignOut'))) void account.signOut()
            }}
          >
            {t('account.signOut')}
          </button>
        </div>
      </section>
    )
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    const result = mode === 'signIn' ? await account.signIn(email, password) : await account.signUp(email, password)
    setBusy(false)
    if (result === 'confirm') setMessage({ info: 'confirm' })
    else if (result) setMessage({ error: result })
    else setPassword('')
  }

  return (
    <section className="account">
      <h3>{t('account.title')}</h3>
      <p className="muted small">{t('account.why')}</p>
      <form className="form" onSubmit={(e) => void submit(e)}>
        <label>
          {t('account.email')}
          <input
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          {t('account.password')}
          <input
            type="password"
            autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
            minLength={mode === 'signUp' ? 8 : undefined}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {mode === 'signUp' && <p className="muted small">{t('account.passwordHint')}</p>}
        {message?.error && (
          <p className="error small" role="alert">
            {t(`account.error.${message.error}`)}
          </p>
        )}
        {message?.info && <p className="small" role="status">{t('account.checkEmail')}</p>}
        <button className="button primary" type="submit" disabled={busy}>
          {busy ? t('account.wait') : mode === 'signIn' ? t('account.signIn') : t('account.signUp')}
        </button>
      </form>
      <button
        className="link-button small"
        onClick={() => {
          setMode(mode === 'signIn' ? 'signUp' : 'signIn')
          setMessage(null)
        }}
      >
        {mode === 'signIn' ? t('account.toSignUp') : t('account.toSignIn')}
      </button>
    </section>
  )
}

/** "Synced at 15:32", "Syncing…", changes waiting, or what went wrong. */
function SyncStatusLine() {
  const { t, time, date } = usePrefs()
  const { status, pending } = useSync()
  const synced = (ms: number) =>
    new Date(ms).toDateString() === new Date().toDateString()
      ? t('sync.syncedAt', { time: time(ms) })
      : t('sync.syncedOn', { date: date(ms) })
  let text: string
  let error = false
  switch (status.state) {
    case 'syncing':
      text = t('sync.syncing')
      break
    case 'otherAccount':
      text = t('sync.otherAccount')
      error = true
      break
    case 'error':
      text = status.error === 'network' ? t('sync.offline') : t('sync.failed')
      error = status.error !== 'network'
      break
    default:
      text = status.lastSyncAt ? synced(status.lastSyncAt) : t('sync.never')
  }
  return (
    <div className="sync-status" role="status">
      <p className={error ? 'error small' : 'muted small'}>{text}</p>
      {pending > 0 && status.state !== 'syncing' && <p className="muted small">{t('sync.pending', { count: pending })}</p>}
    </div>
  )
}
