import { ChevronIcon, PencilIcon } from './icons'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { repo } from '../data/instance'
import { cleanTarget, guessMuscleGroup, matchExercise, parseRoutineText } from '../domain/routineImport'
import type { SheetRoutine } from '../domain/sheetImport'
import { MUSCLE_GROUPS, type ExerciseTarget, type MuscleGroup } from '../domain/types'
import { findSimilarExercises } from '../i18n/translate'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { groupByMuscle } from './exerciseList'
import { readPdfLines } from './pdfText'
import { prescriptionDetails, prescriptionSummary } from './prescriptionSummary'
import { TargetFields } from './TargetFields'

const NEW = 'new'

interface Row {
  /** The name on the sheet. */
  name: string
  /** An exercise id, or NEW to create one with the sheet's name. */
  choice: string
  group: MuscleGroup
  target: ExerciseTarget
  /** The user chose to create it even though similar exercises exist. */
  keepNew?: boolean
  /** The name to create it with, when the user changed the sheet's (e.g. into something more formal). */
  newName?: string
  /** Found in the catalogue under its own name: no similar ones to offer. */
  matched?: boolean
}

/** What to import: a trainer's PDF ("O Personal Digital"), or routines read from the sheet template. */
export type ImportSource = { kind: 'pdf'; file: File } | { kind: 'sheet'; routines: SheetRoutine[] }

interface Review {
  phase: 'review'
  name: string
  rows: Row[]
  supersets: number[][]
  /** Which routine of the source this is (0-based), of how many. */
  index: number
  total: number
}

type State = { phase: 'reading' } | { phase: 'failed'; reason: 'unreadable' | 'empty' } | Review

/** Rows for a routine's items: each matched to the catalogue, or to be created in a guessed group. */
async function reviewOf(routine: SheetRoutine, name: string, index: number, total: number): Promise<Review> {
  const known = await repo.listExercises()
  return {
    phase: 'review',
    name,
    index,
    total,
    supersets: routine.supersets,
    rows: routine.items.map((item) => {
      const match = matchExercise(known, item.name)
      return { name: item.name, choice: match?.id ?? NEW, group: match?.muscleGroup ?? guessMuscleGroup(item.name), target: item.target, matched: !!match }
    }),
  }
}

/**
 * Reads routines from a trainer's PDF or from the sheet template and lets the user check each one
 * before saving: each exercise is matched to the catalogue (or will be created, in a guessed muscle
 * group), with its prescription. Several routines are reviewed one after the other.
 */
