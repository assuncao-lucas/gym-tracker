import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import type { Exercise } from '../domain/types'
import { exerciseName, findSimilarExercises, LANGUAGES } from '../i18n/translate'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { groupByMuscle, matchesSearch } from './exerciseList'

/**
 * Merges `exercise` with another one that is the same exercise: pick the other one (similar names
 * first), choose which name stays, and everything moves to it (see Repo.mergeExercises).
 */
export function MergeExerciseSheet({
  exercise,
  allExercises,
  onClose,
  onMerged,
}: {
  exercise: Exercise
  allExercises: readonly Exercise[]
  onClose(): void
  onMerged(keptId: string): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const [query, setQuery] = useState('')
  const [other, setOther] = useState<Exercise>()

  // only the same muscle group merges; a built-in is never merged away into one of the user's
  // (Repo.mergeExercises): the other way round, the built-in is kept
  const others = allExercises.filter((e) => e.id !== exercise.id)
  const candidates = others.filter((e) => e.muscleGroup === exercise.muscleGroup)
  const elsewhere = others.filter((e) => e.muscleGroup !== exercise.muscleGroup)

  if (other) return <ConfirmMerge exercise={exercise} other={other} onBack={() => setOther(undefined)} onClose={onClose} onMerged={onMerged} />

  const names = LANGUAGES.map((lang) => exerciseName(lang, exercise))
  const similar = query.trim() ? [] : findSimilarExercises(candidates, names, new Set(), 5)
  // in another group: shown (not to pick) when searched for or with a similar name, saying why
  const otherGroups = query.trim()
    ? elsewhere.filter((e) => matchesSearch(prefs, e, query))
    : findSimilarExercises(elsewhere, names, new Set(), 5)
  const groups = groupByMuscle(
    prefs,
    candidates.filter((e) => matchesSearch(prefs, e, query)),
  )
  const row = (e: Exercise) => (
    <li key={e.id}>
      <button className="list-row" onClick={() => setOther(e)}>
        <span>{prefs.exName(e)}</span>
        {e.archived && <span className="tag">{t('exercises.archived')}</span>}
      </button>
    </li>
  )

  return (
    <Sheet title={t('merge.title')} onClose={onClose}>
      <p className="muted">{t('merge.pick', { name: prefs.exName(exercise) })}</p>
      <input className="search" type="search" placeholder={t('common.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
      {similar.length > 0 && (
        <section>
          <h3 className="group-title">{t('merge.similar')}</h3>
          <ul className="list">{similar.map(row)}</ul>
        </section>
      )}
      {groups.map(([group, list]) => (
        <section key={group}>
          <h3 className="group-title">{t(`muscle.${group}`)}</h3>
          <ul className="list">{list.map(row)}</ul>
        </section>
      ))}
      {otherGroups.length > 0 && (
        <section>
          <h3 className="group-title">{t('merge.otherGroups')}</h3>
          <p className="muted small">{t('merge.sameGroupOnly', { group: t(`muscle.${exercise.muscleGroup}`) })}</p>
          <ul className="list">
            {otherGroups.map((e) => (
              <li key={e.id}>
                <button className="list-row" disabled>
                  <span>{prefs.exName(e)}</span>
                  <span className="muted small">{t(`muscle.${e.muscleGroup}`)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  )
}

function ConfirmMerge({
  exercise,
  other,
  onBack,
  onClose,
  onMerged,
}: {
  exercise: Exercise
  other: Exercise
  onBack(): void
  onClose(): void
  onMerged(keptId: string): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  // one built-in: it is the one kept; two: either, the other is archived
  const builtins = [exercise, other].filter((e) => e.builtinKey)
  const builtin = builtins.length === 1 ? builtins[0] : undefined
  const [keepId, setKeepId] = useState((builtin ?? exercise).id)
  const [busy, setBusy] = useState(false)
  const kept = keepId === exercise.id ? exercise : other
  const gone = keepId === exercise.id ? other : exercise
  const usage = useLiveQuery(() => repo.exerciseUsage(gone.id), [gone.id])

  return (
    <Sheet title={t('merge.title')} onClose={onClose}>
      <div className="form">
        <h3 className="group-title">{t('merge.keep')}</h3>
        <ul className="list">
          {[exercise, other].map((e) => {
            const ticked = e.id === keepId
            return (
              <li key={e.id}>
                <button
                  className={ticked ? 'list-row ticked' : 'list-row'}
                  aria-pressed={ticked}
                  disabled={builtin !== undefined && e !== builtin}
                  onClick={() => setKeepId(e.id)}
                >
                  <span>{prefs.exName(e)}</span>
                  <span className={ticked ? 'pick-check ticked' : 'pick-check'} aria-hidden="true">
                    {ticked ? '✓' : ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {builtin && <p className="muted small">{t('merge.builtinKept')}</p>}
        {builtins.length === 2 && <p className="muted small">{t('merge.builtinArchived')}</p>}
        {usage && (
          <p>
            {t('merge.moves', {
              workouts: usage.workouts,
              routines: usage.routines,
              from: prefs.exName(gone),
              into: prefs.exName(kept),
            })}
          </p>
        )}
        <p className="merge-warning small">{t('merge.irreversible')}</p>
        <div className="button-column">
          <button
            className="button primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await repo.mergeExercises(gone.id, kept.id)
              onMerged(kept.id)
            }}
          >
            {t('merge.confirm')}
          </button>
          <button className="button" onClick={onBack}>
            {t('common.back')}
          </button>
        </div>
      </div>
    </Sheet>
  )
}
