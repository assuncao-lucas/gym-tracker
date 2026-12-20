import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AccountProvider } from './account.tsx'
import App from './App.tsx'
import './index.css'
import { PrefsProvider } from './prefs.tsx'
import { RestTimerProvider } from './restTimer.tsx'
import { SyncProvider } from './sync.tsx'
import { SESSION_KEY } from './data/supabase.ts'
import { restorePrefsFromSession } from './domain/syncedPrefs.ts'
import { PrefsSync } from './prefsSync.tsx'
import { OtherAccountPrompt } from './ui/AccountData.tsx'
import { registerSW } from 'virtual:pwa-register'
import { connectUpdates, markUpdateReady } from './update'
import './install' // catches Chrome's install prompt, which fires early
import { logUncaughtErrors } from './errorLog'
import { CrashBoundary } from './ui/CrashBoundary'
import { installViewportHeal } from './viewportHeal'

logUncaughtErrors()

// Ask the browser not to evict our data. Safari grants this to apps installed on the home screen.
void navigator.storage?.persist?.()

// the iPhone's keyboard may leave the screen short, the bottom bars mid-screen (see viewportHeal.ts)
installViewportHeal()

// A new version downloads in the background and waits until the person taps Update (see update.ts).
const activateWaiting = registerSW({
  onNeedRefresh: markUpdateReady,
  onRegisteredSW(_url, registration) {
    if (registration) connectUpdates(registration, () => activateWaiting(true))
  },
})

// the account's settings, if this phone's were lost or are older (before the first screen)
restorePrefsFromSession(localStorage, SESSION_KEY)

// it did start: no need for index.html's way out
document.getElementById('stuck')?.remove()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashBoundary where="app" whole>
      <PrefsProvider>
        <AccountProvider>
          <SyncProvider>
            <RestTimerProvider>
              <App />
              <PrefsSync />
              <OtherAccountPrompt />
            </RestTimerProvider>
          </SyncProvider>
        </AccountProvider>
      </PrefsProvider>
    </CrashBoundary>
  </StrictMode>,
)
