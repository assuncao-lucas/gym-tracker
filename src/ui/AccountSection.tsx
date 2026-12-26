import { useEffect, useRef, useState, type FormEvent } from 'react'
import { takeSignUpRequest, useAccount, type AccountError } from '../accountContext'
import { usePrefs } from '../prefsContext'
import { useSync } from '../syncContext'
import { missingPasswordRules, PASSWORD_MIN_LENGTH, PASSWORD_RULES } from '../domain/password'
import { AdminAccounts } from './AdminAccounts'
import { TermsPrompt, TermsSheet } from './Terms'
import { askConfirm, showAlert } from '../dialog'
import { OtherAccountChoices, SignOutSheet } from './AccountData'
import { TrashLabel } from './icons'
import { Sheet } from './common'

/** Settings → Account: sign in or create an account (e-mail and password), or sign out. */
export function AccountSection() {
  const { t } = usePrefs()
  const account = useAccount()
  const sync = useSync()
  // Coming from the start screen's "Create an account" card: open on the sign-up form, scrolled into view.
  const [requested] = useState(takeSignUpRequest)
  const [mode, setMode] = useState<'signIn' | 'signUp'>(requested ?? 'signIn')
  const form = useRef<HTMLElement>(null)
  useEffect(() => {
    if (requested) form.current?.scrollIntoView({ block: 'start' })
  }, [requested, account.user, account.termsNeeded])
  // Switching between sign-in and sign-up changes the form's length: back to its top, by the
  // section itself (not a height), so the e-mail field is where the eye goes.
  const [switched, setSwitched] = useState(0)
  useEffect(() => {
    if (switched) form.current?.scrollIntoView({ block: 'start' })
  }, [switched])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ error?: AccountError; info?: 'confirm' } | null>(null)
  const [accepted, setAccepted] = useState(false)
  const [reading, setReading] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [changing, setChanging] = useState(false)

  if (!account.available) return null

  const deleteAccount = async () => {
    if (!(await askConfirm(t('account.confirmDelete'), { confirmLabel: t('common.delete') }))) return
    if (!(await askConfirm(t('account.confirmDeleteAgain'), { confirmLabel: t('common.delete') }))) return
    if (!(await account.deleteAccount())) await showAlert(t('account.deleteFailed'))
  }
  const deleteButton = (
    <button className="link-button small danger-text delete-account" onClick={() => void deleteAccount()}>
      <TrashLabel>{t('account.delete')}</TrashLabel>
    </button>
  )

  // Signed in on older terms: nothing syncs until they are accepted.
  if (account.termsNeeded) {
    return (
      <section className="account" ref={form}>
        {reading && <TermsPrompt onClose={() => setReading(false)} />}
        <h3>{t('account.title')}</h3>
        <p>{t('account.signedInAs', { email: account.termsNeeded.email })}</p>
        <p className="error small">{t('account.termsPending')}</p>
        <div className="account-actions">
          <button className="button primary" onClick={() => setReading(true)}>
            {t('terms.review')}
          </button>
          <button className="button" onClick={() => void account.signOut()}>
            {t('account.signOut')}
          </button>
        </div>
        {deleteButton}
      </section>
    )
  }

  if (account.user === undefined) return null

  if (account.user) {
    return (
      <>
      <section className="account" ref={form}>
        <h3>{t('account.title')}</h3>
        <p>{t('account.signedInAs', { email: account.user.email })}</p>
        <SyncStatusLine />
        {sync.status.state === 'otherAccount' ? (
          <OtherAccountChoices />
        ) : (
        <div className="account-actions">
          <button
            className="button"
            disabled={sync.status.state === 'syncing'}
            onClick={sync.syncNow}
          >
            {t('sync.now')}
          </button>
          <button className="button" onClick={() => setSigningOut(true)}>
            {t('account.signOut')}
          </button>
          <button className="button" onClick={() => setChanging(true)}>
            {t('account.changePassword')}
          </button>
        </div>
        )}
        {signingOut && <SignOutSheet onClose={() => setSigningOut(false)} />}
        {changing && <ChangePasswordSheet onClose={() => setChanging(false)} />}
        {!account.isAdmin && deleteButton}
      </section>
      {account.isAdmin && <AdminAccounts />}
      </>
    )
  }

  // A new account needs a password that meets every rule, typed twice, and the terms accepted.
  const signUpReady = accepted && missingPasswordRules(password).length === 0 && password === repeat

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    const result = mode === 'signIn' ? await account.signIn(email, password) : await account.signUp(email, password)
    setBusy(false)
    if (result === 'confirm') setMessage({ info: 'confirm' })
    else if (result === 'pending' || result === 'rejected') {
      // the notice below says so; the form starts over
      setPassword('')
      setRepeat('')
      setMode('signIn')
    } else if (result) setMessage({ error: result })
    else setPassword('')
  }

  return (
    <section className="account" ref={form}>
      {reading && <TermsSheet onClose={() => setReading(false)} />}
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
        <PasswordField
          label={t('account.password')}
          autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
          value={password}
          onChange={setPassword}
        />
        {mode === 'signUp' && (
          <>
            <PasswordField label={t('account.repeatPassword')} autoComplete="new-password" value={repeat} onChange={setRepeat} />
            <PasswordChecklist password={password} repeat={repeat} />
          </>
        )}
        {mode === 'signUp' && (
          <div className="terms-accept">
            <label className="checkbox-row">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              <span>{t('account.acceptTerms')}</span>
            </label>
            <button type="button" className="link-button small" onClick={() => setReading(true)}>
              {t('account.readTerms')}
            </button>
          </div>
        )}
        {account.notice && (
          <p className={account.notice === 'rejected' ? 'error small' : 'notice-text small'} role="status">
            {t(`account.notice.${account.notice}`)}
          </p>
        )}
        {message?.error && (
          <p className="error small" role="alert">
            {t(`account.error.${message.error}`)}
          </p>
        )}
        {message?.info && <p className="small" role="status">{t('account.checkEmail')}</p>}
        <button className="button primary" type="submit" disabled={busy || (mode === 'signUp' && !signUpReady)}>
          {busy ? t('account.wait') : mode === 'signIn' ? t('account.signIn') : t('account.signUp')}
        </button>
      </form>
      <button
        className="link-button small"
        onClick={() => {
          setMode(mode === 'signIn' ? 'signUp' : 'signIn')
          setSwitched((n) => n + 1)
          setRepeat('')
          setMessage(null)
          account.clearNotice()
        }}
      >
        {mode === 'signIn' ? t('account.toSignUp') : t('account.toSignIn')}
      </button>
    </section>
  )
}

