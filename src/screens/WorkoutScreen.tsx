import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { headerBottom, useHeaderSlot } from '../ui/headerSlot'
import { repo } from '../data/instance'
import { fromDisplayWeight, toDisplayWeight, WEIGHT_STEP } from '../domain/calc'
import { headlineRecord, markPersonalRecords, personalRecords, recordHints, repsToBeat, summarizeSessions, withSets, type PersonalRecords, type PrKind } from '../domain/progress'
import { isDone, type Exercise, type SetEntry, type Workout, type WorkoutExercise } from '../domain/types'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { useRestTimer } from '../restTimerContext'
import { NumberField } from '../ui/common'
import { ExercisePicker } from '../ui/ExercisePicker'
import { ChevronIcon, DumbbellIcon, LinkIcon, SwapLabel, TrashLabel } from '../ui/icons'
import { Cat } from '../ui/Cat'
import { CheckButton } from '../ui/CheckButton'
import { Prescription } from '../ui/Prescription'
import { WorkoutSummary } from '../ui/WorkoutSummary'
import { playExerciseDone, playTick, unlockAudio } from '../bell'
import { restSecondsAfter, restsAfter, roundDone, roundReady, supersetRounds } from '../domain/superset'
import { askChoice, askConfirm } from '../dialog'
import { blocksOf, doneToTop, exerciseDone, moveBlock, workoutDoneAfter } from '../domain/workoutOrder'
import { useToast } from '../ui/useToast'
import { setWorkoutHelpOpen } from '../ui/workoutHelp'
import { SwapExerciseSheet } from '../ui/SwapExerciseSheet'
import { RoutineCatalog } from '../ui/RoutineCatalog'
import { useRoutineSheets } from '../ui/routineSheets'
import { collapsedSnapshot, loadRoutineFolded, parseCollapsed, saveCollapsed, startRoutineFolded, subscribeCollapsed } from '../ui/collapsed'
import { TodayHeading, TodayRows } from '../ui/TodayRows'
import { useTodayPlan } from '../ui/useTodayPlan'
import { RecordLines, UpArrow } from '../ui/RecordLines'
import { RoutineEditor, type RoutineDraft } from '../ui/RoutineEditor'
import { guardStart } from '../ui/accountGate'
import { useWorkoutName } from '../ui/routineNames'
import { usePastWorkout } from '../ui/pastWorkoutSheets'

export function WorkoutScreen() {
  // undefined while loading, null when there is no workout in progress
  const workout = useLiveQuery(async () => (await repo.activeWorkout()) ?? null, [])
  // the workout just finished, whose summary is showing
  const [finished, setFinished] = useState<string>()
  const { openTab } = useNav()
  if (workout === undefined) return null
  return (
    <>
      {workout === null ? !finished && <NoWorkout /> : <ActiveWorkout workout={workout} onFinished={setFinished} />}
      {finished && (
        <WorkoutSummary
          workoutId={finished}
          celebrate
          onClose={() => {
            setFinished(undefined)
            openTab('history')
          }}
        />
      )}
    </>
  )
}

/** The Workout tab with no workout running: the sleeping cat, a free workout, and the routines to start from. */
function NoWorkout() {
  const prefs = usePrefs()
  const { t } = prefs
  // without an account, only the first one: then it asks for one
  const startRoutine = (id: string) => {
    if (guardStart()) void startRoutineFolded(id, fromDisplayWeight(WEIGHT_STEP[prefs.unit], prefs.unit))
  }
  const hasRoutines = useLiveQuery(async () => (await repo.listRoutines()).length > 0, [], false)
  const past = usePastWorkout()
  return (
    <div className="no-workout">
      {past.sheets}
      <div className="no-workout-head">
        <Cat cat={prefs.cat} pose="sleep" className="no-workout-cat" />
        <p className="no-workout-title">{t('workout.none')}</p>
      </div>
      <div className="start-buttons">
        {/* the routines are further down: this one takes the screen down to them */}
        {hasRoutines && (
          <button
            className="button primary"
            onClick={() => document.querySelector('.routine-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            📋 {t('workout.pickRoutine')}
          </button>
        )}
        <button className="button" onClick={() => guardStart() && void repo.startWorkout()}>
          🏋️ {t('firstSteps.free')}
        </button>
      </div>
      <button className="button past-workout-button" data-tour="past-workout" onClick={() => past.open()}>
        🕘 {t('past.open')}
      </button>
      {/* the catalogue starts with the weekly schedule; today's planned routines come right after it */}
      <RoutineCatalog onStart={startRoutine} beforeRoutines={<PlannedToday onStart={startRoutine} />} />
    </div>
  )
}

/**
 * A reminder of the weekly plan: today's routines, each ticked off once done or with Start; nothing
 * on a free day. As on the start screen, a done one opens its summary and one to do its routine.
 */
function PlannedToday({ onStart }: { onStart(routineId: string): void }) {
  const { t } = usePrefs()
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  const sheets = useRoutineSheets(routines, exerciseById, onStart)
  const [summaryOf, setSummaryOf] = useState<string>()
  const routineNames = useWorkoutName()
  const plan = useTodayPlan(routines, routineNames)
  if (plan.planned === 0) return null
  return (
    <section className="card today-card" aria-label={t('week.today')}>
      <TodayHeading label={t('week.todayTitle')} plan={plan} />
      <TodayRows rows={plan.rows} plan={plan} onStart={onStart} onOpen={sheets.open} onSummary={setSummaryOf} />
      {summaryOf && <WorkoutSummary workoutId={summaryOf} onClose={() => setSummaryOf(undefined)} />}
      {sheets.sheets}
    </section>
  )
}

/** The how-to card was closed (it shows once; the ? in the workout header brings it back). */
const HELP_SEEN_KEY = 'gym-tracker.workoutHelpSeen'
const SCROLL_KEY = 'gym-tracker.workoutScroll'
const NO_EXERCISES: WorkoutExercise[] = []
const NO_SETS: SetEntry[] = []
/** How long a finger rests on an exercise card before it can be dragged. */
const HOLD_MS = 400

/** Where the workout screen was: the exercise at the top of the screen, and how far down it sat. */
interface ScrollAnchor {
  workoutId: string
  id: string
  offset: number
}

function readAnchor(workoutId: string): ScrollAnchor | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SCROLL_KEY) ?? 'null') as ScrollAnchor | null
    return saved?.workoutId === workoutId ? saved : null
  } catch {
    return null
  }
}

/**
 * Coming back to the Workout tab (or reopening the app) returns to where the user was: the same
 * exercise at the same height. Cards grow a little as their history loads, so the place is held
 * for a moment, until the user touches the screen.
 */
function useScrollMemory(workoutId: string, ready: boolean) {
  // set once the screen has been put in place; until then nothing is kept, or the page shrinking
  // from the routines to a workout just started (a scroll event on iPhone) would keep the routines'
  // scroll as the workout's, and the workout would open there instead of at its top
  const restored = useRef(false)
  useEffect(() => {
    let frame = 0
    const save = () => {
      if (!restored.current) return
      for (const el of document.querySelectorAll<HTMLElement>('.exercise-slot')) {
        const top = el.getBoundingClientRect().top
        if (el.getBoundingClientRect().bottom > 80) {
          localStorage.setItem(SCROLL_KEY, JSON.stringify({ workoutId, id: el.dataset.id, offset: top } satisfies Partial<ScrollAnchor>))
          return
        }
      }
    }
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(save)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
    }
  }, [workoutId])

  useLayoutEffect(() => {
    if (restored.current || !ready) return
    restored.current = true
    const anchor = readAnchor(workoutId)
    // a workout just started (nowhere kept yet) opens at its top, held there too: on iPhone the
    // routines' scroll, still running or restored as the page changes, could otherwise win
    const align = anchor
      ? () => {
          const el = document.querySelector(`.exercise-slot[data-id="${anchor.id}"]`)
          if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - anchor.offset)
        }
      : () => window.scrollTo(0, 0)
    align()
    let stopped = false
    const stop = () => (stopped = true)
    window.addEventListener('touchstart', stop, { once: true, passive: true })
    window.addEventListener('wheel', stop, { once: true, passive: true })
    const until = performance.now() + 800
    const hold = () => {
      if (stopped || performance.now() > until) return
      align()
      requestAnimationFrame(hold)
    }
    requestAnimationFrame(hold)
  }, [workoutId, ready])
}

