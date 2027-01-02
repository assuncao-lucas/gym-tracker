import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePrefs } from './prefsContext'
import { RestTimerContext, useRestTimer, type RecordCelebration, type RestTimer } from './restTimerContext'
import { playCelebration, playSnack, ringBell, unlockAudio, watchAudio } from './bell'
import { Burst } from './ui/Burst'
import { SNACK } from './ui/snack'
import { Cat } from './ui/Cat'
import { ChevronIcon, CloseIcon } from './ui/icons'
import { useWorkoutHelpOpen } from './ui/workoutHelp'
import { useLiveQuery } from 'dexie-react-hooks'
import { repo } from './data/instance'
import { useAccount } from './accountContext'
import { clearRestNotices, currentLeadMs, LEAD_MAX_MS, pickPhrase, refreshRestPush, saveWeeklyReminder, screenCancelDelay, setRestAlarm } from './restPush'

const STORAGE_KEY = 'gym-tracker.rest'
/** The workout whose cat panel is open (it starts minimized, to the workout line). */
const OPEN_KEY = 'gym-tracker.catOpenIn'
/** The workout whose first rest has opened the panel already (it does so once). */
const OPENED_KEY = 'gym-tracker.catOpenedIn'
/** When the rest is over, the cat gets up and picks its dumbbells up from the floor in this time. */
const PICK_UP_SECONDS = 1.2
/** A record's celebration: the cat eats its treat (falling this soon) and is happy, then sleeps on. */
const RECORD_SNACK_AT = 0.5
const RECORD_SECONDS = RECORD_SNACK_AT + SNACK.happy + SNACK.happyFor + 0.2
const CONFETTI = ['#f5b301', '#e8590c', '#ff6b9a', '#4c8dff', '#3cc38a', '#ffd43b']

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
  const { restSeconds, t } = usePrefs()
  const { user } = useAccount()
  const [rest, setRest] = useState(loadRest)
  const [record, setRecord] = useState<RecordCelebration | null>(null)
  const recordTimeout = useRef<ReturnType<typeof setTimeout>>(undefined)
  const keepAwake = useWakeLock(rest !== null)
  useEffect(watchAudio, [])
  // browsers renew a push subscription now and then: save it again once the account is known
  const userId = user?.id
  useEffect(() => {
    if (userId) void refreshRestPush()
  }, [userId])
  // the weekly reminder to train, in the app's language (sent by the server, see restPush.ts)
  useEffect(() => {
    void saveWeeklyReminder({ title: t('remind.title'), body: t('remind.body') })
  }, [t])

  // opening the app, or coming back to it, clears the notices of rests already over; so does one
  // that arrives with the app on screen (it was too late to call it off: see push-sw.js)
  useEffect(() => {
    const clear = () => {
      if (document.visibilityState === 'visible') void clearRestNotices()
    }
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'rest-push') return
      clear()
      setTimeout(clear, 1500) // again, in case the phone listed it only after
    }
    clear()
    document.addEventListener('visibilitychange', clear)
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => {
      document.removeEventListener('visibilitychange', clear)
      navigator.serviceWorker?.removeEventListener('message', onMessage)
    }
  }, [])

  // The alarm in other apps (restPush.ts) follows the rest: set on start and ±15 s, cleared at its
  // end. On screen near the end, the bell rings here, so the push is called off; leaving the app
  // after that, before the end, sets it again.
  const alarmSet = useRef(false)
  useEffect(() => {
    if (!rest) {
      if (alarmSet.current) setRestAlarm(null)
      alarmSet.current = false
      return
    }
    const { endAt } = rest
    // a phrase picked for each rest, so the notice does not always say the same
    const text = { title: t('push.restTitle'), body: pickPhrase(t('push.restBodies')) }
    setRestAlarm(endAt, text)
    alarmSet.current = true
    let calledOff = false
    let lead: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      const visible = document.visibilityState === 'visible'
      // how early depends on the network, so it is looked at again as the end comes closer
      const wait = screenCancelDelay(endAt, Date.now(), currentLeadMs())
      const near = wait === 0
      clearTimeout(lead)
      if (!near) lead = setTimeout(check, Math.min(wait, Math.max(1000, screenCancelDelay(endAt, Date.now(), LEAD_MAX_MS))))
      if (visible && near && !calledOff && Date.now() < endAt + 1000) {
        setRestAlarm(null)
        calledOff = true
      } else if (!visible && calledOff && Date.now() < endAt) {
        setRestAlarm(endAt, text)
        calledOff = false
      }
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(lead)
      document.removeEventListener('visibilitychange', check)
    }
  }, [rest, t])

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
      record,
      celebrate(next) {
        clearTimeout(recordTimeout.current)
        setRecord(next)
        recordTimeout.current = setTimeout(() => setRecord(null), RECORD_SECONDS * 1000)
      },
      dismissRecord() {
        clearTimeout(recordTimeout.current)
        setRecord(null)
      },
    }),
    [rest, restSeconds, update, keepAwake, record],
  )

  return <RestTimerContext.Provider value={timer}>{children}</RestTimerContext.Provider>
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * The panel above the tab bar. During a workout, on its screen, it is always there: the workout's
 * time and Rest. With the cat on, the cat lifts in it between rests and sleeps while resting, then
 * gets up in the same spot when the rest is over, picks its dumbbells up and lifts; minimized (for
 * the rest of the workout, until brought back) or with the cat off, it is a compact line. A record
 * set is celebrated in it too.
 */
