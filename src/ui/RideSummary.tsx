import { repo } from '../data/instance'
import { askConfirm } from '../dialog'
import { isLongestRide, rideApproximate, rideAverageKmh, routeDrawing, type Ride } from '../domain/ride'
import { usePrefs } from '../prefsContext'
import { BikeCat } from './Cat'
import { Sheet } from './common'
import { rideClock } from './rideClock'
import { useFinishedRides } from './rides'

const [WIDTH, HEIGHT] = [320, 150]

/** A finished ride: its route, distance, time moving and average speed (`celebrate`: just finished). */
export function RideSummary({ rideId, celebrate, onClose }: { rideId: string; celebrate?: boolean; onClose(): void }) {
  const prefs = usePrefs()
  const { t, num } = prefs
  const rides = useFinishedRides()
  const ride = rides?.find((r) => r.id === rideId)
  if (!rides || !ride) return null
  const route = routeDrawing(ride.track, WIDTH, HEIGHT, 14)
  const remove = async () => {
    if (!(await askConfirm(t('ride.confirmDelete'), { confirmLabel: t('common.delete') }))) return
    onClose()
    await repo.db.rides.delete(ride.id)
  }
  return (
    <Sheet title={t(celebrate ? 'ride.done' : 'ride.title')} onClose={onClose}>
      <div className="ride-summary">
        {celebrate && <BikeCat cat={prefs.cat} className="ride-cat" />}
        <p className="muted small">
          {prefs.date(ride.startedAt)} · {prefs.time(ride.startedAt)}
        </p>
        {route && (
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="ride-route" aria-hidden="true">
            <path d={route.path} />
            <circle cx={route.start.x} cy={route.start.y} r="5" className="start" />
            <circle cx={route.end.x} cy={route.end.y} r="5" />
          </svg>
        )}
        <dl className="summary-stats ride-stats">
          <div>
            <dt>{t('ride.distance')}</dt>
            <dd>
              {rideApproximate(ride) && '≈ '}
              {num(ride.distanceM / 1000, 2)} <span className="summary-unit">km</span>
            </dd>
          </div>
          <div>
            <dt>{t('ride.moving')}</dt>
            <dd>{rideClock(ride.movingMs)}</dd>
          </div>
          <div>
            <dt>{t('ride.average')}</dt>
            <dd>
              {num(rideAverageKmh(ride), 1)} <span className="summary-unit">km/h</span>
            </dd>
          </div>
        </dl>
        {isLongestRide(ride, rides) && <p className="ride-longest">★ {t('ride.longest')}</p>}
        {rideApproximate(ride) && <p className="muted small">{t('ride.approximate', { distance: num(ride.gapM / 1000, 1) })}</p>}
        <p className="muted small">{t('ride.onlyHere')}</p>
        <button className="button primary large" onClick={onClose}>
          {t('common.close')}
        </button>
        {!celebrate && (
          <button className="button danger-text" onClick={() => void remove()}>
            {t('ride.delete')}
          </button>
        )}
      </div>
    </Sheet>
  )
}

/** Rides in a list, each opening its summary. */
export function RideList({ rides, when, onOpen }: { rides: readonly Ride[]; when(ms: number): string; onOpen(id: string): void }) {
  const { t, num } = usePrefs()
  return (
    <ul className="week-workouts">
      {rides.map((r) => (
        <li key={r.id}>
          <button onClick={() => onOpen(r.id)}>
            <span>
              🚲 {rideApproximate(r) && '≈ '}
              {num(r.distanceM / 1000, 2)} km
              <span className="summary-sets">
                {when(r.startedAt)} · <span className="nowrap">{t('history.duration', { minutes: Math.max(1, Math.round(r.movingMs / 60000)) })}</span> · <span className="nowrap">{num(rideAverageKmh(r), 1)} km/h</span>
              </span>
            </span>
            <span className="muted" aria-hidden="true">
              ›
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