/** Tells something for a moment at the top of the workout (set by the workout screen). */
let notify: (text: string) => void = () => {}

/** The last set ticked: its exercise and where that card was on the screen at the tap. */
let lastTick: { id: string; spot: number; at: number } | null = null

/** Where an exercise's card sits on the screen now (its top, kept within the upper part of the screen). */
function screenSpot(id: string): number {
  // just below the title bar, as measured (it grows with the safe area and the text size)
  const clear = headerBottom() + 8
  const top = document.querySelector(`.exercise-slot[data-id="${id}"]`)?.getBoundingClientRect().top ?? clear
  return Math.min(Math.max(top, clear), window.innerHeight * 0.4)
}

/**
 * The screen follows an exercise just finished: folded and moved up, its card comes back to the
 * spot it had, so the person does not lose it (and the next exercise sits right below it).
 */
function follow(id: string, spot: number) {
  const el = document.querySelector(`.exercise-slot[data-id="${id}"]`)
  if (!el) return
  window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - spot), behavior: 'smooth' })
}

/** A block (an exercise, or a superset) being dragged to another place. */
interface Drag {
  from: number
  to: number
  /** How far the block has moved, in px. */
  dy: number
  /** The room it takes, to shift the others by. */
  height: number
}

function ActiveWorkout({ workout, onFinished }: { workout: Workout; onFinished(workoutId: string): void }) {
  const { t, time, unit, exName, doneToTop: moveDoneUp } = usePrefs()
  const timer = useRestTimer()
  const [picking, setPicking] = useState(false)
  // the exercise just added: once its card is there, the screen goes down to it
  const [added, setAdded] = useState<string>()
  const [savingRoutine, setSavingRoutine] = useState<RoutineDraft>()
  const loadedExercises = useLiveQuery(() => repo.workoutExercises(workout.id), [workout.id])
  const loadedSets = useLiveQuery(() => repo.workoutSets(workout.id), [workout.id])
  const workoutExercises = loadedExercises ?? NO_EXERCISES
  const sets = loadedSets ?? NO_SETS
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  const blocks = blocksOf(workoutExercises)
  const indexOf = new Map(workoutExercises.map((we, i) => [we.id, i]))
  const ready = loadedExercises !== undefined && loadedSets !== undefined && exercises.length > 0
  useScrollMemory(workout.id, ready)

  // done exercises: every planned set ticked off (it follows the sets, never ticked by hand)
  const doneKey = workoutExercises
    .filter((we) => exerciseDone(sets.filter((s) => s.workoutExerciseId === we.id)))
    .map((we) => we.id)
    .join(',')
  const doneIds = useMemo(() => new Set(doneKey ? doneKey.split(',') : []), [doneKey])

  // the done exercises grouped at the top (the blocks done before the first one left)
  const firstOpen = blocks.findIndex((block) => !block.every((we) => doneIds.has(we.id)))
  const doneOnTop = moveDoneUp ? blocks.slice(0, firstOpen < 0 ? blocks.length : firstOpen).flat().length : 0
  const toDo = moveDoneUp && firstOpen >= 0 ? workoutExercises.filter((we) => !doneIds.has(we.id)).length : 0

  // the folded cards follow what is saved, so a routine loaded from outside (collapsed.ts) folds
  // every card even when it lands a moment after this screen opened
  const collapsedRaw = useSyncExternalStore(subscribeCollapsed, collapsedSnapshot)
  const collapsed = useMemo(() => parseCollapsed(collapsedRaw, workout.id), [collapsedRaw, workout.id])
  const setCollapsed = (next: Set<string>) => saveCollapsed(workout.id, next)
  const toggle = (id: string) => {
    const next = new Set(collapsed)
    if (!next.delete(id)) next.add(id)
    setCollapsed(next)
  }
  const [toast, showToast] = useToast()
  useEffect(() => {
    if (!added) return
    // a superset's card carries its first exercise's id: look for the block holding the new one
    const block = blocks.find((b) => b.some((we) => we.id === added))
    const el = block && document.querySelector(`.exercise-slot[data-id="${block[0].id}"]`)
    if (!el) return
    const frame = requestAnimationFrame(() => {
      follow(block[0].id, 90)
      setAdded(undefined)
    })
    return () => cancelAnimationFrame(frame)
  }, [added, blocks])
  const [help, setHelp] = useState(() => !localStorage.getItem(HELP_SEEN_KEY))
  const helpRef = useRef<HTMLElement>(null)
  const [helpAsked, setHelpAsked] = useState(0)
  // opened from the button with the list scrolled down: bring the card (at the top) into sight
  useEffect(() => {
    if (helpAsked) helpRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [helpAsked])
  const closeHelp = () => {
    localStorage.setItem(HELP_SEEN_KEY, '1')
    setHelp(false)
  }
  // while the how-to card is open, the cat panel stays folded (it comes back when the card closes)
  useEffect(() => {
    setWorkoutHelpOpen(help)
    return () => setWorkoutHelpOpen(false)
  }, [help])
  // the title bar's slot (App), where "How to" sits, level with the title
  const headerSlot = useHeaderSlot()
  useEffect(() => {
    notify = showToast
    return () => {
      notify = () => {}
    }
  }, [showToast])

  // An exercise just finished folds up with a notice; with the setting on, its block (when the
  // whole superset is done) moves up after the ones already done. The screen follows it there.
  const before = useRef<Set<string> | null>(null)
  // the exercise the screen follows, for a moment, as it folds and moves up (each new layout of the list)
  const following = useRef<{ id: string; spot: number; until: number } | null>(null)
  // the list's layout: its order and its supersets
  const order = workoutExercises.map((we) => we.id + (we.supersetId ? '+' + we.supersetId : '')).join(',')
  useEffect(() => {
    const f = following.current
    if (!f) return
    if (Date.now() > f.until) {
      following.current = null
      return
    }
    const frame = requestAnimationFrame(() => follow(f.id, f.spot))
    return () => cancelAnimationFrame(frame)
  }, [order, collapsed, doneKey])
  // a card that grows meanwhile (its past loads a moment later) would move what the screen follows
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = listRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const f = following.current
      if (f && Date.now() <= f.until) follow(f.id, f.spot)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!ready) return
    const previous = before.current
    before.current = doneIds
    if (!previous) return
    const isBlockDone = (block: readonly { id: string }[]) => block.every((we) => doneIds.has(we.id))
    const wasBlockDone = (block: readonly { id: string }[]) => block.every((we) => previous.has(we.id))
    // a block's card is the slot of its first exercise (a superset is one card)
    const tickedSpot = (id: string) => {
      const tapped = lastTick?.id === id && Date.now() - lastTick.at < 3000 ? lastTick.spot : undefined
      return tapped ?? screenSpot(id)
    }
    // a block (an exercise, or a whole superset) just finished: it folds, with a notice
    const k = blocks.findIndex((block) => isBlockDone(block) && !wasBlockDone(block))
    if (k >= 0) {
      const block = blocks[k]
      const next = new Set(collapsed)
      for (const b of blocks) if (isBlockDone(b) && !wasBlockDone(b)) next.add(b[0].id)
      setCollapsed(next)
      playExerciseDone()
      const exercise = exerciseById.get(block[0].exerciseId)
      // the last one: no rest left to take, and the workout is ready to finish
      if (blocks.every(isBlockDone)) {
        timer.stop()
        showToast(t('workout.allDone'), 4500)
      } else if (block.length > 1) showToast(t('workout.supersetDone'))
      else if (exercise) showToast(t('workout.exerciseDone', { name: exName(exercise) }))
      following.current = { id: block[0].id, spot: tickedSpot(block[0].id), until: Date.now() + 1500 }
      if (moveDoneUp) void repo.reorderWorkoutExercises(workout.id, doneToTop(blocks, isBlockDone, k))
      return
    }
    // A set of a finished block unticked: it is open again, so it leaves the finished ones on top
    // and goes right below them, first of the ones left (the screen follows it there).
    if (!moveDoneUp) return
    const r = blocks.findIndex((block) => wasBlockDone(block) && !isBlockDone(block))
    if (r < 0) return
    following.current = { id: blocks[r][0].id, spot: tickedSpot(blocks[r][0].id), until: Date.now() + 1500 }
    void repo.reorderWorkoutExercises(workout.id, doneToTop(blocks, isBlockDone, r))
    // only when the done exercises change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneIds, ready])

  // Dragging a block (by its handle, or holding a finger on the card): the others make room as it
  // passes them. Returns what the finger or mouse drives, or null when the blocks are not laid out.
  const blockEls = useRef<(HTMLDivElement | null)[]>([])
  const [drag, setDrag] = useState<Drag | null>(null)
  const beginDrag = (from: number, clientY: number): { move(clientY: number): void; end(): void } | null => {
    const rects = blockEls.current.slice(0, blocks.length).map((el) => el?.getBoundingClientRect())
    if (rects.some((r) => !r)) return null
    const mids = rects.map((r) => r!.top + window.scrollY + r!.height / 2)
    const top = rects[from]!.top + window.scrollY
    const height = rects[from]!.height + 8
    const start = clientY + window.scrollY
    let pointerY = clientY
    let current: Drag = { from, to: from, dy: 0, height }
    let frame = 0
    const update = () => {
      const dy = pointerY + window.scrollY - start
      // a block above goes below once the dragged top passes its middle; one below goes above
      // once the dragged bottom does (an open exercise is tall: its middle is far from the finger)
      const to = mids.filter((m, j) => (j < from ? m < top + dy : j > from && m < top + dy + height - 8)).length
      current = { from, to, dy, height }
      setDrag(current)
    }
    // near the top or bottom of the screen, the page scrolls along
    const scroll = () => {
      const step = pointerY < 90 ? -12 : pointerY > window.innerHeight - 200 ? 12 : 0
      if (step) {
        window.scrollBy(0, step)
        update()
      }
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)
    setDrag(current)
    return {
      move(y) {
        pointerY = y
        update()
      },
      end() {
        cancelAnimationFrame(frame)
        if (current.to !== current.from) void repo.reorderWorkoutExercises(workout.id, moveBlock(blocks, current.from, current.to)).then(() => setDrag(null))
        else setDrag(null)
      },
    }
  }
  // the handle: drags at once (mouse or finger)
  const startDrag = (from: number, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    const session = beginDrag(from, e.clientY)
    if (!session) return
    const move = (ev: PointerEvent) => session.move(ev.clientY)
    const end = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      session.end()
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }
  // anywhere else on the card: hold the finger still for a moment, then drag (a swipe still
  // scrolls the page; fields and buttons keep their own taps). The exercise's name too: a tap on it
  // opens the exercise, a hold drags.
  const holdToDrag = (from: number, e: React.TouchEvent<HTMLElement>) => {
    if (drag || e.touches.length !== 1 || blocks.length < 2) return
    if ((e.target as Element).closest('input, select, textarea, button:not(.link-button), a, label, .drag-handle')) return
    const startX = e.touches[0].clientX
    const startY = e.touches[0].clientY
    let session: ReturnType<typeof beginDrag> = null
    const hold = setTimeout(() => {
      session = beginDrag(from, startY)
      if (session) navigator.vibrate?.(15)
    }, HOLD_MS)
    const move = (ev: TouchEvent) => {
      const touch = ev.touches[0]
      if (session) {
        ev.preventDefault() // the page does not scroll while dragging
        session.move(touch.clientY)
      } else if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 8) {
        stop() // a swipe: scrolling, not dragging
      }
    }
    const stop = () => {
      clearTimeout(hold)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', end)
      window.removeEventListener('touchcancel', end)
    }
    const end = (ev: TouchEvent) => {
      stop()
      if (!session) return
      if (ev.cancelable) ev.preventDefault() // held, not tapped: the name under the finger does not open
      session.end()
    }
    window.addEventListener('touchmove', move, { passive: false })
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', end)
  }
  // the handle also moves with the arrow keys
  const moveByKey = (k: number, e: React.KeyboardEvent) => {
    const to = e.key === 'ArrowUp' ? k - 1 : e.key === 'ArrowDown' ? k + 1 : -1
    if (to < 0 || to >= blocks.length) return
    e.preventDefault()
    void repo.reorderWorkoutExercises(workout.id, moveBlock(blocks, k, to))
  }
  // Joined in a superset: the screen goes to the top of its card (just below the header)
  const join = (firstId: string, lastId: string) => {
    following.current = { id: firstId, spot: 70, until: Date.now() + 1500 }
    void repo.linkWithNext(lastId, true)
  }
  // Where a card is on the screen now (kept below the header): a superset separated stays where it was
  const spotOf = (slotId: string) =>
    Math.max(70, document.querySelector(`.exercise-slot[data-id="${slotId}"]`)?.getBoundingClientRect().top ?? 70)
  // Join a block with the next exercise. Joining a finished exercise (or one with a finished one)
  // makes no sense.
  const joinButton = (block: readonly WorkoutExercise[]) => {
    const i = indexOf.get(block[block.length - 1].id)!
    if (i >= workoutExercises.length - 1) return null
    if (doneIds.has(workoutExercises[i].id) || doneIds.has(workoutExercises[i + 1].id)) return null
    return (
      <button className="superset-link" aria-pressed={false} onClick={() => join(block[0].id, workoutExercises[i].id)}>
        <LinkIcon />
        {t('superset.link')}
      </button>
    )
  }
  // Separate a superset between two of its exercises (from the divider between them, in the card):
  // the part above stays where the superset was on the screen
  const splitAfter = (workoutExerciseId: string, slotId: string) => {
    following.current = { id: slotId, spot: spotOf(slotId), until: Date.now() + 1500 }
    void repo.linkWithNext(workoutExerciseId, false)
  }
  const shiftOf = (k: number): number => {
    if (!drag) return 0
    if (k === drag.from) return drag.dy
    if (drag.from < drag.to && k > drag.from && k <= drag.to) return -drag.height
    if (drag.to < drag.from && k >= drag.to && k < drag.from) return drag.height
    return 0
  }

  const finish = async () => {
    unlockAudio() // inside the tap, so that a record's celebration may sound
    // from the database, which waits for a ✓ still being saved: the screen may not show it yet, and
    // would ask to discard a workout with "no sets"
    const now = await repo.workoutSets(workout.id)
    const planned = now.filter((s) => s.pending).length
    if (!now.some(isDone)) {
      if (!(await askConfirm(t('workout.confirmFinishEmpty'), { confirmLabel: t('common.discard') }))) return
    } else if (!(await askConfirm(planned > 0 ? t('workout.confirmFinishPending', { count: planned }) : t('workout.confirmFinish'), { confirmLabel: t('common.finish') }))) {
      return
    }
    const result = await repo.finishWorkout(workout.id)
    timer.stop()
    if (result === 'finished') onFinished(workout.id)
  }
  const discard = async () => {
    if (await askConfirm(t('workout.confirmDiscard'), { confirmLabel: t('common.discard') })) {
      await repo.deleteWorkout(workout.id)
      timer.stop()
    }
  }

  return (
    <div className="workout" ref={listRef}>
      <div className="workout-header">
        <div className="workout-header-top">
          <span className="muted">{t('workout.startedAt', { time: time(workout.startedAt) })}</span>
          {/* the only discard button; it asks before discarding */}
          <button className="link-button small discard-link" onClick={() => void discard()}>
            <TrashLabel>{t('workout.discard')}</TrashLabel>
          </button>
        </div>
      </div>

      {headerSlot &&
        createPortal(
          <button className="help-button" aria-label={t('workout.help.title')} aria-expanded={help} onClick={() => (help ? closeHelp() : (setHelp(true), setHelpAsked((n) => n + 1)))}>
            <span className="help-icon" aria-hidden="true">
              i
            </span>
            {t('workout.help.button')}
          </button>,
          headerSlot,
        )}
      {help && (
        <section ref={helpRef} className="card workout-help" aria-label={t('workout.help.title')}>
          <h2>{t('workout.help.title')}</h2>
          <ul>
            <li>{t('workout.help.order')}</li>
            <li>{t('workout.help.edit')}</li>
            <li>{t('workout.help.rest')}</li>
            <li>{t('workout.help.move')}</li>
          </ul>
          <button className="button primary" onClick={closeHelp}>
            {t('workout.help.ok')}
          </button>
        </section>
      )}
      {workoutExercises.length === 0 && (
        <>
          <p className="muted center">{t('workout.empty')}</p>
          {/* an empty workout: adding an exercise comes first, loading a routine is the other way */}
          <button className="button large" onClick={() => setPicking(true)}>
            + {t('workout.addExercise')}
          </button>
        </>
      )}
      {workoutExercises.length === 0 && routines.length > 0 && (
        <label className="load-routine">
          {t('workout.loadRoutine')}
          <select
            value=""
            onChange={(e) => e.target.value && void loadRoutineFolded(workout.id, e.target.value, fromDisplayWeight(WEIGHT_STEP[unit], unit))}
          >
            <option value="" disabled>
              {t('workout.chooseRoutine')}
            </option>
            {routines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* the finished exercises on top get a small title (only when they are grouped there) */}
      {doneOnTop > 0 && (
        <p className="group-title done-legend">
          <span aria-hidden="true">✓ </span>
          {t('workout.doneSection', { count: doneOnTop })}
        </p>
      )}
      {blocks.map((block, k) => (
        <Fragment key={block[0].id}>
        {k === firstOpen && toDo > 0 && (
          <p className="group-title done-legend">{t('workout.toDoSection', { count: toDo })}</p>
        )}
        <div
          ref={(el) => {
            blockEls.current[k] = el
          }}
          className={['exercise-block', k === blocks.length - 1 && 'last', drag && (drag.from === k ? 'dragging' : 'making-room')].filter(Boolean).join(' ')}
          style={drag ? { transform: `translateY(${shiftOf(k)}px)` } : undefined}
          onTouchStart={(e) => holdToDrag(k, e)}
        >
          {(() => {
            const members = block.flatMap((we) => {
              const exercise = exerciseById.get(we.exerciseId)
              return exercise ? [{ workoutExercise: we, exercise, sets: sets.filter((s) => s.workoutExerciseId === we.id) }] : []
            })
            if (members.length === 0) return null
            const done = block.every((we) => doneIds.has(we.id))
            const id = block[0].id
            const dragHandle =
              blocks.length > 1 ? { onPointerDown: (e: React.PointerEvent<HTMLElement>) => startDrag(k, e), onKeyDown: (e: React.KeyboardEvent) => moveByKey(k, e) } : undefined
            return (
              // a superset is one card, with a stripe along it
              <div className={block.length > 1 ? 'block-cards superset-block' : 'block-cards'}>
                <div className={done ? 'exercise-slot done' : 'exercise-slot'} data-id={id}>
                  {block.length > 1 ? (
                    <SupersetCard
                      members={members}
                      workoutSets={sets}
                      workoutExercises={workoutExercises}
                      slotId={id}
                      onSplit={splitAfter}
                      done={done}
                      collapsed={collapsed.has(id)}
                      onToggle={() => toggle(id)}
                      dragHandle={dragHandle}
                    />
                  ) : (
                    <ExerciseCard
                      member={members[0]}
                      workoutSets={sets}
                      workoutExercises={workoutExercises}
                      done={done}
                      collapsed={collapsed.has(id)}
                      onToggle={() => toggle(id)}
                      dragHandle={dragHandle}
                    />
                  )}
                </div>
              </div>
            )
          })()}
          {joinButton(block)}
        </div>
        </Fragment>
      ))}
      {toast && (
        <div className="toast wrap workout-toast" role="status">
          {toast}
        </div>
      )}

      {workoutExercises.length > 0 && (
        <button className="button large" onClick={() => setPicking(true)}>
          + {t('workout.addExercise')}
        </button>
      )}
      {workoutExercises.length > 0 && (
        <button className="button" onClick={async () => setSavingRoutine({ ...(await repo.routineDraftFromWorkout(workout.id)), notDone: undefined })}>
          📋 {t('routines.saveFromWorkout')}
        </button>
      )}
      {/* "Finish workout" only here, at the end of the list (it ends the whole workout, and asks first) */}
      {workoutExercises.length > 0 && (
        <button className="button primary large" onClick={() => void finish()}>
          {t('workout.finish')}
        </button>
      )}

      {picking && (
        <ExercisePicker
          inWorkout={new Set(workoutExercises.map((we) => we.exerciseId))}
          onClose={() => setPicking(false)}
          onPickMany={async (exerciseIds) => {
            setPicking(false)
            let last: string | undefined
            for (const exerciseId of exerciseIds) {
              const we = await repo.addExerciseToWorkout(workout.id, exerciseId)
              // Start each new exercise with one set ready to fill in.
              if (!sets.some((s) => s.workoutExerciseId === we.id)) await repo.addSet(we.id)
              last = we.id
            }
            setAdded(last)
          }}
        />
      )}
      {savingRoutine && (
        // mid-workout, exercises not done yet are no news: no warning about them
        <RoutineEditor draft={savingRoutine} onClose={() => setSavingRoutine(undefined)} />
      )}
    </div>
  )
}

/** An exercise of the workout and its sets, as a card shows it. */
interface Member {
  workoutExercise: WorkoutExercise
  exercise: Exercise
  sets: SetEntry[]
}

type Lift = { weightKg: number; reps: number }

/** What a card shows about an exercise's past, and the records its sets beat. */
interface PastInfo {
  /** Last time's sets (undefined while loading). */
  previous?: SetEntry[]
  records: PersonalRecords
  /** Ways to beat the record. */
  /** Ways to beat the record: a set, or `above` a load at those reps. */
  hint: (Lift & { above?: boolean })[]
  /** The reps record to beat at the next set's weight (a weight lifted before): more reps than it. */
  repsHint?: Lift
  /** For each set of the exercise, the records it beats (only done sets do). */
  prMarks: PrKind[][]
}

const NO_RECORDS = personalRecords([])

/** The reps record to beat at the weight of the next set to do: the next set's weight, the record's reps. */
function repsHintFor(sets: readonly SetEntry[], records: PersonalRecords): Lift | undefined {
  const next = sets.find((s) => !s.drop && !isDone(s))
  const record = next && repsToBeat(records.reps, next.weightKg)
  return next && record ? { weightKg: next.weightKg, reps: record.reps } : undefined
}

/**
 * The past of each exercise of a card (one, or a superset's), and the records its sets beat. A set
 * that newly beats a record (just ticked off, or its load raised) is celebrated in the rest panel.
 * Records already shown when an exercise appears are not; a set is celebrated once each time it
 * comes to beat a record (ticked off again after being unticked, say).
 */
function useExercisePast(members: Member[]): PastInfo[] {
  const prefs = usePrefs()
  const { unit } = prefs
  const workoutId = members[0]?.workoutExercise.workoutId
  const key = members.map((m) => m.exercise.id).join(',')
  const loaded = useLiveQuery(
    () =>
      Promise.all(
        key
          .split(',')
          .filter(Boolean)
          .map((id) => Promise.all([repo.previousSets(id, workoutId), repo.exerciseSessions(id)])),
      ),
    [key, workoutId],
  )
  const ready = loaded !== undefined && loaded.length === members.length
  const past = useMemo(() => {
    const step = fromDisplayWeight(WEIGHT_STEP[unit], unit)
    return (loaded ?? []).map(([previous, sessions]) => {
      const records = personalRecords(summarizeSessions(sessions))
      return { previous, records, step, lastDate: sessions.at(-1)?.date ?? 0 }
    })
  }, [loaded, unit])
  const info: PastInfo[] = members.map((m, j) => {
    const p = ready ? past[j] : undefined
    // the card and its hints follow the records as they stand, those set earlier in this workout
    // included; the PR tags keep to the records from before it, so the set that beat one keeps its tag
    const before = p?.records ?? NO_RECORDS
    const records = p ? withSets(before, m.sets.filter(isDone), p.lastDate + 1) : before
    const toDo = m.sets.filter((s) => !s.drop && !isDone(s))
    return {
      previous: p?.previous,
      records,
      // the record at the reps the sets still to do have (or ways from the record's weight)
      hint:
        p && records.bestE1rm && p.previous.length
          ? recordHints(
              records.bestE1rm.valueKg,
              (toDo.length ? toDo : m.sets.filter((s) => !s.drop)).map((s) => s.reps),
              records.bestE1rm.set.weightKg,
              p.step,
            )
          : [],
      repsHint: p && p.previous.length ? repsHintFor(m.sets, records) : undefined,
      prMarks: markPersonalRecords(
        m.sets.map((s) => (isDone(s) ? s : { ...s, reps: 0 })),
        before,
      ),
    }
  })

  const timer = useRestTimer()
  // per exercise: the sets already celebrated (or shown when it appeared)
  const celebrated = useRef(new Map<string, Set<string>>())
  useEffect(() => {
    if (!ready) return // records not loaded yet: every mark would look new
    let last: { set: SetEntry; name: string } | undefined
    members.forEach((m, j) => {
      const marked = m.sets.filter((_, i) => info[j].prMarks[i]?.length > 0)
      const seen = celebrated.current.get(m.workoutExercise.id)
      if (!seen) {
        celebrated.current.set(m.workoutExercise.id, new Set(marked.map((s) => s.id)))
        return
      }
      for (const s of marked) {
        if (seen.has(s.id)) continue
        seen.add(s.id)
        last = { set: s, name: prefs.exName(m.exercise) }
      }
      // a set that no longer beats a record (unticked, or its load or reps corrected) is forgotten,
      // so beating it again is celebrated again
      for (const id of seen) if (!marked.some((s) => s.id === id)) seen.delete(id)
    })
    if (last) {
      // a new id each time, so the same set celebrated again starts the celebration over
      timer.celebrate({ id: `${last.set.id}#${++celebrations}`, exercise: last.name, lift: `${prefs.weight(last.set.weightKg)} × ${last.set.reps}` })
    }
  })
  return info
}

/** How many celebrations so far, to tell each one apart. */
let celebrations = 0

/** An exercise's prescription and past: last time, the records, and a way to beat them. */
function PastLines({ target, past }: { target: WorkoutExercise['target']; past: PastInfo }) {
  const prefs = usePrefs()
  const { t } = prefs
  const lift = (l: Lift) => `${prefs.weight(l.weightKg)} × ${l.reps}`
  const { previous, records, hint, repsHint } = past
  return (
    <>
      {target && <Prescription t={t} target={target} weights={prefs} />}
      {previous && previous.length === 0 && <p className="muted small">{t('workout.firstTime')}</p>}
      {previous && previous.length > 0 && <RecordLines records={records} />}
      {/* one line per kind of record, each naming the one it beats */}
      {hint.length > 0 && (
        <p className="hint small">
          <DumbbellIcon />
          <span>
            {t('workout.recordHint', { targets: '' })}
            {hint.map((h, i) => (
              <span key={h.weightKg} className="nowrap">
                {i > 0 && ' · '}
                {h.above && <UpArrow />}
                {lift(h)}
              </span>
            ))}
          </span>
        </p>
      )}
      {repsHint && (
        <p className="hint small">
          <DumbbellIcon />
          <span>
            {t('workout.repsHint', { set: '' })}
            {/* more reps than the record, at the next set's weight */}
            <span className="nowrap">
              {prefs.weight(repsHint.weightKg)} × <UpArrow />
              {repsHint.reps}
            </span>
          </span>
        </p>
      )}
    </>
  )
}

type DragHandle = { onPointerDown(e: React.PointerEvent<HTMLElement>): void; onKeyDown(e: React.KeyboardEvent): void }

function DragHandleButton({ handle, name }: { handle: DragHandle; name: string }) {
  const { t } = usePrefs()
  return (
    <button
      type="button"
      className="icon-button drag-handle"
      aria-label={t('workout.dragHandle', { name })}
      title={t('workout.dragHandle', { name })}
      onPointerDown={handle.onPointerDown}
      onKeyDown={handle.onKeyDown}
    >
      <span aria-hidden="true">⠿</span>
    </button>
  )
}

function DoneMark() {
  const { t } = usePrefs()
  return (
    <span className="exercise-done" role="img" aria-label={t('workout.doneMark')} title={t('workout.doneMark')}>
      ✓
    </span>
  )
}

function CollapseToggle({ collapsed, name, onToggle }: { collapsed: boolean; name: string; onToggle(): void }) {
  const { t } = usePrefs()
  return (
    <button
      type="button"
      className="icon-button collapse-toggle"
      aria-expanded={!collapsed}
      aria-label={t(collapsed ? 'workout.expand' : 'workout.collapse', { name })}
      onClick={onToggle}
    >
      <ChevronIcon open={!collapsed} />
    </button>
  )
}

/**
 * "Swap": another exercise instead of this one, e.g. when the machine is taken, or as a correction
 * when the other one was done (see Repo.swapWorkoutExercise), once confirmed. Done, it is a
 * correction: its sets go to the new exercise as they were. Partly done, the person picks: a
 * correction, or only the sets left (they get a card of their own, and the screen goes to it).
 * `compact`: just the arrows (on a folded card).
 */
function SwapButton({ member, workoutExercises }: { member: Member; workoutExercises: WorkoutExercise[] }) {
  const { t, exName } = usePrefs()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="link-button exercise-tool" onClick={() => setOpen(true)} aria-label={`${t('swap.button')}: ${exName(member.exercise)}`}>
        <SwapLabel>{t('swap.button')}</SwapLabel>
      </button>
      {open && <SwapSheet member={member} workoutExercises={workoutExercises} onClose={() => setOpen(false)} />}
    </>
  )
}

