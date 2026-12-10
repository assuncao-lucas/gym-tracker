import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePrefs } from './prefsContext'
import { RestTimerContext, useRestTimer, type RestTimer } from './restTimerContext'

const STORAGE_KEY = 'gym-tracker.rest'

function loadRest(): { endAt: number; duration: number } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { endAt: number; duration: number } | null
    return saved && saved.endAt > Date.now() ? saved : null
  } catch {
    return null
  }
}

/**
 * The rest countdown between sets. It keeps the end time (not a counter), so it stays right
 * when the app is closed and reopened. The end is announced with three beeps, scheduled in
 * advance on an audio context unlocked by the tap that started the rest (iOS allows sound only
 * after a tap), plus a vibration where the phone supports it (not iPhone).
 */
export function RestTimerProvider({ children }: { children: ReactNode }) {
  const { restSeconds } = usePrefs()
  const [rest, setRest] = useState(loadRest)
  const audio = useRef<AudioContext | null>(null)
  const beeps = useRef<OscillatorNode[]>([])

  const schedule = useCallback((endAt: number | null) => {
    for (const o of beeps.current) o.stop()
    beeps.current = []
    const ctx = audio.current
    if (!ctx || endAt === null) return
    const at = ctx.currentTime + Math.max(0, (endAt - Date.now()) / 1000)
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = i === 2 ? 1320 : 880
      gain.gain.setValueAtTime(0.0001, at + i * 0.3)
      gain.gain.exponentialRampToValueAtTime(0.3, at + i * 0.3 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + i * 0.3 + 0.2)
      osc.connect(gain).connect(ctx.destination)
      osc.start(at + i * 0.3)
      osc.stop(at + i * 0.3 + 0.22)
      beeps.current.push(osc)
    }
  }, [])

  const update = useCallback(
    (next: { endAt: number; duration: number } | null) => {
      if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      else localStorage.removeItem(STORAGE_KEY)
      setRest(next)
      schedule(next?.endAt ?? null)
    },
    [schedule],
  )

  const timer = useMemo<RestTimer>(
    () => ({
      endAt: rest?.endAt ?? null,
      duration: rest?.duration ?? restSeconds,
      start(seconds = restSeconds) {
        try {
          audio.current ??= new AudioContext()
          void audio.current.resume()
        } catch {
          // no sound available: the countdown still works
        }
        update({ endAt: Date.now() + seconds * 1000, duration: seconds })
      },
      add(seconds) {
        if (!rest) return
        const endAt = Math.max(Date.now() + 1000, rest.endAt + seconds * 1000)
        update({ endAt, duration: Math.max(rest.duration + seconds, 1) })
      },
      stop: () => update(null),
    }),
    [rest, restSeconds, update],
  )

  return <RestTimerContext.Provider value={timer}>{children}</RestTimerContext.Provider>
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** The countdown bar above the tab bar while resting. */
export function RestTimerBar() {
  const { t } = usePrefs()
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
    // Browsers refuse vibration before the user has tapped the page (e.g. right after reopening).
    if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.([200, 100, 200])
    const hide = setTimeout(stop, 5000)
    return () => clearTimeout(hide)
  }, [finished, stop])

  if (endAt === null) return null
  const remaining = endAt - now
  const fraction = Math.min(1, Math.max(0, remaining / (timer.duration * 1000)))

  return (
    <div className={finished ? 'rest-bar finished' : 'rest-bar'} role="timer" aria-live={finished ? 'assertive' : 'off'}>
      <div className="rest-progress" style={{ transform: `scaleX(${fraction})` }} />
      <div className="rest-content">
        <span className="rest-label">{finished ? t('rest.done') : t('rest.label')}</span>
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
