import { usePrefs } from '../prefsContext'
import { ridePace } from './rideClock'

/** A speed in a tile of numbers, and under it the same as a pace; dashes while there is none. */
export function Speed({ kmh }: { kmh: number | undefined }) {
  const { num } = usePrefs()
  return (
    <>
      <dd>
        {kmh === undefined ? '–' : num(kmh, 1)} <span className="summary-unit">km/h</span>
      </dd>
      <dd className="ride-pace">
        {ridePace(kmh)} <span className="summary-unit">min/km</span>
      </dd>
    </>
  )
}
