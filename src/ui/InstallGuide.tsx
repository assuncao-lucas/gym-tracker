import { useState } from 'react'
import type { MessageKey } from '../i18n/en'
import { detectDevice, hideInstallNotice, installNoticeHidden, isInstalled, promptInstall, useCanPromptInstall, type Browser } from '../install'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'

type Guide = { browser: Browser; title: MessageKey; steps: MessageKey[] }

const GUIDES: Record<'ios' | 'android', Guide[]> = {
  ios: [
    { browser: 'safari', title: 'install.ios.safari', steps: ['install.ios.safari1', 'install.ios.safari2', 'install.ios.safari3'] },
    { browser: 'chrome', title: 'install.ios.others', steps: ['install.ios.others1', 'install.ios.others2', 'install.ios.others3'] },
  ],
  android: [
    { browser: 'chrome', title: 'install.android.chrome', steps: ['install.android.chrome1', 'install.android.chrome2', 'install.android.chrome3'] },
    { browser: 'samsung', title: 'install.android.samsung', steps: ['install.android.samsung1', 'install.android.samsung2'] },
    { browser: 'firefox', title: 'install.android.firefox', steps: ['install.android.firefox1', 'install.android.firefox2'] },
  ],
}

/** On iPhone, Chrome, Edge and Firefox share one set of steps. */
function matches(guide: Guide, platform: 'ios' | 'android', browser: Browser): boolean {
  if (platform === 'ios' && guide.browser === 'chrome') return browser === 'chrome' || browser === 'edge' || browser === 'firefox'
  return guide.browser === browser
}

/** How to put Pump on the home screen, for iPhone and Android, starting with this phone's browser. */
export function InstallSheet({ onClose }: { onClose(): void }) {
  const { t } = usePrefs()
  const device = detectDevice()
  const [platform, setPlatform] = useState<'ios' | 'android'>(device.platform === 'android' ? 'android' : 'ios')
  const canPrompt = useCanPromptInstall()
  const here = device.platform === platform
  const guides = [...GUIDES[platform]].sort((a, b) => Number(here && matches(b, platform, device.browser)) - Number(here && matches(a, platform, device.browser)))

  return (
    <Sheet title={t('install.title')} onClose={onClose}>
      <p className="install-intro">{t('install.intro')}</p>
      {device.platform === 'other' && <p className="muted small">{t('install.onComputer', { url: location.origin + location.pathname })}</p>}

      {canPrompt && (
        <button
          className="button primary large"
          onClick={async () => {
            if (await promptInstall()) onClose()
          }}
        >
          {t('install.now')}
        </button>
      )}

      <div className="segmented install-platforms" role="tablist">
        {(['ios', 'android'] as const).map((p) => (
          <button key={p} role="tab" className={p === platform ? 'selected' : undefined} aria-selected={p === platform} onClick={() => setPlatform(p)}>
            {t(`install.${p}`)}
          </button>
        ))}
      </div>

      {guides.map((g) => {
        const current = here && matches(g, platform, device.browser)
        return (
          <section key={g.title} className={current ? 'install-guide current' : 'install-guide'}>
            <h3>
              {t(g.title)}
              {current && <span className="install-badge">{t('install.yourBrowser')}</span>}
            </h3>
            <ol>
              {g.steps.map((s) => (
                <li key={s}>{t(s)}</li>
              ))}
            </ol>
          </section>
        )
      })}
      <p className="muted small">{t(platform === 'ios' ? 'install.ios.note' : 'install.android.other')}</p>
      {platform === 'ios' && <p className="notice-text small">{t('install.ios.data')}</p>}

      <button className="button large" onClick={onClose}>
        {t('common.close')}
      </button>
    </Sheet>
  )
}

/** The start-screen invitation to install, for phones still using the browser tab; it can be hidden for good. */
export function InstallNotice() {
  const { t } = usePrefs()
  const [hidden, setHidden] = useState(() => isInstalled() || installNoticeHidden() || detectDevice().platform === 'other')
  const [open, setOpen] = useState(false)
  if (hidden) return null
  return (
    <>
      <div className="notice install-notice" role="status">
        <p>{t('install.notice')}</p>
        <button className="button small" onClick={() => setOpen(true)}>
          {t('install.howTo')}
        </button>
        <button
          className="icon-button"
          aria-label={t('install.hide')}
          onClick={() => {
            hideInstallNotice()
            setHidden(true)
          }}
        >
          ✕
        </button>
      </div>
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </>
  )
}

/** The Settings entry, for a browser tab: install steps on demand. */
export function InstallSection() {
  const { t } = usePrefs()
  const [open, setOpen] = useState(false)
  if (isInstalled()) return null
  return (
    <section>
      <h3>{t('install.section')}</h3>
      <p className="muted">{t('install.sectionHint')}</p>
      <button className="button" onClick={() => setOpen(true)}>
        {t('install.howTo')}
      </button>
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </section>
  )
}