/** The list to swap an exercise of the workout for another, and the questions once one is picked. */
function SwapSheet({ member, workoutExercises, onClose }: { member: Member; workoutExercises: WorkoutExercise[]; onClose(): void }) {
  const prefs = usePrefs()
  const { t } = prefs
  const setOpen = (open: false) => !open && onClose()
  const inWorkout = new Set(workoutExercises.map((we) => we.exerciseId))
  const hasDone = member.sets.some((s) => !s.pending)
  const allDone = hasDone && member.sets.every((s) => !s.pending)
  const name = prefs.exName(member.exercise)
  return (
    <>
      {
        // on the page, not in the card: touches in the sheet must not reach the card's hold-to-drag
        createPortal(
          <SwapExerciseSheet
            exercise={member.exercise}
            inWorkout={inWorkout}
            doneNote={allDone ? t('swap.allDoneNote') : hasDone ? t('swap.someDoneNote') : undefined}
            onClose={() => setOpen(false)}
            onPick={async (exerciseId, created) => {
              const from = name
              const picked = (await repo.listExercises()).find((e) => e.id === exerciseId)
              const to = picked ? prefs.exName(picked) : ''
              const message = (...lines: (string | false)[]) =>
                [t('swap.confirm', { from, to }), ...lines, inWorkout.has(exerciseId) && t('swap.alsoThere', { name: to })].filter(Boolean).join('\n\n')
              let mode: 'rest' | 'all' = 'rest'
              if (allDone) {
                if (!(await askConfirm(message(t('swap.moveAll', { name: to })), { confirmLabel: t('swap.button') }))) return
                mode = 'all'
              } else if (hasDone) {
                const choice = await askChoice(message(t('swap.choiceHelp', { from, to })), [
                  { value: 'all', label: t('swap.fixAll') },
                  { value: 'rest', label: t('swap.restOnly') },
                ] as const)
                if (!choice) return
                mode = choice
              } else if (!created && !(await askConfirm(message(), { confirmLabel: t('swap.button') }))) return
              const swapped = await repo.swapWorkoutExercise(member.workoutExercise.id, exerciseId, mode)
              setOpen(false)
              if (swapped && swapped.id !== member.workoutExercise.id) setTimeout(() => follow(swapped.id, 120), 350)
            }}
          />,
          document.body,
        )
      }
    </>
  )
}