export function RoutineImport({ source, onClose }: { source: ImportSource; onClose(): void }) {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [])
  const [state, setState] = useState<State>({ phase: 'reading' })
  const [saving, setSaving] = useState(false)
  // the row whose prescription is open for editing
  const [open, setOpen] = useState<number | null>(null)
  // rows (with similar exercises) whose full catalogue list is open
  const [browsing, setBrowsing] = useState<ReadonlySet<number>>(new Set())
  // the row whose new exercise's name is being changed
  const [renaming, setRenaming] = useState<number | null>(null)

  // the routines to review, in order (one for a PDF)
  const [routines, setRoutines] = useState<SheetRoutine[]>([])
  const nameOf = (routine: SheetRoutine, i: number, total: number) =>
    routine.name || (total > 1 ? t('sheetImport.defaultNameN', { n: i + 1 }) : t('sheetImport.defaultName'))

  useEffect(() => {
    let cancelled = false
    void (async () => {
      let list: SheetRoutine[]
      if (source.kind === 'sheet') list = source.routines
      else {
        let lines: string[]
        try {
          lines = await readPdfLines(await source.file.arrayBuffer())
        } catch {
          if (!cancelled) setState({ phase: 'failed', reason: 'unreadable' })
          return
        }
        const parsed = parseRoutineText(lines)
        if (!parsed) {
          if (!cancelled) setState({ phase: 'failed', reason: 'empty' })
          return
        }
        list = [{ ...parsed, name: parsed.name || source.file.name.replace(/\.pdf$/i, '') }]
      }
      const review = await reviewOf(list[0], nameOf(list[0], 0, list.length), 0, list.length)
      if (cancelled) return
      setRoutines(list)
      setState(review)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per source
  }, [source])

  const title = state.phase === 'review' && state.total > 1 ? `${t('routineImport.title')} (${state.index + 1}/${state.total})` : t('routineImport.title')
  if (state.phase !== 'review' || !exercises) {
    return (
      <Sheet title={title} onClose={onClose}>
        <p className={state.phase === 'failed' ? 'error' : 'muted'}>
          {state.phase === 'failed'
            ? t(state.reason === 'empty' ? 'routineImport.empty' : 'routineImport.unreadable')
            : t('routineImport.reading')}
        </p>
      </Sheet>
    )
  }

  const update = (i: number, patch: Partial<Row>) =>
    setState({ ...state, rows: state.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
  const active = exercises.filter((e) => !e.archived)
  const groups = groupByMuscle(prefs, active)
  // A name not in the catalogue that looks like exercises already there is a conflict until the user
  // picks one of them (or another) or chooses to create it; saving waits for every conflict.
  const similarByRow = state.rows.map((row) => (row.matched ? [] : findSimilarExercises(active, [row.name], new Set(), 3)))
  const isConflict = (row: Row, i: number) => similarByRow[i].length > 0 && row.choice === NEW && !row.keepNew
  const conflicts = state.rows.filter(isConflict).length
  const keepAllNew = () => setState({ ...state, rows: state.rows.map((row, i) => (isConflict(row, i) ? { ...row, keepNew: true } : row)) })
  // from the warning at the bottom: bring a conflict into view and put the focus on its first choice
  const goToRow = (i: number) => {
    const el = document.getElementById(`import-row-${i}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.querySelector<HTMLInputElement>('input[type="radio"]')?.focus({ preventScroll: true })
  }
  const canSave = state.name.trim() !== '' && state.rows.length > 0 && conflicts === 0 && !saving
  const last = state.index + 1 >= state.total
  // the next routine (its exercises are matched again, so ones just created are reused), or done
  const next = async () => {
    if (last) return onClose()
    const i = state.index + 1
    setOpen(null)
    setState(await reviewOf(routines[i], nameOf(routines[i], i, state.total), i, state.total))
    setSaving(false)
  }
  const inSuperset = new Set(state.supersets.flatMap((run) => run.slice(1)))
  // the name a new exercise gets: the sheet's, unless changed (into something more formal)
  const newName = (row: Row) => row.newName?.trim() || row.name
  const renameButton = (i: number) => (
    <button
      type="button"
      className="icon-button import-rename"
      aria-label={t('routineImport.rename')}
      onClick={() => {
        update(i, { choice: NEW, keepNew: true })
        setRenaming(i)
      }}
    >
      <PencilIcon />
    </button>
  )

  return (
    <Sheet title={title} onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!canSave) return
          setSaving(true)
          await repo.importRoutine({
            name: state.name,
            items: state.rows.map((r) =>
              r.choice === NEW
                ? { newExercise: { name: r.newName?.trim() || r.name, muscleGroup: r.group }, target: cleanTarget(r.target) ?? {} }
                : { exerciseId: r.choice, target: cleanTarget(r.target) ?? {} },
            ),
            supersets: state.supersets,
          })
          await next()
        }}
      >
        <label>
          {t('routines.name')}
          <input type="text" value={state.name} enterKeyHint="done" onChange={(e) => setState({ ...state, name: e.target.value })} />
        </label>
        <p className="muted small">{t('routineImport.hint')}</p>

        <ol className="list import-rows">
          {state.rows.map((row, i) => {
            const similar = similarByRow[i]
            const conflict = isConflict(row, i)
            // with similar exercises: a choice between them and a new one; the full list on request
            const choosing = similar.length > 0
            const listed = !choosing || browsing.has(i) || (row.choice !== NEW && !similar.some((e) => e.id === row.choice))
            return (
              <li key={i} id={`import-row-${i}`} className={conflict ? 'import-row conflict' : 'import-row'}>
                {inSuperset.has(i) && <span className="muted small import-superset">{t('routineImport.superset')}</span>}
                <span className="import-source">{row.name}</span>
                {choosing && (
                  <fieldset className="import-choice">
                    <legend className={conflict ? 'import-choice-title conflict' : 'import-choice-title'}>{t('routineImport.whichOne')}</legend>
                    {similar.map((e) => (
                      <label key={e.id} className="import-option">
                        <input type="radio" name={`import-${i}`} checked={row.choice === e.id} onChange={() => update(i, { choice: e.id, keepNew: false })} />
                        <span className="import-option-body">
                          <span>
                            <span className="muted small">{t('routineImport.useExisting')}</span> <strong>{prefs.exName(e)}</strong>
                          </span>
                        </span>
                      </label>
                    ))}
                    <label className="import-option">
                      <input type="radio" name={`import-${i}`} checked={row.choice === NEW && !!row.keepNew} onChange={() => update(i, { choice: NEW, keepNew: true })} />
                      <span className="import-option-body">
                        <span className="import-new-name">
                          <span>
                            <span className="muted small">{t('routineImport.createNewLabel')}</span> <strong>{newName(row)}</strong>
                          </span>
                          {renameButton(i)}
                        </span>
                        {row.choice === NEW && row.keepNew && (
                          <select
                            aria-label={`${row.name}: ${t('exerciseForm.muscleGroup')}`}
                            value={row.group}
                            onChange={(e) => update(i, { group: e.target.value as MuscleGroup })}
                          >
                            {MUSCLE_GROUPS.map((g) => (
                              <option key={g} value={g}>
                                {t(`muscle.${g}`)}
                              </option>
                            ))}
                          </select>
                        )}
                      </span>
                    </label>
                    {!listed && (
                      <button type="button" className="link-button small import-browse" onClick={() => setBrowsing(new Set(browsing).add(i))}>
                        {t('routineImport.otherExercise')}
                      </button>
                    )}
                  </fieldset>
                )}
                {listed && (
                  <span className="import-new-name">
                  <select
                    aria-label={`${row.name}: ${t('routineImport.exercise')}`}
                    value={row.choice}
                    onChange={(e) => update(i, { choice: e.target.value, keepNew: e.target.value === NEW })}
                  >
                    <option value={NEW}>{t('routineImport.createNew', { name: newName(row) })}</option>
                    {groups.map(([group, list]) => (
                      <optgroup key={group} label={t(`muscle.${group}`)}>
                        {list.map((e) => (
                          <option key={e.id} value={e.id}>
                            {prefs.exName(e)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  {row.choice === NEW && renameButton(i)}
                  </span>
                )}
                {row.choice === NEW && !choosing && (
                  <select
                    aria-label={`${row.name}: ${t('exerciseForm.muscleGroup')}`}
                    value={row.group}
                    onChange={(e) => update(i, { group: e.target.value as MuscleGroup })}
                  >
                    {MUSCLE_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {t(`muscle.${g}`)}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  className="link-button small routine-target-toggle"
                  aria-expanded={open === i}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  {prescriptionSummary(t, cleanTarget(row.target) ?? {}, prefs) || t('target.add')}{' '}
                  <ChevronIcon open={open === i} />
                </button>
                {open === i ? (
                  <TargetFields label={row.name} exerciseId={row.choice === NEW ? undefined : row.choice} target={row.target} onChange={(target) => update(i, { target })} />
                ) : (
                  prescriptionDetails(t, cleanTarget(row.target) ?? {}).map((line, j) => (
                    <span key={j} className="muted small prescription-notes">
                      {line}
                    </span>
                  ))
                )}
              </li>
            )
          })}
        </ol>

        {conflicts > 0 && (
          <div className="import-warning" role="status">
            <p>{conflicts === 1 ? t('routineImport.conflictsOne') : t('routineImport.conflicts', { count: conflicts })}</p>
            <ul className="import-conflict-list">
              {state.rows.map((row, i) =>
                isConflict(row, i) ? (
                  <li key={i}>
                    <button type="button" className="link-button" onClick={() => goToRow(i)}>
                      {row.name} <span aria-hidden="true">↑</span>
                    </button>
                  </li>
                ) : null,
              )}
            </ul>
            <button type="button" className="button small" onClick={keepAllNew}>
              {conflicts === 1 ? t('routineImport.keepOneNew') : t('routineImport.keepAllNew')}
            </button>
          </div>
        )}
        <button className="button primary" type="submit" disabled={!canSave}>
          {t(last ? 'routineImport.save' : 'routineImport.saveNext')}
        </button>
        {!last && (
          <button className="button" type="button" disabled={saving} onClick={() => void next()}>
            {t('routineImport.skip')}
          </button>
        )}
      </form>
      {renaming !== null && state.rows[renaming] && (
        <RenameSheet
          source={state.rows[renaming].name}
          name={newName(state.rows[renaming])}
          onSave={(name) => {
            update(renaming, { newName: name })
            setRenaming(null)
          }}
          onClose={() => setRenaming(null)}
        />
      )}
    </Sheet>
  )
}

/**
 * Changes the name a new exercise gets (the sheet's, at first). A sheet of its own, with nothing
 * else in it, so the iPhone keyboard covers nothing to read.
 */
function RenameSheet({ source, name, onSave, onClose }: { source: string; name: string; onSave(name: string): void; onClose(): void }) {
  const { t } = usePrefs()
  const [value, setValue] = useState(name)
  // Save only once the name really changed
  const changed = value.trim() !== '' && value.trim() !== name
  return (
    <Sheet title={t('routineImport.rename')} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (changed) onSave(value.trim())
        }}
      >
        <p className="muted small">{t('routineImport.renameSource', { name: source })}</p>
        <label>
          {t('exerciseForm.name')}
          <input type="text" value={value} autoFocus enterKeyHint="done" onChange={(e) => setValue(e.target.value)} />
        </label>
        <div className="sheet-actions">
          <button type="button" className="button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="button primary" disabled={!changed}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Sheet>
  )
}
