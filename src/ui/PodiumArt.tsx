import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import type { CatId } from '../cats'
import { usePrefs } from '../prefsContext'
import { costumeOn } from '../domain/holidays'
import { Cat, ChampagneBucket } from './Cat'

/**
 * The podium scene at the foot of Settings. The word PumP is the podium: the first P is the top
 * step (the orange cat, pressing its record dumbbells), the last P the second (the tortoiseshell,
 * pressing one arm at a time) and "um" the third (the white one); the calico sleeps on the floor
 * beside it. The cats are the app's own, animated (still when the system asks for reduced motion).
 * At New Year one bucket of champagne stands on the floor left of the podium, for all of them.
 *
 * The podium takes the theme's accent, and its letters are cut out of it: they show the page
 * behind, inside a rim of the page's colour that fades downwards, so they follow the appearance
 * (see .podium-art in index.css). The app icon has the same lettering (pwa-assets.config.ts).
 */

const BASE = 436 // the letters' baseline
const FLOOR = 458 // the bottom of the podium
const PAD = 24 // room around the letters on each step
const LIFT_H = 0.99 // a lifting cat's height (to its feet) per unit of width
const RIM = 11 // the rim around each letter, in all (half on each side)
type Box = { x: number; y: number; w: number; h: number }
/** The New Year bucket's drawing (see ChampagneBucket): its width and height, and where its floor is. */
const BUCKET_SHAPE = { w: 28, h: 44, floor: 42 }
const BUCKET_W = 84 // its width on the podium

/** Letters as stroke paths (square-ended block letters), so no font is needed. */
function glyphP(left: number, H: number) {
  const r = H * 0.27
  const a = H * 0.62 - r
  return `M${left} ${BASE} V${BASE - H} H${left + a} A${r} ${r} 0 0 1 ${left + a} ${BASE - H + 2 * r} H${left}`
}
function glyphsUm(left: number, X: number, sw: number, gap: number) {
  const ru = X * 0.36
  const rm = X * 0.3
  const m0 = left + 2 * ru + sw + gap
  return {
    d:
      `M${left} ${BASE - X} V${BASE - ru} A${ru} ${ru} 0 0 0 ${left + 2 * ru} ${BASE - ru} V${BASE - X} M${left + 2 * ru} ${BASE - ru} V${BASE} ` +
      `M${m0} ${BASE - X} V${BASE} M${m0} ${BASE - X + rm} A${rm} ${rm} 0 0 1 ${m0 + 2 * rm} ${BASE - X + rm} V${BASE} M${m0 + 2 * rm} ${BASE - X + rm} A${rm} ${rm} 0 0 1 ${m0 + 4 * rm} ${BASE - X + rm} V${BASE}`,
    width: m0 + 4 * rm - left,
  }
}

type Placed = { cat: CatId; box: Box } & ({ pose: 'lift'; plates: number; alternate: boolean; delay: number } | { pose: 'sleep' })

function layout(withBucket: boolean) {
  // letter sizes: the winner's P is the biggest
  const H1 = 118
  const H2 = 86
  const X = 56
  const sw = (H: number) => H * 0.25
  const p1w = H1 * 0.62
  const p2w = H2 * 0.62
  const umGap = sw(H2) * 1.15 // room for the rims between u and m
  const umw = glyphsUm(0, X, sw(H2), umGap).width
  const widths = [Math.max(p1w + sw(H1) + 2 * PAD, 150), Math.max(umw + sw(H2) + 2 * PAD, 140), Math.max(p2w + sw(H2) + 2 * PAD, 140)]
  const steps = widths.map((w, i) => {
    const x1 = widths.slice(0, i).reduce((a, b) => a + b, 0)
    return { x1, x2: x1 + w, w, top: 0 }
  })
  steps[0].top = BASE - H1 - sw(H1) / 2 - 18
  steps[1].top = BASE - X - sw(H2) / 2 - 18
  steps[2].top = BASE - H2 - sw(H2) / 2 - 18
  const centre = (i: number) => (steps[i].x1 + steps[i].x2) / 2
  const letters = [
    { d: glyphP(centre(0) - p1w / 2, H1), sw: sw(H1) },
    { d: glyphsUm(centre(1) - umw / 2, X, sw(H2), umGap).d, sw: sw(H2) },
    { d: glyphP(centre(2) - p2w / 2, H2), sw: sw(H2) },
  ]

  const lifting = (cat: CatId, step: number, w: number, plates: number, alternate = false, delay = 0): Placed => ({
    cat,
    pose: 'lift',
    plates,
    alternate,
    delay,
    box: { x: centre(step) - 0.5 * w, y: steps[step].top - 6 - LIFT_H * w, w, h: w },
  })
  // the sleeping drawing (viewBox 14 18 106 82): floor at y 95, body centred near x 60
  const sleeping = (cat: CatId, cx: number, floor: number, w: number): Placed => {
    const k = w / 106
    return { cat, pose: 'sleep', box: { x: cx - 46 * k, y: floor - 77 * k, w, h: 82 * k } }
  }
  // back to front; the third cat starts a little later, so it is not in step with the winner
  const cats = [
    sleeping('dilute', steps[2].x2 + 96, FLOOR + 2, 196),
    lifting('whiteTabby', 1, 213, 0, false, 0.45),
    lifting('tortie', 2, 200, 1, true),
    lifting('orange', 0, 226, 2),
  ]

  const k = BUCKET_W / BUCKET_SHAPE.w
  const bucket = withBucket ? { x: -BUCKET_W - 6, y: FLOOR - BUCKET_SHAPE.floor * k, w: BUCKET_W, h: BUCKET_SHAPE.h * k } : undefined

  const boxes: Box[] = [...cats.map((c) => c.box), ...(bucket ? [bucket] : []), { x: 0, y: steps[0].top - 16, w: steps[2].x2, h: FLOOR - steps[0].top + 16 }]
  const minX = Math.min(...boxes.map((b) => b.x)) - 4
  const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 4
  const minY = Math.min(...boxes.map((b) => b.y)) - 4
  const view = { x: minX, y: minY, w: maxX - minX, h: FLOOR + 6 - minY }
  return { steps, letters, cats, bucket, view, lettersTop: steps[0].top + 18 }
}

