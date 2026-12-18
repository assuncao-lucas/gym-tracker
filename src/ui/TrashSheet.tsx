import { useLiveQuery } from 'dexie-react-hooks'
import { repo } from '../data/instance'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { TRASH_DAYS } from './trash'
import { askConfirm } from '../dialog'
import { TrashIcon } from './icons'

/** The trash: workouts deleted lately, each with what it held and a button to bring it back. */
export function TrashSheet({ since, onClose }: { since: number; onClose(): void }) {
  const prefs = usePrefs()
  const { t } = prefs
  const data = useLiveQuery(async () => {
    // every exercise, those deleted since included, so each name is found
    const [deleted, exercises] = await Promise.all([repo.deletedWorkouts(since), repo.db.exercises.toArray()])
    const names = new Map(exercises.map((e) => [e.id, prefs.exName(e)]))
    return { deleted, names }
  }, [since])
  if (!data) return null
  // an empty trash has nothing left to say: it closes once its last workout is gone
  const closeIfEmpty = async () => {
    if ((await repo.deletedWorkouts(since)).length === 0) onClose()
  }
  const purge = async (ids: string[], message: string) => {
    if (!(await askConfirm(message, { confirmLabel: t('trash.purge') }))) return
    await repo.purgeWorkouts(ids)
    await closeIfEmpty()
  }
  const restore = async (id: string) => {
    await repo.restoreWorkout(id)
    await closeIfEmpty()
  }
  return (
    <Sheet title={t('trash.title')} onClose={onClose}>
      <p className="muted small">{t('trash.hint', { days: TRASH_DAYS })}</p>
      {/* first, so a long list need not be scrolled to its end */}
      {data.deleted.length > 0 && (
        <button
          className="button danger-text trash-empty"
          onClick={() =>
            void purge(
              data.deleted.map((d) => d.workout.id),
              data.deleted.length === 1 ? t('trash.confirmEmptyOne') : t('trash.confirmEmpty', { count: data.deleted.length }),
            )
          }
        >
          <TrashIcon />
          {t('trash.empty.button')}
        </button>
      )}
      {data.deleted.length === 0 ? (
        <p className="muted center">{t('trash.empty')}</p>
      ) : (
        <ul className="trash-list">
          {data.deleted.map(({ workout: w, exerciseIds, sets }) => (
            <li key={w.id} className="card trash-item">
              <div className="trash-text">
                <strong>
                  {prefs.date(w.startedAt)} · {prefs.time(w.startedAt)}
                </strong>
                <span className="small">{exerciseIds.map((id) => data.names.get(id) ?? '?').join(', ')}</span>
                <span className="muted small">
                  {t('history.sets', { count: sets })} · {t('trash.deletedOn', { date: prefs.date(w.deletedAt!) })}
                </span>
              </div>
              <div className="trash-actions">
                <button className="button small" onClick={() => void restore(w.id)}>
                  {t('trash.restore')}
                </button>
                <button
                  className="icon-button danger-text"
                  aria-label={t('trash.purgeOne')}
                  onClick={() => void purge([w.id], t('trash.confirmPurgeOne', { date: prefs.date(w.startedAt) }))}
                >
                  <TrashIcon />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