/**
 * A superset's Swap, Remove and Separate, at the foot of its card (as on an exercise of its own):
 * Swap and Remove ask which exercise; Separate, between which two when there are more than two.
 */
function SupersetTools({
  members,
  names,
  workoutExercises,
  canSplit,
  onSplit,
}: {
  members: Member[]
  names: string[]
  workoutExercises: WorkoutExercise[]
  canSplit: boolean
  onSplit(workoutExerciseId: string): void
}) {
  const { t } = usePrefs()
  const [swapping, setSwapping] = useState<Member>()
  const which = async (question: string) => {
    const j = await askChoice(
      question,
      members.map((_, k) => ({ value: String(k), label: `${LETTERS[k]} · ${names[k]}` })),
    )
    return j === undefined ? undefined : Number(j)
  }
  const swap = async () => {
    const j = await which(t('superset.whichSwap'))
    if (j !== undefined) setSwapping(members[j])
  }
  const remove = async () => {
    const j = await which(t('superset.whichRemove'))
    if (j !== undefined) await removeFromWorkout(members[j], names[j], t)
  }
  const split = async () => {
    if (members.length === 2) return onSplit(members[0].workoutExercise.id)
    const k = await askChoice(
      t('superset.whereSplit'),
      members.slice(1).map((_, j) => ({ value: String(j), label: t('superset.splitBetween', { a: LETTERS[j], b: LETTERS[j + 1] }) })),
    )
    if (k !== undefined) onSplit(members[Number(k)].workoutExercise.id)
  }
  return (
    <div className="exercise-tools">
      <button className="link-button exercise-tool" onClick={() => void swap()}>
        <SwapLabel>{t('swap.button')}</SwapLabel>
      </button>
      <button className="link-button exercise-tool danger-text" onClick={() => void remove()}>
        <TrashLabel>{t('workout.removeExercise')}</TrashLabel>
      </button>
      {canSplit && (
        <button className="link-button exercise-tool superset-split" onClick={() => void split()}>
          {t('superset.unlink')}
        </button>
      )}
      {swapping && <SwapSheet member={swapping} workoutExercises={workoutExercises} onClose={() => setSwapping(undefined)} />}
    </div>
  )
}