export function PodiumArt() {
  const { t } = usePrefs()
  const id = useId()
  // a holiday's extras, read when the scene is drawn, as the cats do
  const [costume] = useState(() => costumeOn(new Date()))
  const { steps, letters, cats, bucket, view, lettersTop } = layout(costume === 'tiara')
  const pct = (b: Box): CSSProperties => ({
    left: `${((b.x - view.x) / view.w) * 100}%`,
    top: `${((b.y - view.y) / view.h) * 100}%`,
    width: `${(b.w / view.w) * 100}%`,
    height: `${(b.h / view.h) * 100}%`,
  })
  const letterPaths = (extra: number, props: Record<string, string>): ReactNode =>
    letters.map((l, i) => <path key={i} d={l.d} fill="none" strokeWidth={l.sw + extra} strokeLinecap="butt" strokeLinejoin="miter" {...props} />)
  const viewBox = `${view.x} ${view.y} ${view.w} ${view.h}`
  return (
    <div className="podium-art" role="img" aria-label={t('settings.podium')} style={{ aspectRatio: `${view.w} / ${view.h}` }}>
      <svg className="podium-steps" viewBox={viewBox} aria-hidden="true">
        <defs>
          {/* the page's colour around the letters, fading out towards the baseline */}
          <linearGradient id={`${id}rim`} gradientUnits="userSpaceOnUse" x1="0" y1={lettersTop} x2="0" y2={BASE + 8}>
            <stop offset="0" className="podium-rim-top" />
            <stop offset="1" className="podium-rim-bottom" />
          </linearGradient>
          {/* the letters, cut out of the podium */}
          <mask id={`${id}cut`} maskUnits="userSpaceOnUse" x={view.x} y={view.y} width={view.w} height={view.h}>
            <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#fff" />
            {letterPaths(0, { stroke: '#000' })}
          </mask>
        </defs>
        <g mask={`url(#${id}cut)`}>
          {steps.map((s, i) => (
            <g key={i}>
              <path className="podium-top" d={`M${s.x1 + 6} ${s.top - 14} H${s.x2 - 6} L${s.x2} ${s.top} H${s.x1} Z`} />
              <rect className="podium-front" x={s.x1} y={s.top} width={s.w} height={FLOOR - s.top} rx={i === 1 ? 0 : 6} />
            </g>
          ))}
          {/* square inner corners where the steps meet, and the seams between them */}
          <rect className="podium-front" x={steps[0].x2 - 8} y={steps[1].top} width={16} height={FLOOR - steps[1].top} />
          <rect className="podium-front" x={steps[1].x2 - 8} y={steps[1].top} width={16} height={FLOOR - steps[1].top} />
          <path className="podium-seam" d={`M${steps[0].x2} ${steps[1].top} V${FLOOR} M${steps[1].x2} ${steps[1].top} V${FLOOR}`} />
          {letterPaths(RIM, { stroke: `url(#${id}rim)` })}
        </g>
      </svg>
      {cats.map((c, i) => (
        <div key={i} className="podium-cat" style={pct(c.box)}>
          {c.pose === 'lift' ? <Cat cat={c.cat} pose="lift" plates={c.plates} alternate={c.alternate} delay={c.delay} bucket={false} /> : <Cat cat={c.cat} pose="sleep" bucket={false} />}
        </div>
      ))}
      {bucket && (
        <div className="podium-cat" style={pct(bucket)}>
          <ChampagneBucket />
        </div>
      )}
    </div>
  )
}
