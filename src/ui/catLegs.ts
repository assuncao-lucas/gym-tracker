// The legs of the cat on its bike or running (see CardioCat): hip to knee to foot, over one turn.

/** One moment of a leg: its line, where the foot is and how far its heel is up (degrees). */
export interface LegStep {
  d: string
  foot: string
  tilt: number
}

interface Place {
  x: number
  y: number
}

const THIGH = 18.5
const SHIN = 19.5
const STEPS = 16

/** The leg from the hip to a foot, its knee bent forward. */
function leg(hip: Place, foot: Place, tilt = 0): LegStep {
  const ankle = { x: foot.x - 1, y: foot.y - 3 }
  const [dx, dy] = [ankle.x - hip.x, ankle.y - hip.y]
  const d = Math.min(Math.hypot(dx, dy), THIGH + SHIN - 0.01)
  const bend = Math.acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d))
  const thigh = Math.atan2(dy, dx) - bend
  const knee = { x: hip.x + THIGH * Math.cos(thigh), y: hip.y + THIGH * Math.sin(thigh) }
  return {
    d: `M${hip.x} ${hip.y} Q${(knee.x + (knee.x - hip.x) * 0.25).toFixed(1)} ${knee.y.toFixed(1)} ${ankle.x.toFixed(1)} ${ankle.y.toFixed(1)}`,
    foot: `${foot.x.toFixed(1)} ${foot.y.toFixed(1)}`,
    tilt,
  }
}

/** A whole turn, from `start` (0 to 1) on. */
const turn = (step: (phase: number) => LegStep, start: number) => Array.from({ length: STEPS + 1 }, (_, i) => step((start + i / STEPS) % 1))

export const PEDALS = { x: 68, y: 90, crank: 7.5 }
/** The foot goes round with the pedal. */
const pedal = (phase: number) =>
  leg({ x: 61, y: 64 }, { x: PEDALS.x + PEDALS.crank * Math.cos(2 * Math.PI * phase), y: PEDALS.y + PEDALS.crank * Math.sin(2 * Math.PI * phase) })

const GROUND = 109
/** How much of a stride the foot is on the ground. */
const CONTACT = 0.38
const STRIDE = 15
/** The foot goes back along the ground, then up behind and forward through the air. */
const stride = (phase: number) => {
  const hip = { x: 55, y: 76 }
  if (phase < CONTACT) return leg(hip, { x: hip.x + 3 + STRIDE * (1 - (2 * phase) / CONTACT), y: GROUND })
  const air = (phase - CONTACT) / (1 - CONTACT)
  return leg(hip, { x: hip.x + 3 - STRIDE * Math.cos(Math.PI * air), y: GROUND - 21 * Math.sin(Math.PI * air ** 0.75) }, 55 * Math.sin(Math.PI * air ** 0.6) * (1 - air))
}

export const PEDALLING = { near: turn(pedal, 0), far: turn(pedal, 0.5) }
export const RUNNING = { near: turn(stride, 0), far: turn(stride, 0.5) }