/**
 * An exercise's past in a superset, in one line: its record and a way to beat it (the plan, if
 * any, above). The full lines are on the exercise's own page.
 */
function PastLine({ target, past }: { target: WorkoutExercise['target']; past: PastInfo }) {
  const prefs = usePrefs()
  const { t } = prefs
  const lift = (l: Lift) => `${prefs.weight(l.weightKg)} × ${l.reps}`
  const { previous, records, hint } = past
  const record = headlineRecord(records)
  return (
    <>
      {target && <Prescription t={t} target={target} weights={prefs} />}
      {previous && previous.length === 0 && <p className="muted small member-past">{t('workout.firstTime')}</p>}
      {previous && previous.length > 0 && (record || hint.length > 0) && (
        <p className="muted small member-past">
          {record && t('workout.record', { set: lift(record) })}
          {hint.length > 0 && (
            <span className="member-hint">
              {record && ' · '}
              <DumbbellIcon />
              {hint.map((h, i) => (
                <span key={h.weightKg} className="nowrap">
                  {i > 0 && ' · '}
                  {h.above && <UpArrow />}
                  {lift(h)}
                </span>
              ))}
            </span>
          )}
        </p>
      )}
    </>
  )
}

/**
 * Swap and Remove for an exercise: two small text links, kept away from the fold button (at the
 * foot of a card of its own, under the name in a superset), so a tap meant for one hits neither.
 */
