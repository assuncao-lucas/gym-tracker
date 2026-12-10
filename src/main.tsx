import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { PrefsProvider } from './prefs.tsx'
import { RestTimerProvider } from './restTimer.tsx'

// Ask the browser not to evict our data. Safari grants this to apps installed on the home screen.
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrefsProvider>
      <RestTimerProvider>
        <App />
      </RestTimerProvider>
    </PrefsProvider>
  </StrictMode>,
)
