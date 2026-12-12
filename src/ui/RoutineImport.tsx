import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { repo } from '../data/instance'
import { cleanTarget, guessMuscleGroup, matchExercise, parseRoutineText } from '../domain/routineImport'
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
}

type State = { phase: 'reading' } | { phase: 'failed'; reason: 'unreadable' | 'empty' } | { phase: 'review'; name: string; rows: Row[] }

/**
 * Reads a routine from a trainer's PDF and lets the user check it before saving: each exercise
 * is matched to the catalogue (or will be created, in a guessed muscle group), with its
 * prescription.
 */
export function RoutineImport({ file, onClose }: { file: File; onClose(): void }) {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [])
  const [state, setState] = useState<State>({ phase: 'reading' })
  const [saving, setSaving] = useState(false)
  // the row whose prescription is open for editing
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      let lines: string[]
      try {
        lines = await readPdfLines(await file.arrayBuffer())
      } catch {
        if (!cancelled) setState({ phase: 'failed', reason: 'unreadable' })
        return
      }
      const parsed = parseRoutineText(lines)
      const known = await repo.listExercises()
      if (cancelled) return
      if (!parsed) return setState({ phase: 'failed', reason: 'empty' })
      setState({
        phase: 'review',
        name: parsed.name || file.name.replace(/\.pdf$/i, ''),
        rows: parsed.items.map((item) => {
          const match = matchExercise(known, item.name)
          return {
            name: item.name,
            choice: match?.id ?? NEW,
            group: match?.muscleGroup ?? guessMuscleGroup(item.name),
            target: item.target,
          }
        }),
      })
    })()
    return () => {
      cancelled = true
    }
  }, [file])

  const title = t('routineImport.title')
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
  // A new exercise that looks like ones already there is a conflict until the user picks one of
  // them or keeps it as new; saving waits for every conflict.
  const similarByRow = state.rows.map((row) => (row.choice === NEW ? findSimilarExercises(active, [row.name], new Set(), 3) : []))
  const conflicts = state.rows.filter((row, i) => similarByRow[i].length > 0 && !row.keepNew).length
  const canSave = state.name.trim() !== '' && state.rows.length > 0 && conflicts === 0 && !saving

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
                ? { newExercise: { name: r.name, muscleGroup: r.group }, target: cleanTarget(r.target) ?? {} }
                : { exerciseId: r.choice, target: cleanTarget(r.target) ?? {} },
            ),
          })
          onClose()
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
            const conflict = similar.length > 0 && !row.keepNew
            return (
              <li key={i} className={conflict ? 'import-row conflict' : 'import-row'}>
                <span className="import-source">{row.name}</span>
                <select
                  aria-label={`${row.name}: ${t('routineImport.exercise')}`}
                  value={row.choice}
                  onChange={(e) => update(i, { choice: e.target.value, keepNew: e.target.value === NEW })}
                >
                  <option value={NEW}>{t('routineImport.createNew', { name: row.name })}</option>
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
                {row.choice === NEW && (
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
                {conflict && (
                  <div className="import-similar" role="group" aria-label={t('routineImport.conflict')}>
                    <span className="import-conflict-title">{t('routineImport.conflict')}</span>
                    {similar.map((e) => (
                      <button key={e.id} type="button" className="add-drop" onClick={() => update(i, { choice: e.id })}>
                        {prefs.exName(e)}
                      </button>
                    ))}
                    <button type="button" className="add-drop keep-new" onClick={() => update(i, { keepNew: true })}>
                      {t('routineImport.keepNew', { name: row.name })}
                    </button>
                  </div>
                )}
                {similar.length > 0 && row.keepNew && (
                  <span className="muted small">
                    {t('routineImport.keptNew')}{' '}
                    <button type="button" className="link-button small" onClick={() => update(i, { keepNew: false })}>
                      {t('routineImport.reviewSimilar')}
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  className="link-button small routine-target-toggle"
                  aria-expanded={open === i}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  {prescriptionSummary(t, cleanTarget(row.target) ?? {}, prefs) || t('target.add')}{' '}
                  <span aria-hidden="true">{open === i ? '▴' : '▾'}</span>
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
          <p className="import-blocked" role="status">
            {t('routineImport.unresolved', { count: conflicts })}
          </p>
        )}
        <button className="button primary" type="submit" disabled={!canSave}>
          {t('routineImport.save')}
        </button>
      </form>
    </Sheet>
  )
}
