import { ChevronIcon, LinkIcon, SwapLabel, TrashLabel } from './icons'
import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useRef, useState } from 'react'
import { repo } from '../data/instance'
import type { ExerciseTarget, Routine } from '../domain/types'
import { usePrefs } from '../prefsContext'
import { ExerciseProgressScreen } from '../screens/ExerciseProgressScreen'
import { Sheet } from './common'
import { ExercisePicker } from './ExercisePicker'
import { prescriptionSummary } from './prescriptionSummary'
import { cleanTarget } from '../domain/routineImport'
import { TargetFields } from './TargetFields'
import { groupsFromLinks, linksFromGroups } from '../domain/superset'
import { askConfirm } from '../dialog'
import { moveBlock } from '../domain/workoutOrder'
import { SwapExerciseSheet } from './SwapExerciseSheet'

/** How long a finger rests on an exercise before it can be dragged (as in a workout). */
const HOLD_MS = 400

/** A block (an exercise, or a superset) being dragged: from and to (block indices), how far it moved, its height. */
interface Drag {
  from: number
  to: number
  dy: number
  height: number
}

/** A new routine's starting content: a workout's exercises and supersets, to change before saving. */
export interface RoutineDraft {
  exerciseIds: string[]
  supersets: string[][]
  /** Each exercise's sets, reps and loads as done in the workout. */
  targets?: Record<string, ExerciseTarget>
  /** Exercises of the workout with no set done: kept, with a word of warning. */
  notDone?: string[]
}

/**
 * Create or edit a routine: its name, its exercises in order, and each one's prescription. A new
 * one may start from a draft (a workout saved as a routine), with a word on what a routine is.
 */
