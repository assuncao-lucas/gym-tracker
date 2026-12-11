import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePrefs } from './prefsContext'
import { RestTimerContext, useRestTimer, type RestTimer } from './restTimerContext'
import { ringBell, unlockAudio, watchAudio } from './bell'
import { Cat } from './ui/Cat'

const STORAGE_KEY = 'gym-tracker.rest'

function loadRest(): { endAt: number; duration: number } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { endAt: number; duration: number } | null
    return saved && saved.endAt > Date.now() ? saved : null
  } catch {
    return null
  }
}

/** Keeps the screen on while resting: a locked phone freezes the app, so the bell could not ring. */
function useWakeLock(active: boolean) {
  const lock = useRef<WakeLockSentinel | null>(null)
  const request = useCallback(() => {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || lock.current) return
    navigator.wakeLock
      .request('screen')
      .then((l) => {
        lock.current = l
        l.addEventListener('release', () => {
          if (lock.current === l) lock.current = null
        })
      })
      .catch(() => {
        // refused (low battery, unsupported): the timer still works while the screen is on
      })
  }, [])
  useEffect(() => {
    if (!active) {
      void lock.current?.release()
      lock.current = null
      return
    }
    request()
    // The lock is dropped when the app is hidden; take it again on return.
    const onVisible = () => request()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [active, request])
  return request
}

/**
 * The rest countdown between sets. It keeps the end time (not a counter), so it stays right
 * when the app is closed and reopened. The tap that starts the rest unlocks sound (see bell.ts)
 * and keeps the screen on; the bar rings the bell when the rest is over.
 */
export function RestTimerProvider({ children }: { children: ReactNode }) {
  const { restSeconds } = usePrefs()
  const [rest, setRest] = useState(loadRest)
  const keepAwake = useWakeLock(rest !== null)
  useEffect(watchAudio, [])

  const update = useCallback((next: { endAt: number; duration: number } | null) => {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    else localStorage.removeItem(STORAGE_KEY)
    setRest(next)
  }, [])

  const timer = useMemo<RestTimer>(
    () => ({
      endAt: rest?.endAt ?? null,
      duration: rest?.duration ?? restSeconds,
      start(seconds = restSeconds) {
        unlockAudio()
        keepAwake()
        update({ endAt: Date.now() + seconds * 1000, duration: seconds })
      },
      add(seconds) {
        if (!rest) return
        const endAt = Math.max(Date.now() + 1000, rest.endAt + seconds * 1000)
        update({ endAt, duration: Math.max(rest.duration + seconds, 1) })
      },
      stop: () => update(null),
    }),
    [rest, restSeconds, update, keepAwake],
  )

  return <RestTimerContext.Provider value={timer}>{children}</RestTimerContext.Provider>
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** The countdown bar above the tab bar while resting. */
export function RestTimerBar() {
  const { t, cat } = usePrefs()
  const timer = useRestTimer()
  const [now, setNow] = useState(() => Date.now())
  const { endAt, stop } = timer

  useEffect(() => {
    if (endAt === null) return
    const tick = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(tick)
  }, [endAt])

  const finished = endAt !== null && now >= endAt
  useEffect(() => {
    if (!finished) return
    // Not when coming back long after the end (the app was in the background): that bell is stale.
    if (endAt !== null && Date.now() - endAt < 3000) ringBell()
    // Browsers refuse vibration before the user has tapped the page (e.g. right after reopening).
    if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.([200, 100, 200])
    // Long enough to watch the cat do three reps.
    const hide = setTimeout(stop, 5000)
    return () => clearTimeout(hide)
  }, [finished, stop, endAt])

  if (endAt === null) return null
  const remaining = endAt - now
  const fraction = Math.min(1, Math.max(0, remaining / (timer.duration * 1000)))

  return (
    <div className={finished ? 'rest-bar finished' : 'rest-bar'} role="timer" aria-live={finished ? 'assertive' : 'off'}>
      <div className="rest-progress" style={{ transform: `scaleX(${fraction})` }} />
      <div className="rest-content">
        <Cat cat={cat} pose={finished ? 'lift' : 'sleep'} className={finished ? 'rest-cat awake' : 'rest-cat'} />
        <span className={finished ? 'rest-label' : 'rest-label visually-hidden'}>{finished ? t('rest.done') : t('rest.label')}</span>
        {!finished && <span className="rest-spacer" />}
        <span className="rest-clock">{formatClock(remaining)}</span>
        {!finished && (
          <>
            <button className="button small" onClick={() => timer.add(-15)} aria-label={t('rest.minus')}>
              −15
            </button>
            <button className="button small" onClick={() => timer.add(15)} aria-label={t('rest.plus')}>
              +15
            </button>
          </>
        )}
        <button className="icon-button" onClick={stop} aria-label={t('rest.skip')}>
          ✕
        </button>
      </div>
    </div>
  )
}
