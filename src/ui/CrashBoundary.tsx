import { Component, useEffect, useState, type ReactNode } from 'react'
import { repo } from '../data/instance'
import { makeBackup, type BackupData } from '../domain/backup'
import { errorReport, logError, readErrors } from '../errorLog'
import type { MessageKey } from '../i18n/en'
import { savedLanguage } from '../i18n/savedLanguage'
import { translate, type Language } from '../i18n/translate'
import { checkForUpdate, reloadApp } from '../update'
import { fileDate, saveFile } from './files'

/**
 * Catches an error while drawing what is inside it, which would otherwise leave the app blank, and
 * shows a way out instead. One goes around each screen, so the other tabs go on working, and one
 * around the whole app (`whole`).
 */
export class CrashBoundary extends Component<{ where: string; whole?: boolean; children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  componentDidCatch(error: unknown) {
    logError(this.props.where, error)
  }

  render() {
    return this.state.crashed ? <Recovery whole={this.props.whole} /> : this.props.children
  }
}

function language(): Language {
  try {
    return savedLanguage()
  } catch {
    return 'en'
  }
}

/** Stands on as little of the app as possible: no context, as that may be what failed. */
function Recovery({ whole }: { whole?: boolean }) {
  const [lang] = useState(language)
  const t = (key: MessageKey, params?: Record<string, string>) => translate(lang, key, params)
  // read ahead of the tap: iOS only opens the share sheet straight from a user gesture
  const [data, setData] = useState<BackupData>()
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  useEffect(() => {
    repo.exportData().then(setData, (e: Error) => setMessage({ text: translate(lang, 'crash.noBackup', { message: e.message }), error: true }))
    // a version that fixes it may be out: Reload then switches to it
    void checkForUpdate().catch(() => {})
  }, [lang])
  const exportBackup = async () => {
    if (!data) return
    const now = Date.now()
    try {
      const json = JSON.stringify(makeBackup(data, now, __APP_VERSION__))
      if (await saveFile(`pump-backup-${fileDate(now)}.json`, 'application/json', json)) setMessage({ text: t('backup.saved') })
    } catch (e) {
      setMessage({ text: t('backup.error.save', { message: (e as Error).message }), error: true })
    }
  }
  return (
    <section className={whole ? 'crash whole' : 'crash'} role="alert">
      <h2>{t('crash.title')}</h2>
      <p>{t('crash.body')}</p>
      {!whole && <p>{t('crash.otherTabs')}</p>}
      <div className="button-column">
        <button className="button primary large" onClick={reloadApp}>
          {t('crash.reload')}
        </button>
        <button className="button large" disabled={!data} onClick={() => void exportBackup()}>
          {t('backup.export')}
        </button>
        <SendErrors lang={lang} />
      </div>
      {message && (
        <p className={message.error ? 'error small' : 'success small'} role="status">
          {message.text}
        </p>
      )}
      <p className="muted small">{t('crash.sendHint')}</p>
    </section>
  )
}

/** Hands the logged errors over as a text: the share sheet on a phone, copied elsewhere. */
export function SendErrors({ lang, className = 'button large' }: { lang: Language; className?: string }) {
  const [copied, setCopied] = useState(false)
  // with neither (a page not over https), the text itself, to be copied by hand
  const [shown, setShown] = useState<string>()
  const send = async () => {
    const text = errorReport(readErrors(), navigator.userAgent)
    try {
      if (window.matchMedia('(pointer: coarse)').matches && navigator.share) {
        await navigator.share({ text })
        return
      }
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setShown(text)
    }
  }
  return (
    <>
      <button className={className} onClick={() => void send()}>
        {translate(lang, copied ? 'crash.copied' : 'crash.send')}
      </button>
      {shown && <pre className="crash-details">{shown}</pre>}
    </>
  )
}