export function RoutineEditor({
  routine,
  draft,
  onClose,
  onSaved,
}: {
  routine?: Routine
  draft?: RoutineDraft
  onClose(): void
  onSaved?(name: string): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  const [name, setName] = useState(routine?.name ?? '')
  const [nameMissing, setNameMissing] = useState(false)
  const nameField = useRef<HTMLInputElement>(null)
  const [ids, setIds] = useState<string[]>(routine?.exerciseIds ?? draft?.exerciseIds ?? [])
  const [picking, setPicking] = useState(false)
  // the exercise being swapped for another
  const [swapping, setSwapping] = useState<string>()
  // the exercise whose page is open over the editor, which stays as it is underneath
  const [viewing, setViewing] = useState<string>()
  // exercises just added: the list scrolls down to them, at its end
  const scrollToEnd = useRef(false)
  useEffect(() => {
    if (picking || !scrollToEnd.current) return
    scrollToEnd.current = false
    const items = document.querySelectorAll('.routine-blocks > .exercise-block')
    items[items.length - 1]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [picking, ids])
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [targets, setTargets] = useState<Record<string, ExerciseTarget>>(routine?.targets ?? draft?.targets ?? {})
  // the exercise whose prescription is open for editing
  const [open, setOpen] = useState<string | null>(null)
  const [groups, setGroups] = useState<string[][]>(routine?.supersets ?? draft?.supersets ?? [])
  // what it held when opened, to ask before closing with changes not saved
  const [initial] = useState(() => JSON.stringify([routine?.name ?? '', routine?.exerciseIds ?? [], routine?.targets ?? {}, routine?.supersets ?? []]))
  const close = async () => {
    const changed = JSON.stringify([name, ids, targets, groups]) !== initial
    if (!changed || (await askConfirm(t('routines.discardEdits'), { confirmLabel: t('common.discard') }))) onClose()
  }

  const visible = ids.filter((id) => exerciseById.has(id))
  const links = linksFromGroups(visible, groups)
  const toggleLink = (index: number) => {
    const next = [...links]
    next[index] = !next[index]
    setGroups(groupsFromLinks(visible, next))
  }
  // blocks: an exercise on its own, or a superset's run; each exercise's block
  const blockList: number[][] = []
  visible.forEach((_, i) => (i > 0 && links[i - 1] ? blockList[blockList.length - 1].push(i) : blockList.push([i])))

  // Hold an exercise (or pull its handle), then drag it with its superset to another place, as in a workout
  const blockEls = useRef<(HTMLDivElement | null)[]>([])
  const [drag, setDrag] = useState<Drag | null>(null)
  const reorder = (from: number, to: number) =>
    setIds(moveBlock(blockList.map((b) => b.map((i) => ({ id: visible[i] }))), from, to))
  const beginDrag = (from: number, clientY: number): { move(clientY: number): void; end(): void } | null => {
    const els = blockEls.current.slice(0, blockList.length)
    const scroller = els[0]?.closest<HTMLElement>('.sheet-body')
    const rects = els.map((el) => el?.getBoundingClientRect())
    if (!scroller || rects.some((r) => !r)) return null
    const scrolled = () => scroller.scrollTop
    const s0 = scrolled()
    const mids = rects.map((r) => r!.top + r!.height / 2 + s0)
    const top = rects[from]!.top + s0
    const height = rects[from]!.height + 8
    const start = clientY + s0
    let pointerY = clientY
    let current: Drag = { from, to: from, dy: 0, height }
    let frame = 0
    const update = () => {
      const dy = pointerY + scrolled() - start
      // a block above goes below once the dragged top passes its middle; one below, once the dragged bottom does
      const to = mids.filter((m, j) => (j < from ? m < top + dy : j > from && m < top + dy + height - 8)).length
      current = { from, to, dy, height }
      setDrag(current)
    }
    // near the top or bottom of the sheet, the list scrolls along
    const scroll = () => {
      const box = scroller.getBoundingClientRect()
      const step = pointerY < box.top + 60 ? -10 : pointerY > box.bottom - 90 ? 10 : 0
      if (step) {
        scroller.scrollTop += step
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
        if (current.to !== current.from) reorder(current.from, current.to)
        setDrag(null)
      },
    }
  }
  // the handle: drags at once (mouse or finger), and moves with the arrow keys
  const startDrag = (from: number, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || blockList.length < 2) return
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
  const moveByKey = (k: number, e: React.KeyboardEvent) => {
    const to = e.key === 'ArrowUp' ? k - 1 : e.key === 'ArrowDown' ? k + 1 : -1
    if (to < 0 || to >= blockList.length) return
    e.preventDefault()
    reorder(k, to)
  }
  const holdToDrag = (k: number, e: React.TouchEvent<HTMLElement>) => {
    if (drag || e.touches.length !== 1 || blockList.length < 2) return
    if ((e.target as Element).closest('input, select, textarea, button:not(.routine-exercise-name > *), a, label, .drag-handle')) return
    const startX = e.touches[0].clientX
    const startY = e.touches[0].clientY
    let session: ReturnType<typeof beginDrag> = null
    const hold = setTimeout(() => {
      session = beginDrag(k, startY)
      if (session) navigator.vibrate?.(15)
    }, HOLD_MS)
    const move = (ev: TouchEvent) => {
      const touch = ev.touches[0]
      if (session) {
        ev.preventDefault() // the sheet does not scroll under the finger while dragging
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
  const shiftOf = (k: number): number => {
    if (!drag) return 0
    if (k === drag.from) return drag.dy
    if (drag.from < drag.to && k > drag.from && k <= drag.to) return -drag.height
    if (drag.to < drag.from && k >= drag.to && k < drag.from) return drag.height
    return 0
  }


  // Another exercise in its place, with its prescription (but not its loads: another machine, other loads)
  const swap = async (from: string, to: string) => {
    if (to !== from && ids.includes(to)) {
      const toName = exerciseById.get(to) ? prefs.exName(exerciseById.get(to)!) : ''
      if (!(await askConfirm(t('swap.alreadyInRoutine', { name: toName }), { confirmLabel: t('swap.button') }))) return
    }
    const { weightsPlan: _loads, ...kept } = targets[from] ?? {}
    replace(from, to, targets[from] && kept)
    setSwapping(undefined)
  }
  const replace = (from: string, to: string, target: ExerciseTarget | undefined) => {
    setIds(ids.flatMap((id) => (id === from ? [to] : id === to ? [] : [id])))
    setGroups(groups.map((g) => g.flatMap((id) => (id === from ? [to] : id === to ? [] : [id]))).filter((g) => g.length > 1))
    if (target) {
      const { [from]: _old, ...rest } = targets
      setTargets({ ...rest, [to]: target })
    }
  }

  if (swapping && exerciseById.get(swapping)) {
    return (
      <SwapExerciseSheet
        exercise={exerciseById.get(swapping)!}
        inWorkout={new Set(visible)}
        inRoutine
        onPick={(to) => swap(swapping, to)}
        onClose={() => setSwapping(undefined)}
      />
    )
  }

  if (picking) {
    return (
      <ExercisePicker
        inWorkout={new Set(visible)}
        onClose={() => setPicking(false)}
        addedTag={t('picker.inRoutine')}
        onPickMany={(picked) => {
          setIds([...visible, ...picked])
          scrollToEnd.current = picked.length > 0
          setPicking(false)
        }}
      />
    )
  }

  // Save stays on without a name: tapping it says what is missing, by the name field
  const canSave = visible.length > 0

  if (routine && confirmingDelete) {
    return <DeleteRoutineSheet routine={routine} onClose={() => setConfirmingDelete(false)} onDeleted={onClose} />
  }

  return (
    <>
    <Sheet title={routine ? t('routines.edit') : draft ? t('routines.saveFromWorkout') : t('routines.new')} onClose={close}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!canSave) return
          if (!name.trim()) {
            setNameMissing(true)
            nameField.current?.focus()
            return
          }
          const cleaned: Record<string, ExerciseTarget> = {}
          for (const id of visible) {
            const target = targets[id] && cleanTarget(targets[id])
            if (target) cleaned[id] = target
          }
          await repo.saveRoutine({ id: routine?.id, name, exerciseIds: visible, targets: cleaned, supersets: groupsFromLinks(visible, links) })
          onSaved?.(name.trim())
          onClose()
        }}
      >
        {draft && <p className="routine-draft-hint">{t('routines.saveFromWorkoutHint')}</p>}
        {draft?.notDone && visible.some((id) => draft.notDone!.includes(id)) && (
          <p className="routine-draft-warning">
            ⚠️ {t(visible.filter((id) => draft.notDone!.includes(id)).length === 1 ? 'routines.notDoneWarning.one' : 'routines.notDoneWarning')}
          </p>
        )}
        <label>
          {t('routines.name')}
          <input
            type="text"
            value={name}
            placeholder={t('routines.namePlaceholder')}
            enterKeyHint="done"
            ref={nameField}
            aria-invalid={nameMissing || undefined}
            onChange={(e) => {
              setName(e.target.value)
              setNameMissing(false)
            }}
          />
        </label>
        {nameMissing && <p className="error small">{t('exerciseForm.nameRequired')}</p>}

        {visible.length > 1 && <p className="muted small routine-drag-hint">{t('routines.dragHint')}</p>}
        {/* as in a workout: a card per exercise (one for a superset, with a stripe), joined or split between cards */}
        <div className="routine-blocks">
          {blockList.map((block, k) => {
            const lastIndex = block[block.length - 1]
            return (
              <div
                key={visible[block[0]]}
                ref={(el) => {
                  blockEls.current[k] = el
                }}
                className={['exercise-block', drag && (drag.from === k ? 'dragging' : 'making-room')].filter(Boolean).join(' ')}
                style={drag ? { transform: `translateY(${shiftOf(k)}px)` } : undefined}
                onTouchStart={(e) => holdToDrag(k, e)}
              >
                <div className={block.length > 1 ? 'block-cards superset-block' : 'block-cards'}>
                  <section className={block.length > 1 ? 'card routine-card superset' : 'card routine-card'}>
                    {block.map((i, m) => {
                      const id = visible[i]
                      const name = prefs.exName(exerciseById.get(id)!)
                      return (
                        <Fragment key={id}>
                        {/* between two exercises: the line where the superset can be separated (two at a time) */}
                        {m > 0 && (
                          <div className="superset-divider">
                            <button type="button" className="superset-link linked" aria-pressed onClick={() => toggleLink(block[m - 1])}>
                              {t('superset.unlink')}
                            </button>
                          </div>
                        )}
                        <div className="routine-member">
                          <div className="routine-exercise-row">
                            {m === 0 && blockList.length > 1 ? (
                              <button
                                type="button"
                                className="icon-button drag-handle"
                                aria-label={t('workout.dragHandle', { name })}
                                title={t('workout.dragHandle', { name })}
                                onPointerDown={(e) => startDrag(k, e)}
                                onKeyDown={(e) => moveByKey(k, e)}
                              >
                                <span aria-hidden="true">⠿</span>
                              </button>
                            ) : (
                              blockList.length > 1 && <span className="drag-handle-space" />
                            )}
                            <span className="routine-exercise-name">
                              <button type="button" className="link-button" onClick={() => setViewing(id)}>
                                {name}
                              </button>
                              {draft?.notDone?.includes(id) && <span className="tag not-done-tag">{t('routines.notDoneTag')}</span>}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="link-button small routine-target-toggle"
                            aria-expanded={open === id}
                            onClick={() => setOpen(open === id ? null : id)}
                          >
                            {(targets[id] && prescriptionSummary(t, cleanTarget(targets[id]) ?? {}, prefs)) || t('target.add')}{' '}
                            <ChevronIcon open={open === id} />
                          </button>
                          {open === id && (
                            <TargetFields label={name} exerciseId={id} target={targets[id] ?? {}} onChange={(target) => setTargets({ ...targets, [id]: target })} />
                          )}
                          {/* as on a workout's card: two small links at the foot, away from the name */}
                          <div className="card-foot">
                            <div className="exercise-tools">
                              <button type="button" className="link-button exercise-tool" onClick={() => setSwapping(id)} aria-label={`${t('swap.button')}: ${name}`}>
                                <SwapLabel>{t('swap.button')}</SwapLabel>
                              </button>
                              <button
                                type="button"
                                className="link-button exercise-tool danger-text"
                                onClick={() => setIds(visible.filter((x) => x !== id))}
                                aria-label={`${t('workout.removeExercise')}: ${name}`}
                              >
                                <TrashLabel>{t('workout.removeExercise')}</TrashLabel>
                              </button>
                            </div>
                          </div>
                        </div>
                        </Fragment>
                      )
                    })}
                  </section>
                </div>
                {lastIndex < visible.length - 1 && (
                  <button type="button" className="superset-link" aria-pressed={false} onClick={() => toggleLink(lastIndex)}>
                    <LinkIcon />
                    {t('superset.link')}
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {routine && (
          <button
            type="button"
            className="button danger-text"
            onClick={() => setConfirmingDelete(true)}
          >
            <TrashLabel>{t('routines.delete')}</TrashLabel>
          </button>
        )}
        {/* always in reach at the bottom, however long the list gets */}
        <div className="sticky-actions">
          <button type="button" className="button" onClick={() => setPicking(true)}>
            + {t('routines.addExercises')}
          </button>
          <button className="button primary" type="submit" disabled={!canSave}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Sheet>
    {/* over the whole screen, so what is being edited is not lost */}
    {viewing && (
      <div className="screen-over" key={viewing}>
        <ExerciseProgressScreen
          exerciseId={viewing}
          onBack={() => setViewing(undefined)}
          // merged there: the exercise kept takes the other's place in the routine
          onMerged={(kept, gone) => {
            if (ids.includes(kept)) setIds(ids.filter((id) => id !== gone))
            else if (ids.includes(gone)) replace(gone, kept, targets[gone])
            setViewing(kept)
          }}
        />
      </div>
    )}
    </>
  )
}

/**
 * Confirms deleting a routine. When its import added exercises to the catalogue, offers to delete
 * them too (built-ins never; see Repo.deleteRoutine for the ones that are kept or archived).
 */
export function DeleteRoutineSheet({ routine, onClose, onDeleted }: { routine: Routine; onClose(): void; onDeleted(): void }) {
  const prefs = usePrefs()
  const { t } = prefs
  const imported = useLiveQuery(() => repo.importedExercises(routine), [routine], [])
  const remove = async (withImportedExercises: boolean) => {
    await repo.deleteRoutine(routine.id, { withImportedExercises })
    onDeleted()
  }
  return (
    <Sheet title={t('routines.delete')} onClose={onClose}>
      <div className="form">
        <p>{t('routines.confirmDelete', { name: routine.name })}</p>
        {imported.length > 0 && (
          <>
            <p className="muted small">{t('routines.deleteImportedHint', { count: imported.length })}</p>
            <ul className="routine-plan muted small">
              {imported.map((e) => (
                <li key={e.id}>{prefs.exName(e)}</li>
              ))}
            </ul>
            <button type="button" className="button danger" onClick={() => void remove(true)}>
              <TrashLabel>{t('routines.deleteWithExercises')}</TrashLabel>
            </button>
          </>
        )}
        <button type="button" className={imported.length > 0 ? 'button danger-text' : 'button danger'} onClick={() => void remove(false)}>
          <TrashLabel>{imported.length > 0 ? t('routines.deleteOnlyRoutine') : t('routines.delete')}</TrashLabel>
        </button>
        <button type="button" className="button" onClick={onClose}>
          {t('common.cancel')}
        </button>
      </div>
    </Sheet>
  )
}
