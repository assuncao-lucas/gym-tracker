import { useEffect, useState } from 'react'
import { LANGUAGE_LABELS, LANGUAGES, type Language } from '../i18n/translate'

import { usePrefs } from '../prefsContext'
import { formatRest, parseRest, REST_OPTIONS } from '../domain/restTime'
import { ringBell, unlockAudio } from '../bell'
import { CAT_STAGES, CATS } from '../cats'
import { APPEARANCES, THEMES } from '../theme'
import { Cat } from '../ui/Cat'
import { AccountSection } from '../ui/AccountSection'
import { clearErrors, readErrors } from '../errorLog'
import { SendErrors } from '../ui/CrashBoundary'
import { TrashLabel } from '../ui/icons'
import { BackupSection } from '../ui/BackupSection'
import { useStartTour } from '../tourContext'
import { UpdateNotice } from '../ui/UpdateNotice'
import { applyUpdate, checkForUpdate, type CheckResult } from '../update'
import { InstallSection } from '../ui/InstallGuide'
import { PodiumArt } from '../ui/PodiumArt'
import { RestPushSetting } from '../ui/RestPushSetting'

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
        <RestChoice value={restSeconds} onChange={setRestSeconds} />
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
        <RestPushSetting />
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

      <RecentErrors />
      <PodiumArt />
      <UpdateCheck />
    </div>
  )
}

/** The errors logged on this phone, to send to the developer; nothing when there are none. */
function RecentErrors() {
  const { t, lang } = usePrefs()
  const [count, setCount] = useState(() => readErrors().length)
  if (count === 0) return null
  return (
    <section>
      <h3>{t('crash.recent')}</h3>
      <p className="muted">{t('crash.recentCount', { count })}</p>
      <div className="button-row">
        <SendErrors lang={lang} className="button" />
        <button
          className="button"
          onClick={() => {
            clearErrors()
            setCount(0)
          }}
        >
          <TrashLabel>{t('common.clear')}</TrashLabel>
        </button>
      </div>
      <p className="muted small">{t('crash.sendHint')}</p>
    </section>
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

/** A rest as it is typed: "45" or "2:30". */
const restText = (seconds: number) => (seconds < 60 ? String(seconds) : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`)

/**
 * The default rest: 30 s to 2 min, or another length typed in (minutes:seconds or seconds, more
 * than zero), saved with its own button.
 */
function RestChoice({ value, onChange }: { value: number; onChange(seconds: number): void }) {
  const { t } = usePrefs()
  const preset = (REST_OPTIONS as readonly number[]).includes(value)
  // the typed length is open while it is the one in use, or after a tap on Other
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(() => (preset ? '' : restText(value)))
  const [error, setError] = useState(false)
  const open = editing || !preset
  const save = () => {
    const seconds = parseRest(text)
    setError(seconds === null)
    if (seconds === null) return
    onChange(seconds)
    setEditing(false)
    setText(restText(seconds))
  }
  return (
    <>
      <div className="segmented">
        {REST_OPTIONS.map((s) => (
          <button
            key={s}
            className={s === value && !editing ? 'selected' : undefined}
            aria-pressed={s === value && !editing}
            onClick={() => {
              setEditing(false)
              setError(false)
              onChange(s)
            }}
          >
            {formatRest(s)}
          </button>
        ))}
        <button className={open ? 'selected' : undefined} aria-pressed={open} onClick={() => setEditing(true)}>
          {preset || editing ? t('settings.restOther') : formatRest(value)}
        </button>
      </div>
      {open && (
        <form
          className="rest-custom"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <label>
            {t('settings.restCustom')}
            <input
              type="text"
              inputMode="numeric"
              placeholder="2:30"
              value={text}
              aria-invalid={error}
              enterKeyHint="done"
              onChange={(e) => {
                setText(e.target.value)
                setError(false)
              }}
            />
          </label>
          <button className="button primary small" type="submit" disabled={!text.trim()}>
            {t('common.save')}
          </button>
          {error && <p className="error small">{t('settings.restInvalid')}</p>}
        </form>
      )}
    </>
  )
}