function CardActions({ member, name, workoutExercises }: { member: Member; name: string; workoutExercises: WorkoutExercise[] }) {
  const { t } = usePrefs()
  const remove = () => void removeFromWorkout(member, name, t)
  return (
    <div className="exercise-tools">
      <SwapButton member={member} workoutExercises={workoutExercises} />
      <button className="link-button exercise-tool danger-text" onClick={remove} aria-label={`${t('workout.removeExercise')}: ${name}`}>
        <TrashLabel>{t('workout.removeExercise')}</TrashLabel>
      </button>
    </div>
  )
}

/** Removes an exercise from the workout (asking first when it has sets). */
async function removeFromWorkout(member: Member, name: string, t: ReturnType<typeof usePrefs>['t']) {
  if (member.sets.length === 0 || (await askConfirm(t('workout.confirmRemoveExercise', { name }), { confirmLabel: t('common.remove') }))) {
    await repo.removeWorkoutExercise(member.workoutExercise.id)
  }
}

function ExerciseCard({
  member,
  workoutSets,
  workoutExercises,
  done,
  collapsed,
  onToggle,
  dragHandle,
}: {
  member: Member
  /** Every set and exercise of the workout, to know when rest starts. */
  workoutSets: SetEntry[]
  workoutExercises: WorkoutExercise[]
  /** Every planned set ticked off (shown with a check; it follows the sets). */
  done: boolean
  /** Folded to its name and how many sets are done. */
  collapsed: boolean
  onToggle(): void
  /** The handle that moves the exercise up or down. */
  dragHandle?: DragHandle
}) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  const { workoutExercise, exercise, sets } = member
  const [past] = useExercisePast([member])
  const { openExercise } = useNav()
  const name = prefs.exName(exercise)

  const stepKg = fromDisplayWeight(WEIGHT_STEP[unit], unit)
  // a set and its drops are one set: done together, with one check (as a superset's round)
  const groups = supersetRounds([{ id: workoutExercise.id, sets }]).map((r) => r.parts[0].sets)
  const groupDone = (g: SetEntry[]) => g.every((x) => !x.pending)
  // counted as sets: a set with its drops is one
  const setsDone = groups.filter((g) => groupDone(g) && g.some(isDone)).length
  const setsPlanned = groups.length

  return (
    <section className={collapsed ? 'card collapsed' : 'card'}>
      <div className="card-header exercise-header">
        {dragHandle && <DragHandleButton handle={dragHandle} name={name} />}
        <h2>
          {done && <DoneMark />}
          <button className="link-button" onClick={() => openExercise(exercise.id)}>
            {name}
          </button>
        </h2>
        <CollapseToggle collapsed={collapsed} name={name} onToggle={onToggle} />
      </div>
      {collapsed ? (
        <div className="card-foot">
          {setsPlanned > 0 && <p className="muted small collapsed-summary">{t('workout.setsDone', { done: setsDone, total: setsPlanned })}</p>}
          <CardActions member={member} name={name} workoutExercises={workoutExercises} />
        </div>
      ) : (
        <>
          <PastLines target={workoutExercise.target} past={past} />
          {sets.length > 0 && (
            <table className="sets">
              <thead>
                <tr>
                  <th>{t('workout.set')}</th>
                  <th>{prefs.unit}</th>
                  <th>{t('workout.reps')}</th>
                  <th>
                    <span className="visually-hidden">{t('workout.done')}</span>
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {groups.map((group, k) => (
                  <SetGroupRows
                    key={group[0].id}
                    group={group}
                    n={k + 1}
                    prMarks={group.map((x) => past.prMarks[sets.indexOf(x)] ?? [])}
                    waitsFor={groupDone(group) ? undefined : groups.findIndex((g) => !groupDone(g)) < k ? groups.findIndex((g) => !groupDone(g)) + 1 : undefined}
                    undoLocked={groupDone(group) && groups.slice(k + 1).some((g) => g.some((x) => !x.pending))}
                    rests={() =>
                      restsAfter(group[group.length - 1], workoutSets, workoutExercises) &&
                      !workoutDoneAfter(workoutSets, workoutExercises, group.map((x) => x.id))
                    }
                    restSeconds={restSecondsAfter(workoutExercise.id, workoutExercises)}
                    stepKg={stepKg}
                  />
                ))}
              </tbody>
            </table>
          )}
          <button className="button" onClick={() => void repo.addSet(workoutExercise.id)}>
            + {t('workout.addSet')}
          </button>
          <div className="card-foot">
            <CardActions member={member} name={name} workoutExercises={workoutExercises} />
          </div>
        </>
      )}
    </section>
  )
}

