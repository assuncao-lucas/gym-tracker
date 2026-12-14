import { useEffect, useState } from 'react'
import { LANGUAGE_LABELS, LANGUAGES, type Language } from '../i18n/translate'

import { REST_OPTIONS, usePrefs } from '../prefsContext'
import { ringBell, unlockAudio } from '../bell'
import { CAT_STAGES, CATS } from '../cats'
import { APPEARANCES, THEMES } from '../theme'
import { Cat } from '../ui/Cat'
import { AccountSection } from '../ui/AccountSection'
import { BackupSection } from '../ui/BackupSection'
import { useStartTour } from '../tourContext'
import { UpdateNotice } from '../ui/UpdateNotice'
import { applyUpdate, checkForUpdate, type CheckResult } from '../update'
import { InstallSection } from '../ui/InstallGuide'
import { PodiumArt } from '../ui/PodiumArt'

export function SettingsScreen() {
  const { t, lang, setLang, unit, setUnit, restSeconds, setRestSeconds, restAuto, setRestAuto, doneToTop, setDoneToTop, theme, setTheme, appearance, setAppearance, cat, setCat, catStage, setCatStage } =
    usePrefs()
  const startTour = useStartTour()
  const [persistent, setPersistent] = useState<boolean>()

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersistent)
  }, [])

  return (
    <div className="settings">
      <UpdateNotice tab="settings" />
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

      <fieldset>
        <legend>{t('settings.theme')}</legend>
        <div className="segmented cat-picker color-picker">
          {THEMES.map((th) => (
            <button key={th} className={th === theme ? 'selected' : undefined} aria-pressed={th === theme} onClick={() => setTheme(th)}>
              <span className="swatch" data-swatch={th} aria-hidden="true" />
              {t(`theme.${th}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t('settings.appearance')}</legend>
        <div className="segmented fit">
          {APPEARANCES.map((a) => (
            <button key={a} className={a === appearance ? 'selected' : undefined} aria-pressed={a === appearance} onClick={() => setAppearance(a)}>
              {t(`appearance.${a}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t('settings.cat')}</legend>
        <div className="segmented cat-picker">
          {CATS.map((c) => (
            <button key={c} className={c === cat ? 'selected' : undefined} aria-pressed={c === cat} onClick={() => setCat(c)}>
              <Cat cat={c} pose="face" className="cat-face" />
              {t(`cat.${c}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t('settings.catStage')}</legend>
        <div className="segmented">
          {CAT_STAGES.map((s) => (
            <button key={s} className={s === catStage ? 'selected' : undefined} aria-pressed={s === catStage} onClick={() => setCatStage(s)}>
              {t(`catStage.${s}`)}
            </button>
          ))}
        </div>
        <p className="muted small">{t(`catStage.${catStage}Hint`)}</p>
      </fieldset>

      <fieldset>
        <legend>{t('settings.rest')}</legend>
        <div className="segmented">
          {REST_OPTIONS.map((s) => (
            <button key={s} className={s === restSeconds ? 'selected' : undefined} aria-pressed={s === restSeconds} onClick={() => setRestSeconds(s)}>
              {s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}
            </button>
          ))}
        </div>
        <label className="checkbox setting-check">
          <input type="checkbox" checked={restAuto} onChange={(e) => setRestAuto(e.target.checked)} />
          {t('settings.restAuto')}
        </label>
        <p className="muted small">{t('settings.restHint')}</p>
        <button
          className="button small"
          onClick={() => {
            unlockAudio()
            ringBell()
          }}
        >
          {t('settings.restTest')}
        </button>
      </fieldset>

      <fieldset>
        <legend>{t('settings.workout')}</legend>
        <label className="checkbox setting-check">
          <input type="checkbox" checked={doneToTop} onChange={(e) => setDoneToTop(e.target.checked)} />
          {t('settings.doneToTop')}
        </label>
        <p className="muted small">{t('settings.doneToTopHint')}</p>
      </fieldset>

      <AccountSection />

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

      <InstallSection />

      <section>
        <h3>{t('settings.help')}</h3>
        <button className="button" onClick={startTour}>
          {t('settings.tour')}
        </button>
      </section>

      <PodiumArt />
      <UpdateCheck />
    </div>
  )
}

/** The version, and a button that looks for a newer one and switches to it straight away. */
function UpdateCheck() {
  const { t } = usePrefs()
  const [state, setState] = useState<'idle' | 'checking' | CheckResult>('idle')
  const check = async () => {
    setState('checking')
    const result = await checkForUpdate()
    setState(result)
    if (result === 'ready') applyUpdate('settings')
  }
  const busy = state === 'checking' || state === 'ready'
  return (
    <div className="update-check">
      <p className="muted small center">{t('settings.version', { version: __APP_VERSION__ })}</p>
      <button className="button small" onClick={() => void check()} disabled={busy}>
        {t(state === 'checking' ? 'update.checking' : state === 'ready' ? 'update.applying' : 'update.check')}
      </button>
      {(state === 'latest' || state === 'offline') && (
        <p className="muted small center" role="status">
          {t(state === 'latest' ? 'update.latest' : 'update.offline')}
        </p>
      )}
    </div>
  )
}
