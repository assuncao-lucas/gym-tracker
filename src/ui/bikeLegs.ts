// The pedalling cat's legs (see BikeCat): hip to knee to foot, the foot going round with the pedal.

export const PEDALS = { x: 68, y: 90, crank: 7.5 }
const HIP = { x: 61, y: 64 }
const THIGH = 18.5
const SHIN = 19.5
const STEPS = 16

function leg(angle: number) {
  const foot = { x: PEDALS.x + PEDALS.crank * Math.cos(angle), y: PEDALS.y + PEDALS.crank * Math.sin(angle) }
  const ankle = { x: foot.x - 1, y: foot.y - 3 }
  const [dx, dy] = [ankle.x - HIP.x, ankle.y - HIP.y]
  const d = Math.min(Math.hypot(dx, dy), THIGH + SHIN - 0.01)
  const bend = Math.acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d))
  const thigh = Math.atan2(dy, dx) - bend
  const knee = { x: HIP.x + THIGH * Math.cos(thigh), y: HIP.y + THIGH * Math.sin(thigh) }
  return {
    d: `M${HIP.x} ${HIP.y} Q${(knee.x + (knee.x - HIP.x) * 0.25).toFixed(1)} ${knee.y.toFixed(1)} ${ankle.x.toFixed(1)} ${ankle.y.toFixed(1)}`,
    foot: `${foot.x.toFixed(1)} ${foot.y.toFixed(1)}`,
  }
}

/** One turn of the pedal, from `start` radians. */
const turn = (start: number) => Array.from({ length: STEPS + 1 }, (_, i) => leg(start + (2 * Math.PI * i) / STEPS))

export const NEAR_LEG = turn(0)
export const FAR_LEG = turn(Math.PI)