const LETTERS = 'ABCDEFGHIJ'

/**
 * A superset as one card: its exercises on top (A, B…), then its rounds, done in turn. Each round
 * has a row per exercise (and its drops) and one check that ticks them all off and starts the rest.
 */
function SupersetCard({
  members,
  workoutSets,
  workoutExercises,
  slotId,
  done,
  collapsed,
  onToggle,
  dragHandle,
  onSplit,
}: {
  members: Member[]
  workoutSets: SetEntry[]
  workoutExercises: WorkoutExercise[]
  /** Where the card is on the screen (its slot's id), for the screen to follow it. */
  slotId: string
  /** Every exercise done. */
  done: boolean
  collapsed: boolean
  onToggle(): void
  dragHandle?: DragHandle
  /** Separates the superset between this exercise and the next. */
  onSplit(workoutExerciseId: string, slotId: string): void
}) {
  const prefs = usePrefs()
  const { t, unit, restAuto } = prefs
  const timer = useRestTimer()
  const { openExercise } = useNav()
  const past = useExercisePast(members)
  const names = members.map((m) => prefs.exName(m.exercise))
  const title = names.join(' + ')
  const rounds = supersetRounds(members.map((m) => ({ id: m.workoutExercise.id, sets: m.sets })))
  const at = new Map(members.map((m, j) => [m.workoutExercise.id, j]))
  const stepKg = fromDisplayWeight(WEIGHT_STEP[unit], unit)
  const roundsDone = rounds.filter(roundDone).length
  const roundsPlanned = rounds.length

  // rounds go in order: one waits for those above it, and a done one stays while one below is started
  const undoLocked = (k: number) => roundDone(rounds[k]) && rounds.slice(k + 1).some((r) => r.parts.some((p) => p.sets.some((s) => !s.pending)))
  // a round not done opens (to fill in and tick off) once the ones above are done: else the first to do
  const waitsFor = (k: number) => (roundDone(rounds[k]) ? undefined : rounds.slice(0, k).find((r) => !roundDone(r))?.n)
  const toggleRound = (k: number) => {
    const round = rounds[k]
    const wasDone = roundDone(round)
    const before = waitsFor(k)
    if (before !== undefined) {
      notify(t('workout.finishRoundFirst', { n: before }))
      return
    }
    if (undoLocked(k) || (!wasDone && !roundReady(round))) return
    playTick(!wasDone)
    // where the card is at the tap, before anything moves: the screen keeps it there if it finishes
    lastTick = { id: slotId, spot: screenSpot(slotId), at: Date.now() }
    const sets = round.parts.flatMap((p) => p.sets).filter((s) => (wasDone ? !s.pending : s.pending))
    void repo.setManyDone(
      sets.map((s) => s.id),
      !wasDone,
    )
    // the rest after a round: its last exercise's prescription, else the default
    // (none after the workout's last round)
    const last = workoutDoneAfter(
      workoutSets,
      workoutExercises,
      sets.map((s) => s.id),
    )
    if (!wasDone && restAuto && !last) timer.start(restSecondsAfter(members[members.length - 1].workoutExercise.id, workoutExercises))
  }
  // a new round for every exercise (one that had fewer sets catches up)
  const addRound = async () => {
    for (const [j, m] of members.entries()) {
      const own = supersetRounds([{ id: m.workoutExercise.id, sets: m.sets }]).length
      for (let n = own; n <= rounds.length; n++) await repo.addSet(members[j].workoutExercise.id)
    }
  }

  const tools = (
    <SupersetTools members={members} names={names} workoutExercises={workoutExercises} canSplit={!done} onSplit={(id) => onSplit(id, slotId)} />
  )
  // in the round under way, each exercise's name over its rows: the letters alone are far from the names
  const current = rounds.findIndex((r) => !roundDone(r))

  return (
    <section className={['card superset superset-card', collapsed && 'collapsed'].filter(Boolean).join(' ')}>
      <div className="card-header exercise-header">
        {dragHandle && <DragHandleButton handle={dragHandle} name={title} />}
        <h2 className="superset-title">
          {done && <DoneMark />}
          <span className="superset-tag">{t('superset.label')}</span>
        </h2>
        <CollapseToggle collapsed={collapsed} name={title} onToggle={onToggle} />
      </div>
      {members.map((m, j) => (
        <Fragment key={m.workoutExercise.id}>
        {/* the exercises close together, so the rounds start right below them (Separate is at the foot) */}
        <div className="superset-member">
          <div className="superset-member-head">
            <span className="member-letter" aria-hidden="true">
              {LETTERS[j]}
            </span>
            <h3>
              <button className="link-button" onClick={() => openExercise(m.exercise.id)}>
                {names[j]}
              </button>
            </h3>
          </div>
          {!collapsed && <PastLine target={m.workoutExercise.target} past={past[j]} />}
        </div>
        </Fragment>
      ))}
      {collapsed ? (
        <div className="card-foot">
          {roundsPlanned > 0 && <p className="muted small collapsed-summary">{t('workout.roundsDone', { done: roundsDone, total: roundsPlanned })}</p>}
          {tools}
        </div>
      ) : (
        <>
          {rounds.length > 0 && (
            <table className="sets rounds">
              <thead>
                <tr>
                  <th />
                  <th>{prefs.unit}</th>
                  <th>{t('workout.reps')}</th>
                  <th>
                    <span className="visually-hidden">{t('workout.done')}</span>
                  </th>
                  <th />
                </tr>
              </thead>
              {rounds.map((round, k) => {
                const isDoneRound = roundDone(round)
                const roundLabel = t('workout.round', { n: round.n })
                const named = k === current
                // the round's check spans its rows (each set and drop, and the names after the first)
                const rowCount = round.parts.reduce((n, p) => n + p.sets.length, 0) + (named ? round.parts.length - 1 : 0)
                const before = waitsFor(k)
                const tellBefore = before !== undefined ? () => notify(t('workout.finishRoundFirst', { n: before })) : undefined
                return (
                  <tbody key={round.n} className={isDoneRound ? 'round round-done' : 'round'}>
                    <tr className="round-head">
                      <th colSpan={5} scope="rowgroup">
                        {roundLabel}
                      </th>
                    </tr>
                    {round.parts.map((part, p) => {
                      const j = at.get(part.workoutExerciseId)!
                      const all = members[j].sets
                      const main = part.sets.find((s) => !s.drop) ?? part.sets[0]
                      return (
                        <Fragment key={part.workoutExerciseId}>
                          {named && (
                            // under the round's check (spanning from the first row), the name leaves its column free
                            <tr className="member-caption" aria-hidden="true">
                              <td colSpan={p === 0 ? 5 : 3}>
                                <span>
                                  {LETTERS[j]} · {names[j]}
                                </span>
                              </td>
                              {p > 0 && <td />}
                            </tr>
                          )}
                          {part.sets.map((s, i) => (
                            <tr key={s.id} className={[!s.pending && 'set-done', s.drop && 'set-drop'].filter(Boolean).join(' ') || undefined}>
                              <td className="set-index">
                                {s.drop ? (
                                  <span className="drop-mark" title={t('workout.drop')}>
                                    ↘<span className="drop-label">{t('workout.drop')}</span>
                                  </span>
                                ) : (
                                  <span className="member-letter small">{LETTERS[j]}</span>
                                )}
                                <PrTag pr={past[j].prMarks[all.indexOf(s)] ?? []} />
                                {!isDoneRound && i === part.sets.length - 1 && (
                                  <button
                                    className="add-drop-mini"
                                    onClick={() => void repo.addDropAfter(main.id, stepKg)}
                                    aria-label={t('workout.addDropAfterRound', { n: round.n, name: names[j] })}
                                  >
                                    ↳ {t('workout.addDropMini')}
                                  </button>
                                )}
                              </td>
                              <SetFields set={s} label={`${roundLabel} · ${names[j]}${s.drop ? ` · ${t('workout.drop')}` : ''}`} locked={tellBefore} />
                              {p === 0 && i === 0 && (
                                <td rowSpan={rowCount} className="round-check">
                                  <CheckButton
                                    checked={isDoneRound}
                                    locked={!isDoneRound && !!tellBefore}
                                    aria-label={`${roundLabel}: ${t('workout.done')}`}
                                    title={
                                      tellBefore ? t('workout.finishRoundFirst', { n: before! }) : undoLocked(k) ? t('workout.undoRoundInOrder') : undefined
                                    }
                                    disabled={undoLocked(k) || (!tellBefore && !isDoneRound && !roundReady(round))}
                                    onToggle={() => toggleRound(k)}
                                  />
                                </td>
                              )}
                              <td>
                                <button className="icon-button small-icon" aria-label={t('workout.deleteSet')} onClick={() => void repo.deleteSet(s.id)}>
                                  ✕
                                </button>
                              </td>
                            </tr>
                          ))}
                        </Fragment>
                      )
                    })}
                  </tbody>
                )
              })}
            </table>
          )}
          <button className="button" onClick={() => void addRound()}>
            + {t('workout.addRound')}
          </button>
          <div className="card-foot">{tools}</div>
        </>
      )}
    </section>
  )
}