export function RestTimerBar({ onWorkoutTab }: { onWorkoutTab: boolean }) {
  const { t, cat, catStage } = usePrefs()
  const timer = useRestTimer()
  const [now, setNow] = useState(() => Date.now())
  const { endAt, stop, record } = timer
  const workout = useLiveQuery(() => repo.activeWorkout(), [])
  const [bursts, setBursts] = useState<{ key: string; list: { at: number; x: number; y: number; count?: number }[] }>()
  // during a workout, on its screen, the bar is always there: the workout's time and Rest
  const docked = onWorkoutTab && workout !== undefined
  // With the cat on, each workout starts with the panel minimized to its line; the first rest (after
  // a set, or started by hand) opens it, and it stays as it is from then on, minimized or opened
  // only by hand (🐱).
  const catOn = catStage === 'on'
  const [openIn, setOpenIn] = useState(() => localStorage.getItem(OPEN_KEY))
  const [openedIn, setOpenedIn] = useState(() => localStorage.getItem(OPENED_KEY))
  const minimized = catOn && !!workout && openIn !== workout.id
  // the workout's how-to card is open: the panel stays folded meanwhile, whatever the setting
  const helpOpen = useWorkoutHelpOpen()
  const minimize = (on: boolean) => setOpenIn(!on && workout ? workout.id : null)
  // the workout's first rest opens the panel, once (noticed as the rest starts)
  const [restSeen, setRestSeen] = useState(endAt)
  if (endAt !== restSeen) {
    setRestSeen(endAt)
    if (endAt !== null && workout && openedIn !== workout.id) {
      setOpenedIn(workout.id)
      setOpenIn(workout.id)
    }
  }
  // kept across reopening the app
  useEffect(() => {
    if (openIn) localStorage.setItem(OPEN_KEY, openIn)
    else localStorage.removeItem(OPEN_KEY)
    if (openedIn) localStorage.setItem(OPENED_KEY, openedIn)
  }, [openIn, openedIn])

  useEffect(() => {
    if (endAt === null && !docked) return
    // the countdown needs a fast tick; the workout's minutes only a slow one
    const tick = setInterval(() => setNow(Date.now()), endAt === null ? 15000 : 250)
    return () => clearInterval(tick)
  }, [endAt, docked])

  const finished = endAt !== null && now >= endAt
  useEffect(() => {
    if (!finished) return
    // Not when coming back long after the end (the app was in the background): that bell is stale.
    if (endAt !== null && Date.now() - endAt < 3000) ringBell()
    // Browsers refuse vibration before the user has tapped the page (e.g. right after reopening).
    if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.([200, 100, 200])
    // Long enough to see the cat pick its dumbbells up and press them a couple of times.
    const hide = setTimeout(stop, 5000)
    return () => clearTimeout(hide)
  }, [finished, stop, endAt])

  const withCat = catOn && !minimized && !helpOpen
  // the cat panel folds down to the line (⌄ 🐱), and opens up again (⌃ 🐱)
  const toggle = catOn && workout && !helpOpen && (
    <button
      className="button small panel-toggle"
      onClick={() => minimize(withCat)}
      aria-expanded={withCat}
      aria-label={t(withCat ? 'rest.minimize' : 'rest.maximize')}
      title={t(withCat ? 'rest.minimize' : 'rest.maximize')}
    >
      <ChevronIcon open={!withCat} />
      <span aria-hidden="true">🐱</span>
    </button>
  )

  // A record: a boom and confetti out of the cat (or the panel, without it), then the treat's crunches.
  useEffect(() => {
    if (!record) return
    const boom = setTimeout(() => {
      const box = (document.querySelector('.rest-bar .panel-cat') ?? document.querySelector('.rest-bar'))?.getBoundingClientRect()
      if (box) setBursts({ key: record.id, list: [{ at: 0, x: box.left + box.width / 2, y: box.top + box.height / 2, count: 70 }] })
      playCelebration()
    }, 80)
    const snack = withCat ? setTimeout(() => playSnack(SNACK.gulp - SNACK.eaten), (RECORD_SNACK_AT + SNACK.eaten) * 1000) : undefined
    return () => {
      clearTimeout(boom)
      clearTimeout(snack)
    }
  }, [record, withCat])
  const confetti = bursts && record && bursts.key === record.id && <Burst key={bursts.key} bursts={bursts.list} colors={CONFETTI} />
  const recordInfo = record && (
    <>
      <span className="rest-label record-label">★ {t('summary.recordNote')}</span>
      <span className="record-detail">
        {record.exercise} · {record.lift}
      </span>
    </>
  )
  const recordCat = record && withCat && (
    <Cat key={`record-${record.id}`} cat={cat} pose="lift" once plates={2} snackAt={RECORD_SNACK_AT} className="panel-cat" />
  )

  // celebrating a record with no rest running: the panel shows just for it
  if (endAt === null && record) {
    return (
      <div className={withCat ? 'rest-bar panel celebrating' : 'rest-bar compact celebrating'} role="status">
        {confetti}
        <div className="rest-content">
          {recordCat}
          <div className="panel-info">{recordInfo}</div>
          <button className="icon-button panel-close" onClick={timer.dismissRecord} aria-label={t('common.close')}>
            <CloseIcon />
          </button>
        </div>
      </div>
    )
  }

  if (endAt === null) {
    if (!docked || !workout) return null
    const minutes = Math.max(0, Math.floor((now - workout.startedAt) / 60000))
    const withPanel = withCat
    const rest = (
      <button className="button small" onClick={() => timer.start()} aria-label={t('rest.startManual')}>
        ⏱ {t('rest.label')}
      </button>
    )
    return (
      <div className={withPanel ? 'rest-bar panel idle' : 'rest-bar compact workout-bar'}>
        <div className="rest-content">
          {withPanel && <Cat cat={cat} pose="lift" plates={1} className="panel-cat" />}
          <div className="panel-info">
            {/* with the cat: the buttons in a row above the line, so it keeps its width */}
            {withPanel && (
              <div className="panel-steps panel-actions">
                {rest}
                {toggle}
              </div>
            )}
            <span className="rest-label">{t('workout.elapsed', { min: minutes })}</span>
          </div>
          {!withPanel && rest}
          {!withPanel && toggle}
        </div>
      </div>
    )
  }

  const remaining = endAt - now
  const fraction = Math.min(1, Math.max(0, remaining / (timer.duration * 1000)))
  const classes = ['rest-bar', withCat ? 'panel' : 'compact', finished ? 'finished' : '', record ? 'celebrating' : ''].filter(Boolean).join(' ')

  return (
    <div className={classes} role="timer" aria-live={finished ? 'assertive' : 'off'}>
        {confetti}
        <div className="rest-progress" style={{ transform: `scaleX(${fraction})` }} />
        {/* without the cat the countdown fills the line: the record gets a line of its own above it */}
        {!withCat && recordInfo && <div className="record-line">{recordInfo}</div>}
        <div className="rest-content">
          {/* asleep while resting; when it is over it gets up and lifts in the same spot (a new
              drawing, keyed, so its animations start from 0 instead of the sleeping one's clock) */}
          {/* a record is celebrated first: the cat stays up with its extra plates and a treat */}
          {recordCat}
          {withCat && !recordCat && <Cat key={finished ? 'awake' : 'asleep'} cat={cat} pose={finished ? 'lift' : 'sleep'} pickUp={finished ? PICK_UP_SECONDS : undefined} plates={finished ? 1 : 0} className="panel-cat" />}
          <div className="panel-info">
            {(withCat && recordInfo) || <span className="rest-label">{finished ? t('rest.done') : t('rest.label')}</span>}
            <span className="rest-clock">{formatClock(remaining)}</span>
            {!finished && (
              <div className="panel-steps">
                <button className="button small" onClick={() => timer.add(-15)} aria-label={t('rest.minus')}>
                  −15
                </button>
                <button className="button small" onClick={() => timer.add(15)} aria-label={t('rest.plus')}>
                  +15
                </button>
              </div>
            )}
          </div>
          {/* minimize or bring the cat back, beside the ✕ that skips the rest */}
          <div className="panel-corner">
            {toggle}
            <button className="icon-button panel-close" onClick={stop} aria-label={t('rest.skip')}>
              <CloseIcon />
            </button>
          </div>
        </div>
      </div>
  )
}