/** The current password, then the new one twice (with the sign-up's rules), and Save. */
function ChangePasswordSheet({ onClose }: { onClose(): void }) {
  const { t } = usePrefs()
  const account = useAccount()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AccountError | null>(null)
  const ready = current.length > 0 && missingPasswordRules(next).length === 0 && next === repeat
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const result = await account.changePassword(current, next)
    setBusy(false)
    if (result) {
      setError(result)
      return
    }
    onClose()
    await showAlert(t('account.passwordChanged'))
  }
  return (
    <Sheet title={t('account.changePassword')} onClose={onClose}>
      <form className="form" onSubmit={(e) => void save(e)}>
        <PasswordField label={t('account.currentPassword')} autoComplete="current-password" value={current} onChange={setCurrent} />
        <PasswordField label={t('account.newPassword')} autoComplete="new-password" value={next} onChange={setNext} />
        <PasswordField label={t('account.repeatPassword')} autoComplete="new-password" value={repeat} onChange={setRepeat} />
        <PasswordChecklist password={next} repeat={repeat} />
        <p className="muted small">{t('account.changePasswordHint')}</p>
        {error && (
          <p className="error small" role="alert">
            {t(`account.error.${error}`)}
          </p>
        )}
        <div className="sheet-actions">
          <button type="button" className="button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="button primary" disabled={busy || !ready}>
            {busy ? t('account.wait') : t('common.save')}
          </button>
        </div>
      </form>
    </Sheet>
  )
}

/** A password input with an eye button that shows or hides what is typed. */
function PasswordField({
  label,
  autoComplete,
  value,
  onChange,
}: {
  label: string
  autoComplete: string
  value: string
  onChange(value: string): void
}) {
  const { t } = usePrefs()
  const [shown, setShown] = useState(false)
  return (
    <label>
      {label}
      <span className="password-field">
        <input
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="icon-button password-eye"
          onClick={() => setShown(!shown)}
          aria-label={t(shown ? 'account.hidePassword' : 'account.showPassword')}
          aria-pressed={shown}
        >
          {/* the eye shows the state: crossed while the password is hidden, open while it shows */}
          <EyeIcon crossed={!shown} />
        </button>
      </span>
    </label>
  )
}

function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg className="button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <path d="M4 20 20 4" />}
    </svg>
  )
}

/** What the new password still needs, each line ticked once it is met. */
function PasswordChecklist({ password, repeat }: { password: string; repeat: string }) {
  const { t } = usePrefs()
  const missing = new Set(missingPasswordRules(password))
  const lines = [
    ...PASSWORD_RULES.map((rule) => ({
      key: rule,
      text: t(`password.rule.${rule}`, { count: PASSWORD_MIN_LENGTH }),
      ok: !missing.has(rule),
    })),
    { key: 'match', text: t('password.rule.match'), ok: password.length > 0 && password === repeat },
  ]
  return (
    <div className="password-rules" aria-live="polite">
      <p className="muted small">{t('password.needs')}</p>
      <ul>
        {lines.map((l) => (
          <li key={l.key} className={l.ok ? 'ok' : undefined}>
            <span aria-hidden="true">{l.ok ? '✓' : '•'}</span>
            {l.text}
            <span className="visually-hidden">{l.ok ? ` (${t('password.met')})` : ` (${t('password.missing')})`}</span>
          </li>
        ))}
      </ul>
    </div>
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
      // whose data it is, and the choices, come right below
      return null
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