function PrTag({ pr }: { pr: PrKind[] }) {
  const { t } = usePrefs()
  if (pr.length === 0) return null
  // a weight or 1RM record outranks a reps record: one tag, the detail in its title
  const repsOnly = pr.every((k) => k === 'reps')
  return (
    <span className={repsOnly ? 'tag pr pr-reps' : 'tag pr'} title={pr.map((k) => t(`pr.${k}`)).join(' · ')}>
      {t(repsOnly ? 'pr.badgeReps' : 'pr.badge')}
    </span>
  )
}

/** A set's weight and reps, filled in as it is done. */
function SetFields({ set, label, locked }: { set: SetEntry; label: string; locked?: () => void }) {
  const prefs = usePrefs()
  const { t, unit } = prefs
  return (
    <>
      <td>
        <NumberField
          ariaLabel={`${label}: ${unit}`}
          value={toDisplayWeight(set.weightKg, unit)}
          format={(v) => prefs.num(v)}
          onCommit={(v) => void repo.updateSet(set.id, { weightKg: fromDisplayWeight(v, unit) })}
          live
          locked={locked}
        />
      </td>
      <td>
        <NumberField
          integer
          ariaLabel={`${label}: ${t('workout.reps')}`}
          value={set.reps}
          format={(v) => String(v)}
          onCommit={(v) => void repo.updateSet(set.id, { reps: v })}
          live
          locked={locked}
        />
      </td>
    </>
  )
}

/**
 * A set and its drops: one set, filled in and ticked off together (one check along them all), then
 * where another drop would go.
 */
function SetGroupRows({
  group,
  n,
  prMarks,
  waitsFor,
  undoLocked,
  rests,
  restSeconds,
  stepKg,
}: {
  /** The set, then its drops. */
  group: SetEntry[]
  /** The set's number. */
  n: number
  prMarks: PrKind[][]
  /**
   * Sets are done in order: one opens (to fill in and tick off) once the ones above are done; until
   * then, the number of the first one still to do.
   */
  waitsFor?: number
  /** A done set cannot be unticked while one below it is done. */
  undoLocked: boolean
  /** Whether ticking it off starts the rest. */
  rests(): boolean
  restSeconds?: number
  stepKg: number
}) {
  const prefs = usePrefs()
  const { t, restAuto } = prefs
  const timer = useRestTimer()
  const done = group.every((x) => !x.pending)
  const ready = group.every((x) => x.reps > 0)
  const setLabel = `${t('workout.set')} ${n}`
  const tellBefore = waitsFor !== undefined ? () => notify(t('workout.finishSetFirst', { n: waitsFor })) : undefined
  const main = group.find((x) => !x.drop) ?? group[0]

  const toggle = () => {
    if (tellBefore) return tellBefore()
    // Ticking off a set with no reps makes no sense; leave it planned. And it goes in order.
    if (undoLocked || (!done && !ready)) return
    playTick(!done)
    // where the card is at the tap, before anything moves: the screen keeps it there if it finishes
    lastTick = { id: main.workoutExerciseId, spot: screenSpot(main.workoutExerciseId), at: Date.now() }
    void repo.setManyDone(
      group.filter((x) => (done ? !x.pending : x.pending)).map((x) => x.id),
      !done,
    )
    if (!done && restAuto && rests()) timer.start(restSeconds) // the routine's rest, else the default
  }

  return (
    <>
      {group.map((set, i) => {
        const label = `${setLabel}${set.drop ? ` · ${t('workout.drop')}` : ''}`
        return (
          <tr key={set.id} className={[!set.pending && 'set-done', set.drop && 'set-drop'].filter(Boolean).join(' ') || undefined}>
            <td className="set-index">
              {set.drop ? (
                <span className="drop-mark" title={t('workout.drop')}>
                  ↘<span className="drop-label">{t('workout.drop')}</span>
                </span>
              ) : (
                n
              )}
              <PrTag pr={prMarks[i]} />
              {/* where another drop would go: small, rarely used (not once the set is done; untick it first) */}
              {!done && i === group.length - 1 && (
                <button className="add-drop-mini" onClick={() => void repo.addDropAfter(main.id, stepKg)} aria-label={t('workout.addDropAfter', { n })}>
                  ↳ {t('workout.addDropMini')}
                </button>
              )}
            </td>
            <SetFields set={set} label={label} locked={tellBefore} />
            {i === 0 && (
              <td rowSpan={group.length} className="group-check">
                <CheckButton
                  checked={done}
                  locked={!done && !!tellBefore}
                  aria-label={`${setLabel}: ${t('workout.done')}`}
                  title={tellBefore ? t('workout.finishSetFirst', { n: waitsFor! }) : undoLocked ? t('workout.undoInOrder') : undefined}
                  disabled={undoLocked || (!tellBefore && !done && !ready)}
                  onToggle={toggle}
                />
              </td>
            )}
            <td>
              <button className="icon-button small-icon" aria-label={t('workout.deleteSet')} onClick={() => void repo.deleteSet(set.id)}>
                ✕
              </button>
            </td>
          </tr>
        )
      })}
    </>
  )
}
