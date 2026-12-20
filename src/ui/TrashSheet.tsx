import { useLiveQuery } from 'dexie-react-hooks'
import { repo } from '../data/instance'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { TRASH_DAYS } from './trash'
import { askConfirm } from '../dialog'
import { TrashIcon } from './icons'
import { RIDE_ICON, rideKind, type Ride } from '../domain/ride'
import { useRidesEnabled } from './rides'

/** The trash: workouts (and bike rides) deleted lately, each with what it held and a button to bring it back. */
export function TrashSheet({ since, onClose }: { since: number; onClose(): void }) {
  const prefs = usePrefs()
  const { t, num } = prefs
  const ridesEnabled = useRidesEnabled()
  const data = useLiveQuery(async () => {
    // every exercise, those deleted since included, so each name is found
    const [deleted, rides, exercises] = await Promise.all([
      repo.deletedWorkouts(since),
      ridesEnabled ? repo.deletedRides(since) : [],
      repo.db.exercises.toArray(),
    ])
    const names = new Map(exercises.map((e) => [e.id, prefs.exName(e)]))
    return { deleted, rides, names }
  }, [since, ridesEnabled])
  if (!data) return null
  const total = data.deleted.length + data.rides.length
  // an empty trash has nothing left to say: it closes once its last item is gone
  const closeIfEmpty = async () => {
    if ((await repo.deletedWorkouts(since)).length > 0) return
    if (!ridesEnabled || (await repo.deletedRides(since)).length === 0) onClose()
  }
  const purge = async (workoutIds: string[], rideIds: string[], message: string) => {
    if (!(await askConfirm(message, { confirmLabel: t('trash.purge') }))) return
    await repo.purgeWorkouts(workoutIds)
    await repo.purgeRides(rideIds)
    await closeIfEmpty()
  }
  const restore = async (id: string) => {
    await repo.restoreWorkout(id)
    await closeIfEmpty()
  }
  const restoreRide = async (id: string) => {
    await repo.restoreRide(id)
    await closeIfEmpty()
  }
  const purgeRide = (r: Ride) => t('trash.confirmPurgeRide', { kind: t(`ride.kind.${rideKind(r)}`).toLowerCase(), date: prefs.date(r.startedAt) })
  const emptyMessage = () => {
    if (data.rides.length === 0) return total === 1 ? t('trash.confirmEmptyOne') : t('trash.confirmEmpty', { count: total })
    return total === 1 ? purgeRide(data.rides[0]) : t('trash.confirmEmptyItems', { count: total })
  }
  return (
    <Sheet title={t('trash.title')} onClose={onClose}>
      <p className="muted small">{t(data.rides.length > 0 ? 'trash.hintRides' : 'trash.hint', { days: TRASH_DAYS })}</p>
      {/* first, so a long list need not be scrolled to its end */}
      {total > 0 && (
        <button
          className="button danger-text trash-empty"
          onClick={() =>
            void purge(
              data.deleted.map((d) => d.workout.id),
              data.rides.map((r) => r.id),
              emptyMessage(),
            )
          }
        >
          <TrashIcon />
          {t('trash.empty.button')}
        </button>
      )}
      {total === 0 ? (
        <p className="muted center">{t('trash.empty')}</p>
      ) : (
        <ul className="trash-list">
          {data.deleted.map(({ workout: w, exerciseIds, sets }) => (
            <li key={w.id} className="card trash-item">
              <div className="trash-text">
                <strong>
                  {prefs.date(w.startedAt)} · {prefs.time(w.startedAt)}
                </strong>
                <span className="small">🏋️ {exerciseIds.map((id) => data.names.get(id) ?? '?').join(', ')}</span>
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
                  onClick={() => void purge([w.id], [], t('trash.confirmPurgeOne', { date: prefs.date(w.startedAt) }))}
                >
                  <TrashIcon />
                </button>
              </div>
            </li>
          ))}
          {data.rides.map((r) => (
            <li key={r.id} className="card trash-item">
              <div className="trash-text">
                <strong>
                  {prefs.date(r.startedAt)} · {prefs.time(r.startedAt)}
                </strong>
                <span className="small">
                  {RIDE_ICON[rideKind(r)]} {t(`ride.kind.${rideKind(r)}`)} · {num(r.distanceM / 1000, 2)} km
                </span>
                <span className="muted small">{t('trash.deletedOn', { date: prefs.date(r.deletedAt!) })}</span>
              </div>
              <div className="trash-actions">
                <button className="button small" onClick={() => void restoreRide(r.id)}>
                  {t('trash.restore')}
                </button>
                <button
                  className="icon-button danger-text"
                  aria-label={t('trash.purgeOne')}
                  onClick={() => void purge([], [r.id], purgeRide(r))}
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
