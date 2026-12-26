import { repo } from '../data/instance'
import { askConfirm } from '../dialog'
import { isLongestRide, RIDE_ICON, rideApproximate, rideAverageKmh, rideKind, routeDrawing, type Ride } from '../domain/ride'
import { usePrefs } from '../prefsContext'
import { CardioCat } from './Cat'
import { Sheet } from './common'
import { rideClock, ridePace } from './rideClock'
import { Speed } from './Speed'
import { TrashIcon, TrashLabel } from './icons'
import { useFinishedRides } from './rides'

const [WIDTH, HEIGHT] = [320, 150]

/** A finished ride or run: its route, distance, time moving and average speed (`celebrate`: just finished). */
export function RideSummary({ rideId, celebrate, onClose }: { rideId: string; celebrate?: boolean; onClose(): void }) {
  const prefs = usePrefs()
  const { t, num } = prefs
  const rides = useFinishedRides()
  const ride = rides?.find((r) => r.id === rideId)
  if (!rides || !ride) return null
  const kind = rideKind(ride)
  const kindName = t(`ride.kind.${kind}`)
  const name = { kind: kindName.toLowerCase() }
  const route = routeDrawing(ride.track, WIDTH, HEIGHT, 14)
  const remove = async () => {
    if (!(await askConfirm(t('ride.confirmDelete', name), { confirmLabel: t('common.delete') }))) return
    onClose()
    await repo.deleteRide(ride.id)
  }
  return (
    <Sheet title={celebrate ? t('ride.done', { kind: kindName }) : kindName} onClose={onClose}>
      <div className="ride-summary">
        {celebrate && <CardioCat cat={prefs.cat} kind={kind} className="ride-cat" />}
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
            <Speed kmh={rideAverageKmh(ride)} />
          </div>
        </dl>
        {isLongestRide(ride, rides) && <p className="ride-longest">★ {t('ride.longest', name)}</p>}
        {rideApproximate(ride) && <p className="muted small">{t('ride.approximate', { distance: num(ride.gapM / 1000, 1) })}</p>}
        <button className="button primary large" onClick={onClose}>
          {t('common.close')}
        </button>
        {!celebrate && (
          <button className="button danger-text" onClick={() => void remove()}>
            <TrashLabel>{t('ride.delete', name)}</TrashLabel>
          </button>
        )}
      </div>
    </Sheet>
  )
}

/** A ride in the history, as a workout's card: its numbers, a button to delete it and its summary. */
export function RideCard({ ride, onOpen }: { ride: Ride; onOpen(): void }) {
  const prefs = usePrefs()
  const { t, num } = prefs
  const name = { kind: t(`ride.kind.${rideKind(ride)}`).toLowerCase() }
  return (
    <section className="card history-card">
      <button className="history-open" onClick={onOpen}>
        <span className="history-name">
          {RIDE_ICON[rideKind(ride)]} {t(`ride.kind.${rideKind(ride)}`)}{' '}
          <span className="history-chevron" aria-hidden="true">
            ›
          </span>
        </span>
        <span className="muted small">
          {prefs.time(ride.startedAt)} ·{' '}
          <span className="nowrap">
            {rideApproximate(ride) && '≈ '}
            {num(ride.distanceM / 1000, 2)} km
          </span>{' '}
          · <span className="nowrap">{t('history.duration', { minutes: Math.max(1, Math.round(ride.movingMs / 60000)) })}</span> ·{' '}
          <span className="nowrap">{num(rideAverageKmh(ride), 1)} km/h</span> · <span className="nowrap">{ridePace(rideAverageKmh(ride))} min/km</span>
        </span>
      </button>
      <div className="history-actions">
        <button
          className="icon-button danger-text"
          onClick={async () => (await askConfirm(t('ride.confirmDelete', name), { confirmLabel: t('common.delete') })) && void repo.deleteRide(ride.id)}
          aria-label={t('ride.delete', name)}
        >
          <TrashIcon />
        </button>
      </div>
    </section>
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
              {RIDE_ICON[rideKind(r)]} {rideApproximate(r) && '≈ '}
              {num(r.distanceM / 1000, 2)} km
              <span className="summary-sets">
                {when(r.startedAt)} · <span className="nowrap">{t('history.duration', { minutes: Math.max(1, Math.round(r.movingMs / 60000)) })}</span> · <span className="nowrap">{num(rideAverageKmh(r), 1)} km/h</span> · <span className="nowrap">{ridePace(rideAverageKmh(r))} min/km</span>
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
