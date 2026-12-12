import { useState } from 'react'
import { useAccount } from '../accountContext'
import { TERMS } from '../i18n/terms'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'

/** The terms of use and privacy, in the app's language. */
export function TermsText() {
  const { lang } = usePrefs()
  const terms = TERMS[lang]
  return (
    <div className="terms-text">
      {terms.sections.map((s) => (
        <section key={s.heading}>
          <h3>{s.heading}</h3>
          {s.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      ))}
    </div>
  )
}

/** The terms to read, from the sign-up form. */
export function TermsSheet({ onClose }: { onClose(): void }) {
  const { t, lang } = usePrefs()
  return (
    <Sheet title={TERMS[lang].title} onClose={onClose}>
      <TermsText />
      <button className="button primary large" onClick={onClose}>
        {t('common.close')}
      </button>
    </Sheet>
  )
}

/**
 * The pop-up for an account on older terms (or created before there were any): accept them to
 * keep syncing, or sign out (the app keeps working on this phone). Closing it only puts it off.
 */
export function TermsPrompt({ onClose }: { onClose(): void }) {
  const { t, lang } = usePrefs()
  const account = useAccount()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <Sheet title={t('terms.newTitle')} onClose={onClose}>
      <p className="terms-intro">{t('terms.newIntro')}</p>
      <h2 className="terms-title">{TERMS[lang].title}</h2>
      <TermsText />
      {failed && (
        <p className="error small" role="alert">
          {t('terms.failed')}
        </p>
      )}
      <button
        className="button primary large"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          const ok = await account.acceptTerms()
          setBusy(false)
          setFailed(!ok)
          if (ok) onClose()
        }}
      >
        {busy ? t('account.wait') : t('terms.accept')}
      </button>
      <button
        className="button large"
        disabled={busy}
        onClick={() => {
          void account.signOut()
          onClose()
        }}
      >
        {t('terms.decline')}
      </button>
    </Sheet>
  )
}

/** Opens the pop-up by itself once per launch while the terms are not accepted. */
export function TermsGate() {
  const account = useAccount()
  const [closedFor, setClosedFor] = useState<string | null>(null)
  if (!account.termsNeeded || closedFor === account.termsNeeded.id) return null
  const id = account.termsNeeded.id
  return <TermsPrompt onClose={() => setClosedFor(id)} />
}
