import { useEffect, useState } from 'react'
import { LANGUAGE_LABELS, LANGUAGES, type Language } from '../i18n/translate'
import { usePrefs } from '../prefsContext'
import { BackupSection } from '../ui/BackupSection'

function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function SettingsScreen() {
  const { t, lang, setLang, unit, setUnit } = usePrefs()
  const [persistent, setPersistent] = useState<boolean>()

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersistent)
  }, [])

  return (
    <div className="settings">
      <label>
        {t('settings.language')}
        <select value={lang} onChange={(e) => setLang(e.target.value as Language)}>
          {LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {LANGUAGE_LABELS[l]}
            </option>
          ))}
        </select>
      </label>

      <fieldset>
        <legend>{t('settings.unit')}</legend>
        <div className="segmented">
          {(['kg', 'lb'] as const).map((u) => (
            <button key={u} className={u === unit ? 'selected' : undefined} onClick={() => setUnit(u)}>
              {u}
            </button>
          ))}
        </div>
      </fieldset>

      <BackupSection />

      <section>
        <h3>{t('settings.storage')}</h3>
        {persistent ? (
          <p className="muted">{t('settings.storagePersistent')}</p>
        ) : (
          <>
            <p className="muted">{t('settings.storageNotPersistent')}</p>
            {persistent === false && (
              <button
                className="button"
                onClick={() => void navigator.storage.persist().then(setPersistent)}
              >
                {t('settings.storageRequest')}
              </button>
            )}
          </>
        )}
      </section>

      {!isInstalled() && (
        <section>
          <h3>{t('settings.install')}</h3>
          <p className="muted">{t('settings.installHint')}</p>
        </section>
      )}

      <p className="muted small center">{t('settings.version', { version: __APP_VERSION__ })}</p>
    </div>
  )
}
