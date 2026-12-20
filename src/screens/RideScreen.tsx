import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { repo } from '../data/instance'
import { askConfirm } from '../dialog'
import { GAP_MS, rideAverageKmh, rideElapsedMs } from '../domain/ride'
import { usePrefs } from '../prefsContext'
import { discardRide, finishRide, pauseRide, resumeRide, retryGps, setLocked, startRide, type RideState } from '../rideTracker'
import { BikeCat } from '../ui/Cat'
import { Sheet } from '../ui/common'
import { rideClock } from '../ui/rideClock'

const PROTECT_KEY = 'gym-tracker.rideProtect'
/** How long the button is held to unlock the screen (the fill in .ride-hold takes as long). */
const UNLOCK_MS = 1500
/** The countdown before the screen locks by itself, in seconds. */
const LOCK_AFTER_S = 5
/** How long the locked screen stays bright, from locking or a touch; then it dims. */
const BRIGHT_MS = 8000

/** Before a ride: how the phone is carried, and Start. */
export function RideStart({ onClose }: { onClose(): void }) {
  const { t, cat } = usePrefs()
  const [protect, setProtect] = useState(() => localStorage.getItem(PROTECT_KEY) !== '0')
  return (
    <Sheet title={t('ride.title')} onClose={onClose}>
      <div className="ride-start">
        <BikeCat cat={cat} paused className="ride-cat" />
        <label className="checkbox setting-check">
          <input
            type="checkbox"
            checked={protect}
            onChange={(e) => {
              setProtect(e.target.checked)
              localStorage.setItem(PROTECT_KEY, e.target.checked ? '1' : '0')
            }}
          />
          {t('ride.protect')}
        </label>
        <p className="muted small">{t('ride.protectHint')}</p>
        <p className="muted small">{t('ride.gpsHint')}</p>
        <button
          className="button primary large"
          onClick={() => {
            void startRide(protect)
            onClose()
          }}
        >
          {t('ride.start')}
        </button>
      </div>
    </Sheet>
  )
}

/** The ride in progress, in the Workout tab. */
export function RideScreen({ state, onFinished }: { state: RideState; onFinished(rideId: string): void }) {
  const { t, num, cat } = usePrefs()
  const { ride } = state
  const paused = ride.pausedAt !== undefined
  const workoutOpen = useLiveQuery(async () => (await repo.activeWorkout()) !== undefined, [], false)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (paused) return
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [paused])

  const measuring = state.lastFixAt !== undefined && now - state.lastFixAt < GAP_MS
  const gps = state.denied ? 'denied' : measuring ? 'good' : ride.track.some((s) => s.length > 0) ? 'lost' : 'searching'
  const gpsText = { denied: 'ride.gpsDenied', good: 'ride.gpsGood', lost: 'ride.gpsLost', searching: 'ride.gpsSearching' } as const
  const km = num(ride.distanceM / 1000, 2)
  const time = rideClock(rideElapsedMs(ride, now))

  const finish = async () => {
    if (ride.distanceM === 0) {
      if (await askConfirm(t('ride.confirmEmpty'), { confirmLabel: t('common.discard') })) await discardRide()
      return
    }
    if (!(await askConfirm(t('ride.confirmFinish'), { confirmLabel: t('ride.finish') }))) return
    const id = await finishRide()
    if (id) onFinished(id)
  }

  if (state.locked) return <LockedRide km={km} time={time} gps={t(gpsText[gps])} />
  const locking = state.locking && !paused && gps !== 'denied'
  return (
    <div className="ride">
      {locking && <LockNotice ready={measuring} />}
      <BikeCat cat={cat} paused={paused} className="ride-cat" />
      <p className="ride-distance">
        {km} <small>km</small>
      </p>
      <dl className="summary-stats ride-stats">
        <div>
          <dt>{t('ride.time')}</dt>
          <dd>{time}</dd>
        </div>
        <div>
          <dt>{t('ride.now')}</dt>
          <dd>
            {measuring && !paused && state.speed !== undefined ? num(state.speed * 3.6, 1) : '–'} <span className="summary-unit">km/h</span>
          </dd>
        </div>
        <div>
          <dt>{t('ride.average')}</dt>
          <dd>
            {ride.movingMs > 0 ? num(rideAverageKmh(ride), 1) : '–'} <span className="summary-unit">km/h</span>
          </dd>
        </div>
      </dl>
      <p className={paused ? 'ride-gps' : `ride-gps ${gps}`} role="status">
        {paused ? t('ride.paused') : t(gpsText[gps])}
      </p>
      {gps === 'denied' && !paused && (
        <button className="button" onClick={retryGps}>
          {t('ride.retry')}
        </button>
      )}
      <div className="button-row">
        <button className={paused ? 'button primary' : 'button'} onClick={() => void (paused ? resumeRide() : pauseRide())}>
          {t(paused ? 'ride.resume' : 'ride.pause')}
        </button>
        <button className={paused ? 'button' : 'button primary'} onClick={() => void finish()}>
          {t('ride.finish')}
        </button>
      </div>
      {!paused && !locking && (
        <button className="link-button" onClick={() => setLocked(true)}>
          {t('ride.protect')}
        </button>
      )}
      {workoutOpen && <p className="muted small center">{t('ride.workoutWaiting')}</p>}
    </div>
  )
}

/**
 * Says the screen is about to lock, so it does not just go black: first waits for the GPS (and for
 * the phone to ask for the location), then counts down.
 */
function LockNotice({ ready }: { ready: boolean }) {
  const { t } = usePrefs()
  const [left, setLeft] = useState(LOCK_AFTER_S)
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => (left > 1 ? setLeft(left - 1) : setLocked(true)), 1000)
    return () => clearTimeout(timer)
  }, [ready, left])
  return (
    <div className="ride-lock-notice">
      <p role="status">{ready ? t('ride.lockIn', { seconds: left }) : t('ride.lockWaiting')}</p>
      <div className="button-row">
        <button className="button small" onClick={() => setLocked(false)}>
          {t('ride.lockCancel')}
        </button>
        <button className="button small" onClick={() => setLocked(true)}>
          {t('ride.lockNow')}
        </button>
      </div>
    </div>
  )
}

/**
 * Over the whole app, on black (an iPhone's screen spends less on it): the cat still pedals, but only
 * a long hold does anything. It dims after a moment; a touch brightens it, showing how to unlock.
 */
function LockedRide({ km, time, gps }: { km: string; time: string; gps: string }) {
  const { t, cat } = usePrefs()
  const [bright, setBright] = useState(true)
  const [touches, setTouches] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setBright(false), BRIGHT_MS)
    return () => clearTimeout(timer)
  }, [touches])
  const [holding, setHolding] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const release = () => {
    clearTimeout(timer.current)
    setHolding(false)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return createPortal(
    <div
      className={bright ? 'ride-locked' : 'ride-locked dim'}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={() => {
        setBright(true)
        setTouches((n) => n + 1)
      }}
    >
      <p className="ride-locked-title">🔒 {t('ride.locked')}</p>
      <BikeCat cat={cat} className="ride-cat" />
      <p className="ride-distance">
        {km} <small>km</small>
      </p>
      <p>{time}</p>
      <p className="small">{gps}</p>
      <button
        className={holding ? 'ride-hold holding' : 'ride-hold'}
        onPointerDown={() => {
          setHolding(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setLocked(false), UNLOCK_MS)
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
      >
        <span>{t('ride.unlock')}</span>
      </button>
    </div>,
    document.body,
  )
}
