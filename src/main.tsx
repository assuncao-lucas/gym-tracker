import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AccountProvider } from './account.tsx'
import App from './App.tsx'
import './index.css'
import { PrefsProvider } from './prefs.tsx'
import { RestTimerProvider } from './restTimer.tsx'
import { SyncProvider } from './sync.tsx'
import { PrefsSync } from './prefsSync.tsx'
import { OtherAccountPrompt } from './ui/AccountData.tsx'
import { registerSW } from 'virtual:pwa-register'
import { connectUpdates, markUpdateReady } from './update'
import './install' // catches Chrome's install prompt, which fires early
import { installViewportHeal } from './viewportHeal'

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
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
  </StrictMode>,
)
