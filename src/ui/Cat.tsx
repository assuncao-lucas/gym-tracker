import { useId, useState, type ReactNode, type SVGProps } from 'react'
import type { CatId } from '../cats'
import { SNACK } from './snack'
import { costumeOn, type Costume as CostumeName } from '../domain/holidays'
import type { RideKind } from '../domain/ride'
import { PEDALLING, PEDALS, RUNNING } from './catLegs'

/**
 * The app's mascot, in the coat of one of four real cats. Each coat is the same drawing with its own
 * colours plus markings, which are clipped to the head or the body so they never spill outside them.
 * Colours are fixed: the same in every theme.
 */
const INK = '#2b1d14'

interface Marks {
  head?: ReactNode
  body?: ReactNode
  tail?: ReactNode
  /** Drawn on the muzzle, under the nose and mouth. */
  face?: ReactNode
}

interface Coat {
  fur: string
  /** Arms (and tail, unless `tail` is set). */
  limb: string
  tail?: string
  ear?: string
  earInner: string
  muzzle: string
  belly: string
  /** The six-pack lines drawn on the belly: a shade darker than it. */
  abs: string
  paw: string
  nose: string
  iris: string
  /** Closed eyes and mouth: must read on the coat. */
  lid: string
  mouth: string
  whisker: string
  /** The line around a pale paw, which a light page would swallow (else the coat's outline). */
  pawOutline?: string
  /** A thin line around the coat, for one that would vanish into a light or a dark page. */
  outline?: string
  /** A chubby cat: how much wider its body is (and higher, lying down) than the others' (1). */
  girth?: number
  lift: Marks
  sleep: Marks
  /** Markings on the body leaning forward (CardioCat), along it: back up, chest to the right. */
  leaning: ReactNode
}

const stripes = (d: string, color: string, width = 2.2) => (
  <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" />
)

/* ---- the orange girl: pale ginger, faint stripes, white muzzle and chin, green-gold eyes ---------- */
const GINGER_STRIPE = '#cf7d3d'
const ORANGE: Coat = {
  fur: '#eda462',
  limb: '#e6994f',
  earInner: '#f4b9aa',
  muzzle: '#fff4e6',
  belly: '#fde9cf',
  abs: '#e3b88a',
  paw: '#fff4e6',
  pawOutline: '#b9774a',
  nose: '#e8958b',
  iris: '#c3c77e',
  lid: INK,
  mouth: '#7a5240',
  whisker: '#a8866c',
  lift: {
    head: (
      <>
        {stripes('M55 26 l1 6.5 M60 25 l0 7.5 M65 26 l-1 6.5', GINGER_STRIPE)}
        {stripes('M40.5 41 l5 1 M41 46 l5 0 M79.5 41 l-5 1 M79 46 l-5 0', GINGER_STRIPE, 1.8)}
        <ellipse cx="60" cy="57" rx="9" ry="4" fill="#fff4e6" />
      </>
    ),
    body: stripes('M41 66 l6 1 M40 73 l6 0 M41 80 l6 -1 M79 66 l-6 1 M80 73 l-6 0 M79 80 l-6 -1', GINGER_STRIPE),
    tail: stripes('M92 76 l5 -1 M95 68 l4 2 M86 85 l2 4', GINGER_STRIPE, 2),
  },
  sleep: {
    head: stripes('M32 63.5 l1 5 M37 63 l0 5.5 M42 64 l-1 5', GINGER_STRIPE, 2),
    body: stripes('M58 60 q4 6 2 12 M70 59 q4 7 2 14 M82 63 q3 6 1 12', GINGER_STRIPE, 2.4),
    tail: stripes('M70 92 l1 4.5 M80 91.5 l1 4.5', GINGER_STRIPE, 2),
  },
  leaning: stripes('M55 40.5 l1.4 6 M63 38.8 l.6 6.4 M71 39 l-.4 6', GINGER_STRIPE),
}

/* ---- the tortoiseshell: near-black with caramel mottling, yellow-green eyes ---------------------- */
const CARAMEL = '#c27a3e'
const RUST = '#a5602d'
const HONEY = '#d99f62'
const TORTIE: Coat = {
  fur: '#3a2a23',
  limb: '#33251f',
  earInner: '#7d554b',
  muzzle: '#634433',
  belly: '#3a2a23',
  abs: '#7a4424',
  paw: '#2f221c',
  nose: '#1c1310',
  iris: '#d2c64a',
  lid: HONEY,
  mouth: '#1c1310',
  whisker: '#dccdbd',
  outline: '#5c4334',
  lift: {
    head: (
      <>
        <ellipse cx="47" cy="32" rx="9" ry="6" transform="rotate(-25 47 32)" fill={CARAMEL} />
        <ellipse cx="73" cy="49" rx="7" ry="6" fill={RUST} />
        <circle cx="65" cy="29" r="2.6" fill={HONEY} />
        <circle cx="43" cy="47" r="2.2" fill={RUST} />
        <ellipse cx="60" cy="57" rx="7" ry="3.2" fill={CARAMEL} />
      </>
    ),
    body: (
      <>
        <ellipse cx="60" cy="77" rx="8.5" ry="13" fill={RUST} />
        <ellipse cx="59" cy="66" rx="3.5" ry="4" fill={HONEY} />
        <ellipse cx="46" cy="66" rx="7" ry="5" transform="rotate(-20 46 66)" fill={CARAMEL} />
        <ellipse cx="74" cy="82" rx="7" ry="8" fill={RUST} />
        <circle cx="70" cy="60" r="2.8" fill={CARAMEL} />
      </>
    ),
    tail: <path d="M86 87.5 C92 86 95 82 96.5 78" fill="none" stroke={CARAMEL} strokeWidth="6" strokeLinecap="round" />,
  },
  sleep: {
    head: (
      <>
        <ellipse cx="29" cy="68" rx="7" ry="5" transform="rotate(-20 29 68)" fill={CARAMEL} />
        <ellipse cx="45" cy="80" rx="5" ry="4" fill={RUST} />
        <circle cx="40" cy="66" r="2" fill={HONEY} />
      </>
    ),
    body: (
      <>
        <ellipse cx="56" cy="66" rx="9" ry="6" transform="rotate(-15 56 66)" fill={CARAMEL} />
        <ellipse cx="81" cy="73" rx="8" ry="7" fill={RUST} />
        <circle cx="69" cy="80" r="3.5" fill={HONEY} />
        <circle cx="72" cy="63" r="2.4" fill={HONEY} />
      </>
    ),
    tail: <ellipse cx="66" cy="95" rx="6" ry="2.6" fill={CARAMEL} />,
  },
  leaning: (
    <>
      <ellipse cx="56" cy="45" rx="8" ry="5" transform="rotate(-15 56 45)" fill={CARAMEL} />
      <ellipse cx="76" cy="58" rx="8" ry="6" fill={RUST} />
      <circle cx="68" cy="43" r="2.6" fill={HONEY} />
      <circle cx="62" cy="62" r="3" fill={CARAMEL} />
    </>
  ),
}

/* ---- the white one: white with a brown tabby cap, saddle and tail; its own marks: a mustache
   under the nose, a smudge on the chin and, on its right side (left in the drawing), a brown patch from
   the cheek down the neck. A little chubby ----------- */
const TABBY = '#9b7b5c'
const TABBY_STRIPE = '#5d4431'
/** A mustache-like patch on each side under the nose, mirrored about the nose's x. */
const mustache = (d: string, mirrorX: number) => (
  <>
    <path d={d} fill={MUSTACHE} />
    <path d={d} fill={MUSTACHE} transform={`translate(${2 * mirrorX} 0) scale(-1 1)`} />
  </>
)
const MUSTACHE = '#a9845c'
const CHIN = '#8f7b6f'
const NECK = '#a27a52'
const NECK_DARK = '#76553c'
const WHITE_TABBY: Coat = {
  fur: '#fbfaf7',
  limb: '#fbfaf7',
  tail: TABBY,
  ear: TABBY,
  earInner: '#f2bab2',
  muzzle: '#ffffff',
  belly: '#ffffff',
  abs: '#d9d1c7',
  paw: '#ffffff',
  pawOutline: '#a3988a',
  nose: '#e8a08c',
  iris: '#b3bf4e',
  lid: INK,
  mouth: '#4e3828',
  whisker: '#a89888',
  outline: '#cfc8bf',
  girth: 1.16,
  lift: {
    head: (
      <>
        <path
          d="M36 47 C40 40 46 37 52 37 C55 34 57 30 57.5 22 L62.5 22 C63 30 65 34 68 37 C74 37 80 40 84 47 L84 18 L36 18 Z"
          fill={TABBY}
        />
        {stripes('M51 26 l1 5 M69 26 l-1 5 M44 31 l2.5 4 M76 31 l-2.5 4 M40 39 l4 1 M80 39 l-4 1', TABBY_STRIPE, 1.8)}
        {/* its right cheek: the patch that goes on down the neck */}
        <path d="M40 50.6 C43 49 47.4 50 50 52.2 C52.6 54.4 53.8 57 54 60 L40 60 Z" fill={NECK} />
        <path d="M44 52.2 C46.4 51.8 49.4 53.4 50.6 56 C48.6 56.4 45.8 55 44 52.2 Z" fill={NECK_DARK} />
      </>
    ),
    body: (
      <>
        <ellipse cx="42" cy="68" rx="9" ry="15" fill={TABBY} />
        {stripes('M37 61 l7 1.5 M36 68 l8 0.5 M37 75 l7 -0.5', TABBY_STRIPE, 2)}
        {/* the cheek's patch, down the neck */}
        <path d="M44 54 L55 54 C57 58.6 56.6 63.4 53.4 68.4 C51.6 65.4 48 62 44 60 Z" fill={NECK} />
      </>
    ),
    face: (
      <>
        {mustache('M59.9 47.7 C58.9 46.6 55.4 46.4 53.5 47.7 C52.2 48.7 52.3 50.8 53.6 51.6 C55.1 52.5 57.8 51.7 59.1 50.3 C59.9 49.5 60.1 48.4 59.9 47.7 Z', 60)}
        <path d="M 56.2 52.4 C 57.4 52.3 58.1 53.2 59.3 52.9 C 60.2 52.4 61.4 52.5 62.1 53.0 C 63.1 53.4 62.9 54.8 61.6 55.0 C 60.6 55.6 59.5 54.8 58.5 54.7 C 57.4 54.5 56.4 53.6 56.2 52.4 Z" fill={CHIN} />
        <circle cx="63.8" cy="53.3" r="0.47" fill={CHIN} />
        <circle cx="55.9" cy="54.1" r="0.38" fill={CHIN} />
      </>
    ),
    tail: stripes('M92 76 l5 -1 M95 68 l4 2 M86 85 l2 4', TABBY_STRIPE, 2),
  },
  sleep: {
    head: (
      <>
        <path
          d="M19 79 C22 73 27 71 32 71 C34 69 35 66 35.5 60 L37.5 60 C37.5 66 38.5 69 40.5 71 C45 71 50 73 53 79 L53 58 L19 58 Z"
          fill={TABBY}
        />
        {stripes('M29 64.5 l1 4 M44 64.5 l-1 4', TABBY_STRIPE, 1.8)}
        <path d="M17 81 C21.4 79.6 26.4 81.2 28 84.4 C28.8 86.4 28.6 89 28 91 L17 91 Z" fill={NECK} />
        <path d="M22 83 C24.4 82.6 26.6 83.8 27.2 86 C25.6 87 23.4 86 22 83 Z" fill={NECK_DARK} />
      </>
    ),
    body: (
      <>
        <ellipse cx="72" cy="61" rx="24" ry="9" fill={TABBY} />
        {stripes('M62 55 l1 6 M72 54 l1 7 M82 56 l0 6', TABBY_STRIPE, 2)}
      </>
    ),
    face: (
      <>
        {mustache('M35.9 80.8 C35.1 79.9 32.3 79.7 30.8 80.8 C29.8 81.6 29.9 83.2 30.9 83.8 C32.1 84.5 34.2 83.9 35.2 82.8 C35.8 82.2 36 81.4 35.9 80.8 Z', 36)}
        <path d="M 32.9 84.3 C 33.8 84.2 34.5 84.9 35.4 84.7 C 36.2 84.3 37.1 84.4 37.7 84.8 C 38.5 85.1 38.4 86.3 37.3 86.4 C 36.5 86.9 35.6 86.3 34.8 86.2 C 33.8 86.0 33.1 85.3 32.9 84.3 Z" fill={CHIN} />
        <circle cx="39.2" cy="85.0" r="0.39" fill={CHIN} />
        <circle cx="32.6" cy="85.6" r="0.31" fill={CHIN} />
      </>
    ),
    tail: stripes('M70 92 l1 4.5 M80 91.5 l1 4.5', TABBY_STRIPE, 2),
  },
  leaning: (
    <>
      <ellipse cx="62" cy="41" rx="20" ry="8" fill={TABBY} />
      {stripes('M53 39 l1.4 6 M62 37.6 l.6 6.4 M71 38.4 l-.4 6', TABBY_STRIPE, 2)}
    </>
  ),
}

/* ---- the dilute calico: white, taupe and apricot patches around the eyes, fawn back, pale blue eyes - */
const TAUPE = '#9e8c82'
const APRICOT = '#ddb48e'
const FAWN = '#d9c1a6'
const DILUTE: Coat = {
  fur: '#fbf8f3',
  limb: '#fbf8f3',
  tail: '#bfa892',
  ear: TAUPE,
  earInner: '#f0bab0',
  muzzle: '#ffffff',
  belly: '#ffffff',
  abs: '#d9d1c7',
  paw: '#ffffff',
  pawOutline: '#a3988a',
  nose: '#e4a796',
  iris: '#a8c6dc',
  lid: INK,
  mouth: '#7a6458',
  whisker: '#a89a90',
  outline: '#d3cac0',
  lift: {
    head: (
      <>
        <path d="M36 50 C38 46 41 46 45 47 C50 48 55 47 56 42 C56.5 37 55.5 31 56.5 24 L56.5 18 L36 18 Z" fill={TAUPE} />
        <path d="M84 50 C82 46 79 46 75 47 C70 48 65 47 64 42 C63.5 37 64.5 31 63.5 24 L63.5 18 L84 18 Z" fill={TAUPE} />
        <ellipse cx="69.5" cy="41.5" rx="7" ry="5.8" fill={APRICOT} />
        <ellipse cx="63" cy="46" rx="4" ry="2.6" fill="#f3dcc4" />
      </>
    ),
    body: (
      <>
        <ellipse cx="43" cy="72" rx="8" ry="17" fill={FAWN} />
        <ellipse cx="77" cy="72" rx="8" ry="17" fill={FAWN} />
        <ellipse cx="41" cy="66" rx="4" ry="5" fill={TAUPE} />
      </>
    ),
    tail: stripes('M92 76 l5 -1 M95 68 l4 2', TAUPE, 2),
  },
  sleep: {
    head: (
      <>
        <path d="M19 80 C22 77 26 78 30 78 C33 77 34.5 74 34.5 70 L34.5 58 L19 58 Z" fill={TAUPE} />
        <path d="M53 80 C50 77 46 78 42 78 C39 77 37.5 74 37.5 70 L37.5 58 L53 58 Z" fill={TAUPE} />
        <ellipse cx="44" cy="74" rx="6" ry="4.5" fill={APRICOT} />
      </>
    ),
    body: (
      <>
        <ellipse cx="72" cy="62" rx="25" ry="10" fill={FAWN} />
        <ellipse cx="62" cy="61" rx="6" ry="4.5" fill={TAUPE} />
        <ellipse cx="85" cy="66" rx="5" ry="4" fill={APRICOT} />
      </>
    ),
  },
  leaning: (
    <>
      <ellipse cx="62" cy="41" rx="21" ry="8.5" fill={FAWN} />
      <ellipse cx="53" cy="43" rx="5.5" ry="4" fill={TAUPE} />
      <ellipse cx="75" cy="43" rx="5" ry="3.6" fill={APRICOT} />
    </>
  ),
}

const COATS: Record<CatId, Coat> = { orange: ORANGE, tortie: TORTIE, whiteTabby: WHITE_TABBY, dilute: DILUTE }

export type CatPose = 'sleep' | 'lift' | 'face'

interface Props {
  cat: CatId
  pose: CatPose
  className?: string
  /** Accessible name; without one the drawing is decorative. */
  title?: string
  /** Lifting: extra plates on each end of the dumbbells (up to 2), e.g. one per weight record. */
  plates?: number
  /** Lifting: a treat for the cat, falling this many seconds after the drawing appears (see Snack). */
  snackAt?: number
  /**
   * Lifting: first get up and pick the dumbbells up from the floor, over this many seconds, then
   * start pressing (the cat waking up at the end of a rest, its dumbbells next to it).
   */
  pickUp?: number
  /** Lifting: press once and hold the dumbbells up, instead of pressing over and over. */
  once?: boolean
  /**
   * New Year: the champagne in its ice bucket on the floor beside the cat. Off where the scene
   * has one bucket for all its cats (the podium, see ChampagneBucket).
   */
  bucket?: boolean
  /** Lifting: press one arm at a time (alternating dumbbell press), half a press apart. */
  alternate?: boolean
  /** Lifting: start pressing this many seconds later, so cats side by side are not in step. */
  delay?: number
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** SMIL timing shared by the lifting arms and dumbbells: press up, then lower, over 1.6 s. */
const LIFT = {
  // an explicit begin, however small: with the default (0), an SVG added after the page has loaded
  // (coming back to the start screen) sat out the whole first cycle before moving
  begin: '0.01s',
  dur: '1.6s',
  repeatCount: 'indefinite',
  keyTimes: '0;0.45;1',
  calcMode: 'spline',
  keySplines: '.4 0 .2 1;.4 0 .2 1',
} as const

/** Props that outline a shape for pale coats. */
const edge = (coat: Coat, width = 1.2) => (coat.outline ? { stroke: coat.outline, strokeWidth: width } : {})
const pawEdge = (coat: Coat) => ({ stroke: coat.pawOutline ?? coat.outline, strokeWidth: 1.1 })

type Puff = readonly [x: number, y: number, r: number]

// the hat's fur: a band of tufts over the forehead, and a round pompom of tufts at the tip
const BAND: readonly Puff[] = [
  [43.6, 29.6, 2.2], [46.4, 28.4, 2.7], [49.3, 29.9, 2.1], [51.9, 28.5, 2.9], [55, 29.8, 2.3], [57.9, 28.3, 2.7], [60.9, 29.7, 2.4],
  [63.8, 28.5, 2.9], [66.8, 29.9, 2.1], [69.5, 28.4, 2.7], [72.5, 29.7, 2.3], [75.1, 28.6, 2.6], [77, 29.8, 2],
]
const POMPOM: readonly Puff[] = [
  [76.6, 21.2, 2.3], [75.9, 18.7, 1.5], [78.3, 19.6, 1.2], [78.9, 21.8, 1.5], [77.4, 23.5, 1.3], [75, 23, 1.4], [74.4, 20.8, 1.1],
  [79.4, 20.1, 0.8],
]

/**
 * Something fluffy, as overlapping tufts: their joint outline (each tuft a little bigger, in grey), then
 * each tuft in a soft grey and, over it, in white raised a little, so a shadow stays under every tuft.
 */
function Fluff({ puffs }: { puffs: readonly Puff[] }) {
  return (
    <g>
      {puffs.map(([x, y, r], i) => <circle key={`o${i}`} cx={x} cy={y} r={r + 0.75} fill="#c4c4cf" />)}
      {puffs.map(([x, y, r], i) => <circle key={`s${i}`} cx={x} cy={y} r={r} fill="#e4e4ec" />)}
      {puffs.map(([x, y, r], i) => <circle key={`w${i}`} cx={x - r * 0.12} cy={y - r * 0.22} r={r * 0.8} fill="#fff" />)}
    </g>
  )
}

/**
 * A Santa hat for Christmas (see domain/holidays), drawn for the upright head (centre 60,42): a white
 * fur band over the forehead and a red cap whose top folds over to one side, the pompom hanging from
 * its tip. Kept compact, clear of the dumbbells pressed over the head.
 */
function SantaHat() {
  return (
    <g>
      {/* the cap: wide over the head, its top folding over to the side, the tip hanging down */}
      <path d="M43.5 28.5 C44.5 17 51 8.5 60 7 C68 5.6 75.5 9 77.6 18.5 L75.2 19.6 C75.6 22.6 76 25.6 76.5 28.5 Z" fill="#d8323f" stroke="#a51f2b" strokeWidth="0.9" strokeLinejoin="round" />
      {/* the fold: the shadow the hanging flap casts on the cap, and the crease along it */}
      <path d="M64.5 11.2 C69.6 10.8 73.6 14 75.2 19.6 C75.6 22.6 76 25.6 76.4 28.2 C72.6 22.4 69 16.6 64.5 11.2 Z" fill="#9c1b26" opacity="0.5" />
      <path d="M63.8 10.4 C69.4 9.8 73.8 13.2 75.2 19.6" fill="none" stroke="#8a1520" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M62 8.2 C67.4 7.4 72.6 9.8 75.4 15" fill="none" stroke="#f0626d" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
      <path d="M49 27 C49.6 19 53.6 12.4 60 10" fill="none" stroke="#f0626d" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
      <Fluff puffs={BAND} />
      <Fluff puffs={POMPOM} />
    </g>
  )
}

// snowflakes: where across the drawing (0..1), size, seconds to fall, and how far into its fall it starts
const FLAKES: readonly (readonly [x: number, size: number, dur: number, start: number])[] = [
  [0.04, 1.2, 13, 0.1], [0.11, 2.7, 10.5, 0.62], [0.17, 0.9, 15, 0.35], [0.24, 1.3, 9.5, 0.85], [0.3, 1, 14, 0.5],
  [0.37, 2.4, 11, 0.2], [0.43, 1.1, 16, 0.75], [0.5, 0.9, 12, 0.05], [0.56, 1.4, 13.5, 0.42], [0.62, 1, 10, 0.92],
  [0.68, 2.8, 15.5, 0.15], [0.74, 1.2, 11.5, 0.58], [0.8, 0.9, 12.5, 0.3], [0.86, 1.3, 14.5, 0.8], [0.92, 2.5, 10, 0.48],
  [0.97, 1, 16, 0.68],
]

/**
 * Snow falling slowly behind the cat, over the box [x, y, w, h] of the drawing: six-pointed flakes
 * drifting a little sideways. Still flakes, spread over the box, when motion is reduced.
 */
function Snow({ box: [bx, by, bw, bh], still }: { box: readonly [number, number, number, number]; still: boolean }) {
  return (
    <g className="cat-snow" aria-hidden="true">
      {FLAKES.map(([fx, size, dur, start], i) => {
        const x = bx + fx * bw
        const d = `M${-size} 0 H${size} M${-size / 2} ${-size * 0.87} L${size / 2} ${size * 0.87} M${-size / 2} ${size * 0.87} L${size / 2} ${-size * 0.87}`
        if (still) return <path key={i} d={d} transform={`translate(${x} ${by + 4 + start * (bh - 8)})`} />
        const sway = i % 2 ? 2.5 : -2.5
        return (
          <g key={i} transform={`translate(${x} ${by - 4})`}>
            <path d={d}>
              <animateTransform attributeName="transform" type="translate" values={`0 0;${sway} ${(bh + 8) / 2};0 ${bh + 8}`} dur={`${dur}s`} begin={`${-start * dur}s`} repeatCount="indefinite" />
              <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.12;0.85;1" dur={`${dur}s`} begin={`${-start * dur}s`} repeatCount="indefinite" />
            </path>
          </g>
        )
      })}
    </g>
  )
}

/**
 * A party hat for a birthday (see domain/holidays), drawn for the upright head (centre 60,42): a golden
 * cone between the ears, a little tilted, with pink and teal stripes and a few dots, a silver fringe
 * at its rim and a burst of streamers at its tip. Narrow, so the ears stay out.
 */
function PartyHat() {
  const clip = useId()
  const cone = 'M52 27.6 L60.5 9.5 L69 27.6 Q60.5 30.2 52 27.6 Z'
  // the streamers at the tip: angle (degrees from straight up), length and colour
  const streamers: readonly (readonly [number, number, string])[] = [
    [-70, 2.6, '#ef5b8c'], [-35, 3.2, '#2bb3a3'], [0, 3.4, '#7c6cf0'], [35, 3.2, '#ef5b8c'], [70, 2.6, '#2bb3a3'], [-52, 2.3, '#f6c343'], [52, 2.3, '#f6c343'],
  ]
  return (
    <g transform="rotate(9 60.5 27.6)">
      <clipPath id={clip}>
        <path d={cone} />
      </clipPath>
      <path d={cone} fill="#f6c343" />
      <g clipPath={`url(#${clip})`}>
        {/* stripes going round the cone, and a shade down its far side */}
        <path d="M44 27.4 L77 19.6 L77 22.8 L44 30.6 Z M44 15.6 L77 7.8 L77 11 L44 18.8 Z" fill="#ef5b8c" />
        <path d="M44 21.5 L77 13.7 L77 16.9 L44 24.7 Z" fill="#2bb3a3" />
        <path d="M60.5 9.5 L69 27.6 Q66 29.3 62.5 29.5 Z" fill="#000" opacity="0.12" />
        {[[56.8, 22.6], [63.4, 26], [59.8, 17.2], [62.4, 20.4]].map(([x, y]) => (
          <circle key={`${x}`} cx={x} cy={y} r="0.75" fill="#fff" opacity="0.9" />
        ))}
      </g>
      <path d={cone} fill="none" stroke="#c48d12" strokeWidth="0.9" strokeLinejoin="round" />
      {/* the silver fringe along the rim */}
      <path
        d="M51.8 27.6 Q60.5 30.6 69.2 27.6"
        fill="none"
        stroke="#d5dbe4"
        strokeWidth="2.2"
        strokeDasharray="0.9 0.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* the streamers bursting from the tip */}
      {streamers.map(([angle, length, colour]) => (
        <path key={angle} d={`M60.5 9.5 v${-length}`} transform={`rotate(${angle} 60.5 9.5)`} stroke={colour} strokeWidth="1.2" strokeLinecap="round" />
      ))}
      <circle cx="60.5" cy="9.5" r="1.3" fill="#f6c343" stroke="#c48d12" strokeWidth="0.6" />
    </g>
  )
}

// the confetti's colours, in turn
const CONFETTI = ['#ef5b8c', '#2bb3a3', '#f6c343', '#7c6cf0', '#ff8a3d']

/**
 * Confetti falling slowly behind the cat, over the box [x, y, w, h] of the drawing: little coloured
 * strips spinning as they drift down (the snowflakes' places and pace). Still, spread over the box,
 * when motion is reduced.
 */
function Confetti({ box: [bx, by, bw, bh], still }: { box: readonly [number, number, number, number]; still: boolean }) {
  return (
    <g aria-hidden="true">
      {FLAKES.map(([fx, size, dur, start], i) => {
        const x = bx + fx * bw
        const w = size * 1.5
        const h = size * 0.75
        const piece = (spin?: ReactNode) => (
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="0.3" fill={CONFETTI[i % CONFETTI.length]} transform={`rotate(${(i * 47) % 180})`}>
            {spin}
          </rect>
        )
        if (still) return <g key={i} transform={`translate(${x} ${by + 4 + start * (bh - 8)})`}>{piece()}</g>
        const sway = i % 2 ? 3 : -3
        const turn = i % 2 ? 360 : -360
        return (
          <g key={i} transform={`translate(${x} ${by - 4})`}>
            <g>
              <animateTransform attributeName="transform" type="translate" values={`0 0;${sway} ${(bh + 8) / 2};0 ${bh + 8}`} dur={`${dur}s`} begin={`${-start * dur}s`} repeatCount="indefinite" />
              <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.12;0.85;1" dur={`${dur}s`} begin={`${-start * dur}s`} repeatCount="indefinite" />
              {piece(
                <animateTransform attributeName="transform" type="rotate" from={(i * 47) % 180} to={((i * 47) % 180) + turn} dur={`${2 + (i % 3)}s`} repeatCount="indefinite" />,
              )}
            </g>
          </g>
        )
      })}
    </g>
  )
}

const GOLD = '#e9b949'
const GOLD_DARK = '#b07f17'

/** A five-pointed star, centred on 0,0, of outer radius r. */
const starPath = (r: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2
    const radius = i % 2 ? r * 0.45 : r
    return `${i ? 'L' : 'M'}${(Math.cos(a) * radius).toFixed(2)} ${(Math.sin(a) * radius).toFixed(2)}`
  }).join(' ') + ' Z'

/**
 * A thin golden tiara for New Year (see domain/holidays), drawn for the upright head (centre 60,42):
 * a band over the top of the head, between the ears, with three small gems and a star standing in
 * the middle. Low, clear of the dumbbells.
 */
function Tiara() {
  return (
    <g>
      <path d="M46.5 30.5 Q60 22 73.5 30.5" fill="none" stroke={GOLD_DARK} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M46.5 30.5 Q60 22 73.5 30.5" fill="none" stroke={GOLD} strokeWidth="1.7" strokeLinecap="round" />
      <path d="M50 27.4 Q60 22.4 70 27.4" fill="none" stroke="#fff3c4" strokeWidth="0.5" strokeLinecap="round" opacity="0.8" />
      {[
        [52.4, 27.2],
        [67.6, 27.2],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="1" fill="#f7f3ea" stroke={GOLD_DARK} strokeWidth="0.4" />
      ))}
      <path d="M60 26.2 v-2.6" stroke={GOLD_DARK} strokeWidth="1.1" strokeLinecap="round" />
      <g transform="translate(60 20)">
        <path d={starPath(3.6)} fill={GOLD} stroke={GOLD_DARK} strokeWidth="0.6" strokeLinejoin="round" />
        <path d="M-1.2 -1.4 L0 -2.6" stroke="#fff3c4" strokeWidth="0.6" strokeLinecap="round" />
      </g>
    </g>
  )
}

/**
 * A Venetian Carnival mask over the eyes of the upright head (eyes at 52,41 and 68,41): silver,
 * covered in sequins, edged with white lace, its eye holes ringed with small beads (the eyes show
 * through), and on the right a spray of white flowers, pearls and feathers.
 */
const SILVER_DARK = '#8f97a3'
const SEQUINS: readonly (readonly [number, number])[] = Array.from({ length: 18 * 9 }, (_, i) => {
  const row = Math.floor(i / 18)
  return [42.6 + (i % 18) * 2.1 + (row % 2) * 1.05, 33.6 + row * 1.6] as const
})
function CarnivalMask() {
  const clip = useId()
  const outline =
    'M42.6 39.4 C42.6 34.6 49 33.2 54 34.6 C57 35.4 58.4 36.4 60 36.4 C61.6 36.4 63 35.4 66 34.6 C71 33.2 77.4 34.6 77.4 39.4 C77.4 44.6 72.6 47.4 67.6 46.6 C64.2 46 62.2 44 60 44 C57.8 44 55.8 46 52.4 46.6 C47.4 47.4 42.6 44.6 42.6 39.4 Z'
  const eyes =
    'M46.8 41.2 Q49.4 37.4 53.8 38.4 Q56.6 39.2 57 41.2 Q54.6 44.2 50.6 43.8 Q48 43.4 46.8 41.2 Z M73.2 41.2 Q70.6 37.4 66.2 38.4 Q63.4 39.2 63 41.2 Q65.4 44.2 69.4 43.8 Q72 43.4 73.2 41.2 Z'
  return (
    <g>
      <clipPath id={clip}>
        <path d={`${outline} ${eyes}`} clipRule="evenodd" />
      </clipPath>
      <path d={`${outline} ${eyes}`} fillRule="evenodd" fill={SILVER} />
      {/* the sequins, catching the light */}
      <g clipPath={`url(#${clip})`}>
        {SEQUINS.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="0.72" fill={(i * 7) % 5 === 0 ? '#ffffff' : (i * 7) % 5 < 3 ? '#d3d8df' : '#9ea6b2'} />
        ))}
      </g>
      {/* white lace along the edge, and beads round the eyes */}
      <path d={outline} fill="none" stroke="#ffffff" strokeWidth="1.1" strokeDasharray="0.01 1" strokeLinecap="round" />
      <path d={outline} fill="none" stroke="#f4f6f9" strokeWidth="0.55" />
      <path d={outline} fill="none" stroke={SILVER_DARK} strokeWidth="0.25" />
      <path d={eyes} fill="none" stroke="#5b6270" strokeWidth="0.45" />
      <path d={eyes} fill="none" stroke="#ffffff" strokeWidth="0.55" strokeDasharray="0.01 0.8" strokeLinecap="round" />
      {/* the spray on the right: feathers behind, then flowers and pearls */}
      {[
        { turn: -70, length: 13 },
        { turn: -42, length: 15 },
        { turn: -14, length: 13 },
        { turn: 18, length: 11 },
        { turn: 50, length: 9 },
      ].map(({ turn, length }) => (
        <g key={turn} transform={`translate(77 38.6) rotate(${turn})`}>
          <path d={`M0 0 Q${length * 0.5} -3 ${length} 0.4 Q${length * 0.5} 2.8 0 0 Z`} fill="#ffffff" stroke="#c9ced6" strokeWidth="0.35" />
          <path d={`M0.4 0 Q${length * 0.5} -0.2 ${length - 1} 0.4`} fill="none" stroke="#c9ced6" strokeWidth="0.3" />
        </g>
      ))}
      {[
        { x: 77.6, y: 36.6, r: 1.45 },
        { x: 76, y: 42.2, r: 1.15 },
        { x: 80.6, y: 40.6, r: 0.9 },
      ].map(({ x, y, r }) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${r})`}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse
              key={a}
              cx={1.7 * Math.cos((a * Math.PI) / 180)}
              cy={1.7 * Math.sin((a * Math.PI) / 180)}
              rx="1.6"
              ry="1.2"
              transform={`rotate(${a} ${1.7 * Math.cos((a * Math.PI) / 180)} ${1.7 * Math.sin((a * Math.PI) / 180)})`}
              fill="#ffffff"
              stroke="#c9ced6"
              strokeWidth="0.3"
            />
          ))}
          <circle r="0.9" fill="#efe3bd" />
        </g>
      ))}
      {[
        [74.4, 39.4],
        [79.2, 44],
        [80.4, 36.2],
        [74.6, 34.8],
      ].map(([x, y]) => (
        <g key={x}>
          <circle cx={x} cy={y} r="0.85" fill="#f7f4ee" stroke="#d6d0c4" strokeWidth="0.25" />
          <circle cx={x - 0.25} cy={y - 0.3} r="0.25" fill="#ffffff" />
        </g>
      ))}
    </g>
  )
}

/** Carnival's colours: round confetti and the streamers (serpentinas), see CarnivalParty. */
const CARNIVAL = ['#e94f8a', '#ffcf3f', '#3fb6d9', '#7b3fbf', '#5cc96b', '#ff8a3d']

/**
 * Behind the cat at Carnival: round confetti falling (the birthday's is cut in strips, see
 * Confetti) and a few curled streamers drifting down. Still: scattered where they are.
 */
function CarnivalParty({ box: [bx, by, bw, bh], still }: { box: readonly [number, number, number, number]; still: boolean }) {
  const streamers: readonly (readonly [number, number, number, number])[] = [
    // [x along the box, length, seconds to fall, start (0..1)]
    [0.1, 22, 7, 0.1],
    [0.32, 18, 8.5, 0.55],
    [0.7, 20, 7.6, 0.3],
    [0.9, 16, 9, 0.8],
  ]
  return (
    <g aria-hidden="true">
      {FLAKES.map(([fx, size, dur, start], i) => {
        const x = bx + fx * bw
        const dot = <circle r={size * 0.55} fill={CARNIVAL[i % CARNIVAL.length]} />
        if (still) return <g key={i} transform={`translate(${x} ${by + 4 + start * (bh - 8)})`}>{dot}</g>
        const sway = i % 2 ? 3 : -3
        return (
          <g key={i} transform={`translate(${x} ${by - 4})`}>
            <g>
              <animateTransform attributeName="transform" type="translate" values={`0 0;${sway} ${(bh + 8) / 2};0 ${bh + 8}`} dur={`${dur}s`} begin={`${-start * dur}s`} repeatCount="indefinite" />
              <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.12;0.85;1" dur={`${dur}s`} begin={`${-start * dur}s`} repeatCount="indefinite" />
              {dot}
            </g>
          </g>
        )
      })}
      {streamers.map(([fx, length, dur, start], i) => {
        const x = bx + fx * bw
        const curl = `M0 0 q3 ${length / 6} 0 ${length / 3} q-3 ${length / 6} 0 ${length / 3} q3 ${length / 6} 0 ${length / 3}`
        const ribbon = <path d={curl} fill="none" stroke={CARNIVAL[(i * 2 + 1) % CARNIVAL.length]} strokeWidth="1.3" strokeLinecap="round" />
        if (still) return <g key={`s${i}`} transform={`translate(${x} ${by + 2 + start * (bh - length - 4)}) rotate(${i % 2 ? 12 : -12})`}>{ribbon}</g>
        return (
          <g key={`s${i}`} transform={`translate(${x} ${by - length})`}>
            <g>
              <animateTransform attributeName="transform" type="translate" values={`0 0;0 ${bh + length}`} dur={`${dur}s`} begin={`${-start * dur}s`} repeatCount="indefinite" />
              <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.85;1" dur={`${dur}s`} begin={`${-start * dur}s`} repeatCount="indefinite" />
              <g>
                <animateTransform attributeName="transform" type="rotate" values={i % 2 ? '-14;14;-14' : '14;-14;14'} dur="3s" repeatCount="indefinite" />
                {ribbon}
              </g>
            </g>
          </g>
        )
      })}
    </g>
  )
}

/**
 * A small black top hat for New Year (see domain/holidays), drawn for the upright head (centre
 * 60,42): tilted to one side between the ears, with a golden band and a sheen down the crown.
 */
function TopHat() {
  return (
    <g transform="rotate(-9 60 27)">
      <path d="M53.6 12.6 L66.4 12.6 L65.6 25.6 L54.4 25.6 Z" fill="#262a33" stroke="#11141a" strokeWidth="0.8" strokeLinejoin="round" />
      <ellipse cx="60" cy="12.6" rx="6.4" ry="1.4" fill="#343944" stroke="#11141a" strokeWidth="0.7" />
      <path d="M54.2 21.8 L65.8 21.8 L65.6 24.4 L54.4 24.4 Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="0.4" />
      <path d="M56 14.4 L56.6 21" stroke="#5b6270" strokeWidth="1" strokeLinecap="round" opacity="0.8" />
      <ellipse cx="60" cy="26.4" rx="10.2" ry="2.1" fill="#262a33" stroke="#11141a" strokeWidth="0.8" />
      <path d="M51.6 26 Q60 24.6 68.4 26" fill="none" stroke="#5b6270" strokeWidth="0.6" strokeLinecap="round" opacity="0.7" />
    </g>
  )
}

// the fireworks: where in the drawing (0..1, 0..1), size, the second each bursts in its loop, colour
const SILVER = '#c3cbd8'
const CHAMPAGNE = '#f1d27a'
const BURSTS: readonly (readonly [x: number, y: number, r: number, at: number, colour: string])[] = [
  [0.15, 0.18, 11, 0, GOLD], [0.85, 0.14, 10, 0.5, SILVER], [0.5, 0.05, 8, 1, CHAMPAGNE], [0.92, 0.48, 8, 1.5, GOLD],
  [0.08, 0.5, 8.5, 2, SILVER], [0.3, 0.1, 7, 2.5, SILVER], [0.72, 0.3, 7.5, 3, GOLD], [0.2, 0.36, 6.5, 3.4, CHAMPAGNE],
  [0.66, 0.06, 9, 3.9, GOLD], [0.95, 0.75, 6, 0.8, CHAMPAGNE], [0.05, 0.78, 6, 2.8, GOLD],
]
const BURST_S = 4.4

/**
 * Fireworks behind the cat, over the box [x, y, w, h] of the drawing: golden and silver bursts
 * opening one after another and fading. Still bursts, half seen, when motion is reduced.
 */
function Fireworks({ box: [bx, by, bw, bh], still }: { box: readonly [number, number, number, number]; still: boolean }) {
  return (
    <g aria-hidden="true">
      {BURSTS.map(([fx, fy, r, at, colour], i) => {
        const rays = Array.from({ length: 12 }, (_, k) => {
          const a = (Math.PI / 6) * k
          const [c, s] = [Math.cos(a), Math.sin(a)]
          return `M${(c * r * 0.35).toFixed(2)} ${(s * r * 0.35).toFixed(2)} L${(c * r).toFixed(2)} ${(s * r).toFixed(2)}`
        }).join(' ')
        const sparks = Array.from({ length: 12 }, (_, k) => {
          const a = (Math.PI / 6) * k + Math.PI / 12
          return [Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12]
        })
        const body = (
          <>
            <path d={rays} stroke={colour} strokeWidth="0.9" strokeLinecap="round" />
            {sparks.map(([x, y], k) => (
              <circle key={k} cx={x.toFixed(2)} cy={y.toFixed(2)} r="0.7" fill={colour} />
            ))}
            {/* an inner ring of sparks, and a flash in the middle */}
            {sparks.map(([x, y], k) => (
              <circle key={`i${k}`} cx={(x * 0.55).toFixed(2)} cy={(y * 0.55).toFixed(2)} r="0.45" fill="#fff8e1" />
            ))}
            <circle r={r * 0.12} fill="#fff8e1" />
          </>
        )
        const at0 = `${-((BURST_S - at) % BURST_S)}s`
        // the whole burst inside the drawing, at its biggest (sparks at 1.12 r, grown by 1.1):
        // cut by the frame, it looks broken
        const reach = r * 1.12 * 1.1 + 2
        const inside = (v: number, from: number, size: number) => Math.min(from + size - reach, Math.max(from + reach, v))
        return (
          <g key={i} transform={`translate(${inside(bx + fx * bw, bx, bw)} ${inside(by + fy * bh, by, bh)})`}>
            {still ? (
              <g opacity="0.7">{body}</g>
            ) : (
              <g opacity="0">
                <animateTransform attributeName="transform" type="scale" values="0.2;1;1.1;1.1" keyTimes="0;0.18;0.4;1" dur={`${BURST_S}s`} begin={at0} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0;1;0.9;0;0" keyTimes="0;0.08;0.25;0.5;1" dur={`${BURST_S}s`} begin={at0} repeatCount="indefinite" />
                {body}
              </g>
            )}
          </g>
        )
      })}
    </g>
  )
}

// the twinkles: where in the drawing (0..1, 0..1), size, and when each one shines in its loop
const TWINKLES: readonly (readonly [x: number, y: number, r: number, at: number])[] = [
  [0.14, 0.18, 2.6, 0], [0.86, 0.14, 2.2, 0.7], [0.92, 0.5, 1.8, 1.5], [0.08, 0.52, 2, 2.1], [0.66, 0.06, 1.6, 2.8], [0.3, 0.08, 1.5, 3.4], [0.78, 0.34, 1.4, 1.1],
]
const TWINKLE_S = 3.6

/**
 * Golden sparkles behind the cat, over the box [x, y, w, h] of the drawing: four-pointed stars
 * shining one after another. Half shown, still, when motion is reduced.
 */
function Sparkles({ box: [bx, by, bw, bh], still }: { box: readonly [number, number, number, number]; still: boolean }) {
  return (
    <g aria-hidden="true">
      {TWINKLES.map(([fx, fy, r, at], i) => {
        const d = `M0 ${-r} Q${r * 0.18} ${-r * 0.18} ${r} 0 Q${r * 0.18} ${r * 0.18} 0 ${r} Q${-r * 0.18} ${r * 0.18} ${-r} 0 Q${-r * 0.18} ${-r * 0.18} 0 ${-r} Z`
        const at0 = `${-((TWINKLE_S - at) % TWINKLE_S)}s`
        return (
          <g key={i} transform={`translate(${bx + fx * bw} ${by + fy * bh})`}>
            {still ? (
              <path d={d} fill={GOLD} opacity="0.6" />
            ) : (
              <path d={d} fill={GOLD} opacity="0">
                <animateTransform attributeName="transform" type="scale" values="0.3;1;0.3;0.3" keyTimes="0;0.2;0.4;1" dur={`${TWINKLE_S}s`} begin={at0} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0;1;0;0" keyTimes="0;0.2;0.4;1" dur={`${TWINKLE_S}s`} begin={at0} repeatCount="indefinite" />
              </path>
            )}
          </g>
        )
      })}
    </g>
  )
}

// the champagne spilling from a bottle: sideways and upward reach, seconds, and delay
const DROPS: readonly (readonly [dx: number, up: number, dur: number, delay: number])[] = [
  [-4, 9, 1.1, 0], [3.2, 11, 1.3, 0.2], [-1.4, 13, 1.2, 0.4], [4.6, 8, 1, 0.6], [0.8, 12, 1.4, 0.8], [-5, 7, 1.15, 0.3],
  [2.2, 14, 1.25, 1], [-2.6, 10.5, 1.05, 0.7], [5.4, 10, 1.3, 0.1], [-0.4, 8.5, 0.95, 0.5],
]

/**
 * A champagne bottle for New Year, centred on 0,0 (its shoulders): green glass with a cream label
 * and gold foil on the neck. `open`: foam bubbling at its mouth and running down the neck, and
 * champagne spilling up and out of it (still drops when motion is reduced).
 */
function ChampagneBottle({ tilt, open, still }: { tilt: number; open: boolean; still: boolean }) {
  return (
    <g transform={`rotate(${tilt})`}>
      <path
        d="M-5.4 1.4 Q-5.4 -3.2 -1.8 -6 L-1.5 -11.4 L1.5 -11.4 L1.8 -6 Q5.4 -3.2 5.4 1.4 L5.4 13.4 Q5.4 15.4 3.4 15.4 L-3.4 15.4 Q-5.4 15.4 -5.4 13.4 Z"
        fill="#1e5a3b"
        stroke="#113522"
        strokeWidth="0.7"
        strokeLinejoin="round"
      />
      <path d="M-3.8 2.4 V13.4" stroke="#6aa684" strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
      <rect x="-4.6" y="5.6" width="9.2" height="6" rx="0.7" fill="#f4ecd6" stroke="#c9b98f" strokeWidth="0.3" />
      <path d="M-3 8.6 H3" stroke={GOLD_DARK} strokeWidth="0.7" strokeLinecap="round" />
      <path d="M-1.8 -7.8 L1.8 -7.8 L1.5 -11.8 L-1.5 -11.8 Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="0.3" />
      {open && (
        <g>
          {/* foam running down the neck, and bubbling over the mouth */}
          <path d="M1.4 -12 Q2.6 -10 2 -8.4 Q1.6 -7 2.6 -5.8 Q3.3 -4.6 2.6 -3.2" fill="none" stroke="#fffaf0" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M-1.4 -12 Q-2.2 -10.6 -1.8 -9.4" fill="none" stroke="#fffaf0" strokeWidth="1.1" strokeLinecap="round" />
          <circle cx="0" cy="-12.8" r="1.9" fill="#fffaf0" />
          <circle cx="-1.4" cy="-13.9" r="1.3" fill="#fffaf0" />
          <circle cx="1.5" cy="-13.8" r="1.4" fill="#fffaf0" />
          <circle cx="0.2" cy="-15" r="1.1" fill="#fff4cf" />
          {DROPS.map(([dx, up, dur, delay], i) => {
            const r = i % 3 ? 0.75 : 1.05
            const fill = i % 2 ? CHAMPAGNE : '#fffaf0'
            if (still) return i < 4 ? <circle key={i} cx={dx * 0.6} cy={-13 - up * 0.6} r={r} fill={fill} /> : null
            return (
              <circle key={i} cx="0" cy="-13" r={r} fill={fill} opacity="0">
                <animateTransform attributeName="transform" type="translate" values={`0 0;${dx * 0.6} ${-up};${dx} ${-up * 0.7};${dx * 1.3} 2`} keyTimes="0;0.45;0.7;1" dur={`${dur}s`} begin={`${delay}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.75;1" dur={`${dur}s`} begin={`${delay}s`} repeatCount="indefinite" />
              </circle>
            )
          })}
        </g>
      )}
    </g>
  )
}

/**
 * A silver ice bucket on the floor for New Year, its bottom centred on 0,0: the bottle opened and
 * spilling, leaning out of the ice, and drops of cold down the metal.
 */
function IceBucket({ still }: { still: boolean }) {
  const ice: readonly (readonly [number, number, number])[] = [
    [-6.4, -15.4, -12], [-2.2, -16.4, 10], [5.2, -15.6, 16], [7.6, -14.6, -8],
  ]
  return (
    <g>
      {/* the inside of the bucket and the back of its rim, behind the bottle */}
      <ellipse cx="0" cy="-14" rx="9.4" ry="1.7" fill="#6f7a89" />
      <path d="M-9.8 -14 A9.8 1.7 0 0 1 9.8 -14" fill="none" stroke="#7f8a99" strokeWidth="1.1" />
      <g transform="translate(1.6 -19) rotate(16)">
        <ChampagneBottle tilt={0} open still={still} />
      </g>
      {ice.map(([x, y, turn]) => (
        <rect key={x} x={x - 2} y={y - 2} width="4" height="4" rx="0.8" transform={`rotate(${turn} ${x} ${y})`} fill="#dff1fb" stroke="#a9cfe3" strokeWidth="0.4" opacity="0.95" />
      ))}
      {/* the bucket: wider at the top, with a rim, two handles, a shine and drops of cold */}
      <path d="M-9.4 -14 A9.4 1.7 0 0 0 9.4 -14 L6.8 -0.6 Q0 1 -6.8 -0.6 Z" fill="#c9d1dc" stroke="#7f8a99" strokeWidth="0.7" strokeLinejoin="round" />
      <path d="M-6.6 -11.6 L-5 -2" stroke="#f4f7fb" strokeWidth="1.4" strokeLinecap="round" opacity="0.9" />
      <path d="M4.6 -11.8 L3.8 -2" stroke="#9aa5b4" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
      <path d="M-9.8 -14 A9.8 1.7 0 0 0 9.8 -14" fill="none" stroke="#7f8a99" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M-9.6 -11.6 q-2.4 1.6 -0.4 3.6 M9.6 -11.6 q2.4 1.6 0.4 3.6" fill="none" stroke="#7f8a99" strokeWidth="0.9" strokeLinecap="round" />
      {[[-2.4, -8.6], [1.6, -5.2], [5.4, -9.8]].map(([x, y]) => (
        <ellipse key={x} cx={x} cy={y} rx="0.45" ry="0.7" fill="#ffffff" opacity="0.85" />
      ))}
      {/* the champagne that ran over, pooling on the floor */}
      <ellipse cx="3.4" cy="0.4" rx="9" ry="1.2" fill={CHAMPAGNE} opacity="0.55" />
    </g>
  )
}

/**
 * A garland of flowers round the neck (white at New Year, bright at Carnival: see LEIS), its
 * flowers along the curve from `from` to `to` that sags down to `via` (a quadratic's control point),
 * with a leaf between each two.
 */
function Lei({ kind, from, via, to, count, size = 1 }: { kind: keyof typeof LEIS; from: Pt; via: Pt; to: Pt; count: number; size?: number }) {
  const { petals, centre } = LEIS[kind]
  const at = (t: number): Pt => [
    (1 - t) ** 2 * from[0] + 2 * (1 - t) * t * via[0] + t * t * to[0],
    (1 - t) ** 2 * from[1] + 2 * (1 - t) * t * via[1] + t * t * to[1],
  ]
  const flowers = Array.from({ length: count }, (_, i) => at(i / (count - 1)))
  const leaves = Array.from({ length: count - 1 }, (_, i) => at((i + 0.5) / (count - 1)))
  return (
    <g>
      {leaves.map(([x, y], i) => (
        <ellipse key={i} cx={x} cy={y + 1.6 * size} rx={1.1 * size} ry={2 * size} transform={`rotate(${i % 2 ? 35 : -35} ${x} ${y + 1.6 * size})`} fill="#5f9b63" />
      ))}
      {flowers.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${size}) rotate(${i * 23})`}>
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cx={1.45 * Math.cos((a * Math.PI) / 180)} cy={1.45 * Math.sin((a * Math.PI) / 180)} r="1.35" fill={petals[i % petals.length][0]} stroke={petals[i % petals.length][1]} strokeWidth="0.3" />
          ))}
          <circle r="0.95" {...centre} />
        </g>
      ))}
    </g>
  )
}
type Pt = readonly [number, number]
/** The garland a costume comes with, if any (Carnival's is ready for when its mask is drawn). */
function lei(costume: CostumeName | undefined): keyof typeof LEIS | undefined {
  if (costume === 'tiara') return 'newYear'
  if (costume === 'carnivalMask') return 'carnival'
  return undefined
}
/** The garlands: their flowers' petals in turn ([fill, edge]) and the flowers' centre. */
const LEIS = {
  /** New Year: the white of the réveillon, a cream flower now and then, golden centres. */
  newYear: {
    petals: [['#ffffff', '#d9cfb4'], ['#fbeec4', '#d9cfb4'], ['#ffffff', '#d9cfb4']],
    centre: { fill: GOLD },
  },
  /** Carnival: pink, yellow, purple, coral and sky blue, with cream centres. */
  carnival: {
    petals: [['#f27ba8', '#c94f7e'], ['#ffd54a', '#d9a514'], ['#b57be0', '#8550b3'], ['#ff8a5c', '#d9612f'], ['#6cc4f0', '#3b93c2']],
    centre: { fill: '#fff4c2', stroke: GOLD, strokeWidth: 0.3 },
  },
} satisfies Record<string, { petals: readonly (readonly [string, string])[]; centre: SVGProps<SVGCircleElement> }>

/**
 * The New Year ice bucket on its own, for a scene with several cats (the podium); nothing on other
 * days. Its floor is 42/44 of the way down, and it is 28 wide by 44 high (BUCKET_SHAPE in PodiumArt).
 */
export function ChampagneBucket({ className }: { className?: string }) {
  const [costume] = useState(() => costumeOn(new Date()))
  if (costume !== 'tiara') return null
  return (
    <svg className={className} viewBox="-14 -42 28 44" aria-hidden="true">
      <IceBucket still={prefersReducedMotion()} />
    </svg>
  )
}


/** What is behind the cat on a holiday: snow at Christmas, fireworks or sparkles at New Year, confetti on a birthday. */
function Backdrop({ costume, box, still }: { costume: CostumeName | undefined; box: readonly [number, number, number, number]; still: boolean }) {
  if (costume === 'santa') return <Snow box={box} still={still} />
  if (costume === 'tiara') return <Fireworks box={box} still={still} />
  if (costume === 'topHat') return <Sparkles box={box} still={still} />
  if (costume === 'birthdayHat') return <Confetti box={box} still={still} />
  if (costume === 'carnivalMask') return <CarnivalParty box={box} still={still} />
  return null
}

/** What a cat wears on its head today (a holiday's costume), drawn for the upright head. */
function Costume({ costume }: { costume: CostumeName | undefined }) {
  if (costume === 'santa') return <SantaHat />
  if (costume === 'tiara') return <Tiara />
  if (costume === 'topHat') return <TopHat />
  if (costume === 'birthdayHat') return <PartyHat />
  if (costume === 'carnivalMask') return <CarnivalMask />
  return null
}

/** The upright head (ears, face) shared by the lifting cat and the settings face. */
function UprightHead({ coat, clip, happyAt, costume }: { coat: Coat; clip: string; happyAt?: number; costume?: CostumeName }) {
  return (
    <>
      <path d="M43 36 L42.5 14 L56 27 Z M77 36 L77.5 14 L64 27 Z" fill={coat.ear ?? coat.fur} stroke={coat.outline ?? coat.ear ?? coat.fur} strokeWidth="2" strokeLinejoin="round" />
      <path d="M46 31 L46 19.5 L53 27 Z M74 31 L74 19.5 L67 27 Z" fill={coat.earInner} />
      <clipPath id={clip}>
        <ellipse cx="60" cy="42" rx="20" ry="17" />
      </clipPath>
      <ellipse cx="60" cy="42" rx="20" ry="17" fill={coat.fur} />
      <g clipPath={`url(#${clip})`}>{coat.lift.head}</g>
      {coat.outline && <ellipse cx="60" cy="42" rx="20" ry="17" fill="none" {...edge(coat)} />}
      <ellipse cx="60" cy="49.5" rx="8.5" ry="6.2" fill={coat.muzzle} />
      {coat.lift.face}
      {[52, 68].map((x) => (
        <g key={x} transform={`translate(${x} 41)`}>
          <g>
            {/* closed, happy, for a while after a snack (see Snack) */}
            {happyAt !== undefined && (
              <animateTransform
                attributeName="transform"
                type="scale"
                values="1 1;1 0.1;1 0.1;1 1"
                keyTimes="0;0.08;0.92;1"
                dur={`${SNACK.happyFor}s`}
                begin={`${happyAt}s`}
                fill="freeze"
              />
            )}
            <circle r="3.4" fill={coat.iris} />
            <ellipse rx="1.5" ry="2.7" fill={INK} />
            <circle cx="1.1" cy="-1.2" r="0.9" fill="#fff" />
          </g>
        </g>
      ))}
      <path d="M58 46 h4 l-2 2.2 Z" fill={coat.nose} />
      <path d="M60 48.2 v1.4 M56.8 50.6 q1.6 1.6 3.2 0 q1.6 1.6 3.2 0" fill="none" stroke={coat.mouth} strokeWidth="1" strokeLinecap="round" />
      <path d="M48 49 l-9 -1 M48 51 l-9 2 M72 49 l9 -1 M72 51 l9 2" stroke={coat.whisker} strokeWidth="0.7" strokeLinecap="round" />
      <Costume costume={costume} />
    </>
  )
}

export function Cat({ cat, pose, className, title, plates = 0, snackAt, pickUp, once, alternate, delay = 0, bucket = true }: Props) {
  const id = useId()
  const coat = COATS[cat]
  const still = prefersReducedMotion()
  const a11y = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true }
  // a holiday's costume, read when the cat is drawn (it comes and goes by itself on the next drawing)
  const [costume] = useState(() => costumeOn(new Date()))
  const garland = lei(costume)

  if (pose === 'face') {
    return (
      // a hat needs a little more room above the ears
      <svg className={className} viewBox={costume ? '34 4 52 57' : '36 11 48 50'} {...a11y}>
        <UprightHead coat={coat} clip={`${id}head`} costume={costume} />
      </svg>
    )
  }

  if (pose === 'sleep') {
    const tail = 'M94 88 C90 96 52 97 40 92'
    return (
      // data-holiday: something is drawn behind the cat, up to the top of the drawing (see .no-workout-cat)
      <svg className={className} viewBox="14 18 106 82" data-holiday={costume ? '' : undefined} {...a11y}>
        <Backdrop costume={costume} box={[14, 18, 106, 82]} still={still} />
        <clipPath id={`${id}body`}>
          <path d="M30 90 C26 66 50 56 70 58 C92 60 100 76 96 90 Z" />
        </clipPath>
        <clipPath id={`${id}head`}>
          <ellipse cx="36" cy="76" rx="17" ry="14" />
        </clipPath>
        {/* body, curled up */}
        <g transform={coat.girth ? `translate(0 90) scale(1 ${coat.girth}) translate(0 -90)` : undefined}>
          <path d="M30 90 C26 66 50 56 70 58 C92 60 100 76 96 90 Z" fill={coat.fur} {...edge(coat)} />
          <g clipPath={`url(#${id}body)`}>{coat.sleep.body}</g>
        </g>
        {coat.outline && <path d={tail} fill="none" stroke={coat.outline} strokeWidth="8.4" strokeLinecap="round" />}
        <path d={tail} fill="none" stroke={coat.tail ?? coat.limb} strokeWidth="6.5" strokeLinecap="round" />
        {coat.sleep.tail}
        {/* head resting on the floor */}
        {/* (under the Santa hat, the ears are tucked in; a party hat sits between them) */}
        {costume !== 'santa' && (
          <>
            {/* their bases inside the head, which is drawn over them, so they grow out of it */}
            <path d="M22 70 L21 54 L32.5 64 Z M41.5 65 L46.5 51.5 L50 69.5 Z" fill={coat.ear ?? coat.fur} stroke={coat.outline ?? coat.ear ?? coat.fur} strokeWidth="2" strokeLinejoin="round" />
            <path d="M24.5 66 L24 58 L29.5 63.5 Z M43.4 63.6 L46.3 56.2 L48.4 66.5 Z" fill={coat.earInner} />
          </>
        )}
        {garland && <Lei kind={garland} from={[22, 82]} via={[36, 99]} to={[51, 81]} count={8} size={0.9} />}
        <ellipse cx="36" cy="76" rx="17" ry="14" fill={coat.fur} />
        <g clipPath={`url(#${id}head)`}>{coat.sleep.head}</g>
        {coat.outline && <ellipse cx="36" cy="76" rx="17" ry="14" fill="none" {...edge(coat)} />}
        <ellipse cx="36" cy="82" rx="7" ry="5" fill={coat.muzzle} />
        {coat.sleep.face}
        <path d="M26 75 q3 2.4 6 0 M40 75 q3 2.4 6 0" fill="none" stroke={coat.lid} strokeWidth="1.3" strokeLinecap="round" />
        <path d="M34.3 79.5 h3.4 l-1.7 1.8 Z" fill={coat.nose} />
        {/* the costume, pulled over the ears of the head lying down (tilted like it) */}
        {costume && (
          <g transform="translate(37.5 76.6) rotate(-4) scale(0.85) translate(-60 -42)">
            <Costume costume={costume} />
          </g>
        )}
        <ellipse cx="48" cy="90" rx="7" ry="3.6" fill={coat.paw} {...pawEdge(coat)} />
        {/* its dumbbells on the floor, waiting (it picks them up when it wakes, see pickUp); at New Year, the champagne */}
        {costume === 'tiara' ? (
          bucket && <g transform="translate(108 95) scale(0.85)">
            <IceBucket still={still} />
          </g>
        ) : [99, 112].map((x) => (
          <g key={x} transform={`translate(${x} 93) scale(0.7)`}>
            <rect x="-9" y="-1.2" width="18" height="2.4" rx="1" className="cat-bar" />
            <rect x="-11" y="-5" width="5" height="10" rx="1.5" className="cat-iron" />
            <rect x="6" y="-5" width="5" height="10" rx="1.5" className="cat-iron" />
          </g>
        ))}
        {/* Zzz */}
        <g fontFamily="system-ui, sans-serif" fontWeight="700" fill="#9a9aa5">
          {[
            { x: 52, y: 46, size: 8, letter: 'z' },
            { x: 60, y: 36, size: 11, letter: 'Z' },
            { x: 70, y: 26, size: 14, letter: 'Z' },
          ].map((z, i) => (
            <text key={i} x={z.x} y={z.y} fontSize={z.size} opacity={still ? 1 : 0}>
              {z.letter}
              {!still && (
                <>
                  <animate attributeName="opacity" values="0;1;0" dur="3s" begin={`${i}s`} repeatCount="indefinite" />
                  <animateTransform attributeName="transform" type="translate" values="0 4;4 -4" dur="3s" begin={`${i}s`} repeatCount="indefinite" />
                </>
              )}
            </text>
          ))}
        </g>
      </svg>
    )
  }

  const tail = 'M78 86 C96 90 100 72 92 64 C88 60 84 64 87 67'
  const arms = [
    ['M45 64 Q30 52 33 30', 'M45 64 Q31 40 35 12'],
    ['M75 64 Q90 52 87 30', 'M75 64 Q89 40 85 12'],
  ]
  // Picking up: arms reaching down to the dumbbells on the floor, lifting them to the chest, then
  // the presses start. The lift animations begin after it (and take over from the freeze).
  const intro = pickUp && !still ? pickUp : undefined
  const start = (intro ?? Number.parseFloat(LIFT.begin)) + delay
  const begin = `${start}s`
  // once: only the way up (the first 45% of a press), then held there
  const lift = once
    ? { begin, dur: '0.72s', fill: 'freeze' as const, calcMode: 'spline' as const, keyTimes: '0;1', keySplines: '.4 0 .2 1' }
    : { ...LIFT, begin }
  // alternating: the second arm (and its dumbbell) half a press behind the first
  const sides = alternate && !once ? [lift, { ...lift, begin: `${start + Number.parseFloat(LIFT.dur) / 2}s` }] : [lift, lift]
  /** An attribute's values over a press: rest, up, rest; or just rest, up when pressing once. */
  const press = (rest: string | number, up: string | number) => (once ? `${rest};${up}` : `${rest};${up};${rest}`)
  const reach = ['M45 64 Q36 78 35 90', 'M75 64 Q84 78 85 90']

  const introTiming = { begin: '0.01s', dur: `${intro}s`, fill: 'freeze' as const, calcMode: 'spline' as const }
  return (
    <svg className={className} viewBox="10 -2 100 100" {...a11y}>
      <Backdrop costume={costume} box={[10, -2, 100, 100]} still={still} />
      {/* New Year: the champagne in its ice bucket on the floor, beside the cat */}
      {costume === 'tiara' && bucket && (
        <g transform="translate(24 96) scale(1.2)">
          <IceBucket still={still} />
        </g>
      )}
      <defs>
        {/* one dumbbell per arm timing (the same one twice unless alternating) */}
        {(alternate ? sides : [lift]).map((timing, side) => (
        <g key={side} id={`${id}db${side}`}>
          <rect x="-10" y="-1.3" width="20" height="2.6" rx="1.2" className="cat-bar" />
          {/* the plates grow (more weight) as the dumbbell goes up and shrink back as it comes down,
              each keeping its inner edge: [x at rest, x lifted] */}
          {[
            [-13, -17],
            [8, 8],
          ].map(([x, xUp]) => (
            <rect key={x} x={x} y="-6.5" width="5" height="13" rx="1.6" className="cat-iron">
              {!still && (
                <>
                  <animate attributeName="x" values={press(x, xUp)} {...timing} />
                  <animate attributeName="width" values={press(5, 9)} {...timing} />
                  <animate attributeName="y" values={press(-6.5, -9)} {...timing} />
                  <animate attributeName="height" values={press(13, 18)} {...timing} />
                </>
              )}
            </rect>
          ))}
          {/* extra, thinner plates outside the main ones, moving out as those grow: [x at rest, x lifted] */}
          {Array.from({ length: Math.min(plates, 2) }, (_, i) => i + 1).flatMap((k) =>
            [
              [-13 - 4 * k, -17 - 4 * k],
              [9.5 + 4 * k, 13.5 + 4 * k],
            ].map(([x, xUp]) => (
              <rect key={`${k}${x}`} x={x} y="-5.25" width="3.5" height="10.5" rx="1.2" className="cat-iron">
                {!still && <animate attributeName="x" values={press(x, xUp)} {...timing} />}
              </rect>
            )),
          )}
        </g>
        ))}
        <clipPath id={`${id}body`}>
          <ellipse cx="60" cy="74" rx="21" ry="20" />
        </clipPath>
      </defs>
      {/* picking up: the cat rises from a crouch (scaled from its feet) */}
      <g transform="translate(60 95)">
        <g>
          {intro && <animateTransform attributeName="transform" type="scale" values="1 0.86;1 0.86;1 1" keyTimes="0;0.25;1" keySplines=".4 0 .2 1;.4 0 .2 1" {...introTiming} />}
          <g transform="translate(-60 -95)">
      {/* tail */}
      {coat.outline && <path d={tail} fill="none" stroke={coat.outline} strokeWidth="7.8" strokeLinecap="round" />}
      <path d={tail} fill="none" stroke={coat.tail ?? coat.limb} strokeWidth="6" strokeLinecap="round" />
      {coat.lift.tail}
      {/* body */}
      <g transform={coat.girth ? `translate(60 0) scale(${coat.girth} 1) translate(-60 0)` : undefined}>
      <ellipse cx="60" cy="74" rx="21" ry="20" fill={coat.fur} {...edge(coat)} />
      <g clipPath={`url(#${id}body)`}>
        <ellipse cx="60" cy="78" rx="11" ry="14" fill={coat.belly} />
        {coat.lift.body}
        {/* defined chest and six-pack */}
        <g fill="none" stroke={coat.abs} strokeWidth="1.1" strokeLinecap="round">
          <path d="M52.5 68.6 Q56.3 71.2 60 69.6 Q63.7 71.2 67.5 68.6" />
          <path d="M60 70.6 V88.6" />
          <path d="M54 75.4 Q57 76.8 60 75.8 Q63 76.8 66 75.4" />
          <path d="M54.4 81.2 Q57 82.5 60 81.6 Q63 82.5 65.6 81.2" />
          <path d="M55.6 86.8 Q57.6 87.8 60 87.2 Q62.4 87.8 64.4 86.8" />
        </g>
      </g>
      </g>
      <ellipse cx="50" cy="93" rx="7" ry="4" fill={coat.paw} {...pawEdge(coat)} />
      <ellipse cx="70" cy="93" rx="7" ry="4" fill={coat.paw} {...pawEdge(coat)} />
      {/* arms pressing a dumbbell in each paw */}
      {arms.map(([down, up], i) =>
        [coat.outline && { color: coat.outline, width: 8.8 }, { color: coat.limb, width: 7 }].map(
          (stroke, j) =>
            stroke && (
              <path key={`${i}${j}`} d={still ? up : intro ? reach[i] : down} fill="none" stroke={stroke.color} strokeWidth={stroke.width} strokeLinecap="round">
                {intro && <animate attributeName="d" values={`${reach[i]};${reach[i]};${down}`} keyTimes="0;0.3;1" keySplines=".4 0 .2 1;.4 0 .2 1" {...introTiming} />}
                {!still && <animate attributeName="d" values={press(down, up)} {...sides[i]} />}
              </path>
            ),
        ),
      )}
      {/* the dumbbells in the paws: one group for both, or one per arm when alternating */}
      {(alternate ? [[35], [85]] : [[35, 85]]).map((xs, side) => (
        <g key={side} transform={still ? undefined : intro ? 'translate(0 78)' : 'translate(0 18)'}>
          {intro && <animateTransform attributeName="transform" type="translate" values="0 78;0 78;0 18" keyTimes="0;0.3;1" keySplines=".4 0 .2 1;.4 0 .2 1" {...introTiming} />}
          {!still && <animateTransform attributeName="transform" type="translate" values={press('0 18', '0 0')} {...sides[side]} />}
          {xs.map((x) => (
            <use key={x} href={`#${id}db${side}`} x={x} y="12" />
          ))}
          {xs.map((x) => (
            <circle key={x} cx={x} cy="12" r="4.6" fill={coat.paw} {...pawEdge(coat)} />
          ))}
        </g>
      ))}
      {garland && <Lei kind={garland} from={[48, 51.5]} via={[60, 80]} to={[72, 51.5]} count={9} />}
      <UprightHead coat={coat} clip={`${id}head`} happyAt={snackAt === undefined || still ? undefined : snackAt + SNACK.happy} costume={costume} />
      {snackAt !== undefined && !still && <Snack coat={coat} at={snackAt} />}
          </g>
        </g>
      </g>
    </svg>
  )
}


/**
 * A treat for the cat: a cookie ("getting a cookie" for doing well) drops into its mouth, which opens to take it; it chews, the
 * cheeks puffing, swallows (a lump going down its chest), then shuts its eyes happily (see
 * UprightHead) and a heart rises. `at`: when the cookie starts falling, in seconds of the drawing.
 */
function Snack({ coat, at }: { coat: Coat; at: number }) {
  const t = (offset: number) => `${at + offset}s`
  const once = { fill: 'freeze' as const }
  return (
    <g>
      {/* the cookie, falling into the mouth */}
      <g opacity="0">
        <set attributeName="opacity" to="1" begin={t(0)} />
        <set attributeName="opacity" to="0" begin={t(SNACK.eaten)} />
        <g transform="translate(70 -12)">
          <animateTransform
            attributeName="transform"
            type="translate"
            values="70 -12;60 51"
            dur={`${SNACK.eaten}s`}
            begin={t(0)}
            calcMode="spline"
            keyTimes="0;1"
            keySplines=".5 0 .9 .6"
            {...once}
          />
          <g transform="rotate(-60)">
            <animateTransform attributeName="transform" type="rotate" values="-60;-100" dur={`${SNACK.eaten}s`} begin={t(0)} {...once} />
            {/* a chocolate-chip cookie: the cat "gets a cookie" (a treat for doing well) */}
            <g transform="scale(1.5)">
              <circle r="4.4" fill="#d9a05b" stroke="#a8692c" strokeWidth="0.7" />
              <circle cx="-1.6" cy="-1.5" r="0.75" fill="#5a3218" />
              <circle cx="1.7" cy="-0.6" r="0.65" fill="#5a3218" />
              <circle cx="-0.4" cy="1.8" r="0.7" fill="#5a3218" />
              <circle cx="2" cy="2.1" r="0.5" fill="#5a3218" />
              <circle cx="-2.6" cy="1" r="0.45" fill="#5a3218" />
            </g>
          </g>
        </g>
      </g>
      {/* the mouth, opening to take it */}
      <g transform="translate(60 51.5)">
        <g transform="scale(0)">
          <animateTransform
            attributeName="transform"
            type="scale"
            values="0;1;1;0"
            keyTimes="0;0.35;0.75;1"
            dur={`${SNACK.chew - SNACK.open}s`}
            begin={t(SNACK.open)}
            {...once}
          />
          <ellipse rx="3.4" ry="3" fill="#6b2e2e" />
          <ellipse cy="1.4" rx="2" ry="1.1" fill="#e58c8c" />
        </g>
      </g>
      {/* chewing: the cheeks puff out and back, three times */}
      <g opacity="0">
        <set attributeName="opacity" to="1" begin={t(SNACK.chew)} />
        <set attributeName="opacity" to="0" begin={t(SNACK.gulp)} />
        {[53.2, 66.8].map((x) => (
          <g key={x} transform={`translate(${x} 50.6)`}>
            <g transform="scale(0.6)">
              <animateTransform
                attributeName="transform"
                type="scale"
                values="0.6;1.4;1;1.4;1;1.35;0.6"
                dur={`${SNACK.gulp - SNACK.chew}s`}
                begin={t(SNACK.chew)}
                {...once}
              />
              <ellipse rx="4.4" ry="3.6" fill={coat.muzzle} {...edge(coat, 0.8)} />
            </g>
          </g>
        ))}
        <path d="M56.8 50.6 q1.6 1.6 3.2 0 q1.6 1.6 3.2 0" fill="none" stroke={coat.mouth} strokeWidth="1" strokeLinecap="round" />
      </g>
      {/* the gulp: a lump going down the chest */}
      <circle cx="60" cy="60" r="2.3" fill={coat.belly} stroke={coat.abs} strokeWidth="0.8" opacity="0">
        <animate attributeName="cy" values="59;71" dur="0.45s" begin={t(SNACK.gulp)} {...once} />
        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.7;1" dur="0.45s" begin={t(SNACK.gulp)} {...once} />
      </circle>
      {/* happy: eyes shut in a smile (^ ^) while the eyes are closed (see UprightHead), and hearts rising */}
      <g fill="none" stroke={INK} strokeWidth="1.5" strokeLinecap="round" opacity="0">
        <set attributeName="opacity" to="1" begin={t(SNACK.happy + 0.1)} />
        <set attributeName="opacity" to="0" begin={t(SNACK.happy + SNACK.happyFor - 0.12)} />
        <path d="M48.6 42 Q52 37.6 55.4 42 M64.6 42 Q68 37.6 71.4 42" />
      </g>
      {[
        [80, 26, 88, 2, 0],
        [40, 30, 33, 8, 0.35],
      ].map(([x, y, x2, y2, delay]) => (
        <g key={x} opacity="0" transform={`translate(${x} ${y})`}>
          <animateTransform attributeName="transform" type="translate" values={`${x} ${y};${x2} ${y2}`} dur="1.4s" begin={t(SNACK.happy + delay)} {...once} />
          <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.6;1" dur="1.4s" begin={t(SNACK.happy + delay)} {...once} />
          <path d="M0 -2.2 C0 -6 -6 -6 -6 -1.8 C-6 1.8 -1.5 3.9 0 6 C1.5 3.9 6 1.8 6 -1.8 C6 -6 0 -6 0 -2.2 Z" fill="#ff5c7a" />
        </g>
      ))}
    </g>
  )
}

/** A turn of the pedals, or two steps of a run, in seconds. */
const TURN_S = { bike: 1.1, run: 0.72 }
const CARDIO_TAIL = 'M47 62 C32 64 28 50 36 42 C40 38 44 42 41 46'
const CARDIO_TAIL_UP = 'M47 62 C30 60 24 52 30 42 C33 37 38 40 36 45'
const REAR = 32
const FRONT = 110
/** Where the body, the head and the tail (drawn as on the bike) go; running, more upright. */
const CARDIO_POSE = {
  bike: { body: 'rotate(-38 67 54)', head: 'translate(90 33)', tail: undefined },
  run: { body: 'translate(-6 4) rotate(-64 67 54)', head: 'translate(79 30)', tail: 'translate(0 11)' },
}
/** The legs while paused: on the bike, the near foot on the ground and the far one on its pedal. */
const STANDING = {
  bike: { near: { d: 'M61 64 Q70 84 56 104', foot: '58 110', tilt: 0 }, far: undefined },
  run: { near: { d: 'M55 76 Q57 92 52 106', foot: '53 109', tilt: 0 }, far: { d: 'M57 76 Q65 92 65 106', foot: '66 109', tilt: 0 } },
}
/** A runner's arm: back, forward, and down while paused; `wrist` is the forearm's angle. */
const ARM = {
  back: { d: 'M68 50 Q49 55 58 69', hand: '58 69', wrist: 58 },
  forward: { d: 'M68 50 Q68 69 87 58', hand: '87 58', wrist: -30 },
  down: { d: 'M68 50 Q62 62 69 72', hand: '69 72', wrist: 55 },
}
/** The runner's smartwatch, on the near wrist: behind a paw at the origin, the forearm coming from the left. */
const WATCH = (
  <g transform="translate(-7 0)">
    <path d="M-1.7 -3.9 h3.4 v7.8 h-3.4 Z" className="cardio-gear" />
    <rect x="-3.2" y="-3" width="6.4" height="6" rx="1.6" fill="#1d2129" stroke="#c9ced8" strokeWidth="0.8" />
    <path d="M-2 .3 h1 l.8 -1.6 1 2.8 .6 -1.2 h.8" fill="none" stroke="#5fe08a" strokeWidth="0.7" strokeLinejoin="round" />
  </g>
)

/**
 * The cat doing cardio: on its bike, with a helmet and a basket (its bottle and protein bar in it),
 * or running, with trainers, a headband and a smartwatch. `paused`: standing. What it wears takes the place of a
 * holiday's costume.
 */
export function CardioCat({ cat, kind, paused, className }: { cat: CatId; kind: RideKind; paused?: boolean; className?: string }) {
  const id = useId()
  const coat = COATS[cat]
  const still = paused || prefersReducedMotion()
  const onBike = kind === 'bike'
  const turnS = TURN_S[kind]
  const pose = CARDIO_POSE[kind]
  const legs = onBike ? PEDALLING : RUNNING
  const loop = (seconds: number) => ({ dur: `${seconds}s`, begin: '0.01s', repeatCount: 'indefinite' })
  const spin = (seconds: number) =>
    !still && <animateTransform attributeName="transform" type="rotate" from="0" to="360" {...loop(seconds)} />
  const bob = !still && (
    <animateTransform attributeName="transform" type="translate" values={onBike ? '0 0;0 -1;0 0' : '0 0.6;0 -2;0 0.6'} {...loop(turnS / 2)} />
  )

  /** Outline first (pale coats), then the limb, then a shade on the far one. */
  const line = (d: string, width: number, far: boolean, moves?: readonly string[]) =>
    [
      coat.outline && { stroke: coat.outline, strokeWidth: width + 1.8 },
      { stroke: coat.limb, strokeWidth: width },
      far && { stroke: '#000', strokeWidth: width, strokeOpacity: 0.14 },
    ].map(
      (layer, i) =>
        layer && (
          <path key={i} d={d} fill="none" strokeLinecap="round" strokeLinejoin="round" {...layer}>
            {!still && moves && <animate attributeName="d" values={moves.join(';')} {...loop(turnS)} />}
          </path>
        ),
    )

  const leg = (side: 'near' | 'far') => {
    const steps = legs[side]
    const standing = paused ? STANDING[kind][side] : undefined
    const at = standing ?? steps[0]
    return (
      <>
        {line(at.d, 8, side === 'far', steps.map((s) => s.d))}
        <g transform={`translate(${at.foot})`}>
          {!still && <animateTransform attributeName="transform" type="translate" values={steps.map((s) => s.foot).join(';')} {...loop(turnS)} />}
          {onBike ? (
            <>
              {!standing && <rect x="-5" width="10" height="2.4" rx="1.2" className="cat-iron" />}
              <ellipse cx="1" cy="-2" rx={standing ? 7 : 5.6} ry={standing ? 3.6 : 3.2} fill={coat.paw} {...pawEdge(coat)} />
            </>
          ) : (
            <g>
              {!still && <animateTransform attributeName="transform" type="rotate" values={steps.map((s) => s.tilt.toFixed(0)).join(';')} {...loop(turnS)} />}
              <path d="M-5.4 1 V-5 Q-2 -6.6 1 -5.4 Q4 -3 8 -2.6 Q9.6 -1.6 9.4 1 Z" className="cardio-gear" />
              <path d="M-5.4 1.2 H9.2" stroke="#a3988a" strokeWidth="3" strokeLinecap="round" />
              <path d="M-5.4 1.2 H9.2" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
            </g>
          )}
        </g>
      </>
    )
  }

  /** A runner's arms go against the legs. */
  const arm = (far: boolean) => {
    const [from, to] = far ? [ARM.forward, ARM.back] : [ARM.back, ARM.forward]
    const at = paused ? ARM.down : from
    return (
      <g transform={far ? 'translate(3 0)' : undefined}>
        {line(at.d, 7, far, [from.d, to.d, from.d])}
        <g transform={`translate(${at.hand})`}>
          {!still && <animateTransform attributeName="transform" type="translate" values={`${from.hand};${to.hand};${from.hand}`} {...loop(turnS)} />}
          <circle r="4.4" fill={coat.paw} {...pawEdge(coat)} />
          {!far && (
            <g transform={`rotate(${at.wrist})`}>
              {!still && <animateTransform attributeName="transform" type="rotate" values={`${from.wrist};${to.wrist};${from.wrist}`} {...loop(turnS)} />}
              {WATCH}
            </g>
          )}
        </g>
      </g>
    )
  }

  const wheel = (x: number) => (
    <g transform={`translate(${x} 92)`}>
      <circle r="18" className="bike-tyre" />
      <g className="bike-spokes">
        {spin(1.4)}
        <path d="M-16 0 H16 M0 -16 V16 M-11.3 -11.3 L11.3 11.3 M-11.3 11.3 L11.3 -11.3" />
      </g>
      <circle r="2.4" className="cat-iron" />
    </g>
  )

  const bike = onBike && (
    <>
      <path d="M98 63 Q102 72 110 92 M32 92 L68 90 L56 70 Z M56 70 L99 66 L68 90" className="bike-frame" />
      <path d="M56 72 L54.5 67" className="bike-bar" />
      {/* the basket, with a water bottle and a protein bar standing in it */}
      <g transform="rotate(-7 110 56)">
        <rect x="106.6" y="43" width="7" height="18" rx="2" fill="#4c9be8" />
        <rect x="106.6" y="49" width="7" height="4.4" fill="#d9ecff" />
        <rect x="107.4" y="40.4" width="5.4" height="3.2" rx="1" fill="#54708f" />
        <rect x="109" y="38" width="2.2" height="3" rx="1" fill="#54708f" />
      </g>
      <g transform="rotate(14 119 56)">
        <path d="M115.4 43.4 l1.2 -1.2 1.2 1.2 1.2 -1.2 1.2 1.2 1.2 -1.2 1.2 1.2 V62 H115.4 Z" fill="#8e44ad" />
        <rect x="115.4" y="47" width="7.2" height="7" fill="#f6d365" />
        <path d="M117.2 49.2 h3.6 M117.2 51.6 h3.6" stroke="#8e44ad" strokeWidth="0.9" />
      </g>
      <path d="M105 55 h20 l-3 14 h-14 Z" fill="#c98d4e" />
      <path d="M106 59.6 h18 M107 64.4 h16 M111 55 l1.4 14 M115 55 v14 M119 55 l-1.4 14" stroke="#8a5a2b" strokeWidth="0.8" fill="none" />
      <g transform={`translate(${PEDALS.x} ${PEDALS.y})`}>
        <circle r="4.6" className="cat-iron" />
        <g>
          {spin(turnS)}
          <path d={`M${-PEDALS.crank} 0 H${PEDALS.crank}`} className="bike-bar" />
        </g>
      </g>
      <path d="M98 66 L96.5 57 Q98 54 104 56" className="bike-bar" />
    </>
  )

  return (
    <svg className={className} viewBox="-2 2 138 114" aria-hidden="true">
      <clipPath id={`${id}body`}>
        <ellipse cx="67" cy="54" rx="23" ry={15.5 * (coat.girth ?? 1)} />
      </clipPath>
      {!still &&
        [
          [6, 34, 14, 0],
          [0, 52, 12, 0.5],
          [8, 70, 9, 0.9],
        ].map(([x, y, length, begin]) => (
          <path key={y} d={`M${x} ${y} h${length}`} className="cardio-wind">
            <animate attributeName="opacity" values="0;.8;0" dur="1.2s" begin={`${begin}s`} repeatCount="indefinite" />
            <animateTransform attributeName="transform" type="translate" values="10 0;-10 0" dur="1.2s" begin={`${begin}s`} repeatCount="indefinite" />
          </path>
        ))}
      <path d="M-30 111.8 H170" className="cardio-road">
        {!still && <animate attributeName="stroke-dashoffset" from="0" to="48" {...loop(turnS)} />}
      </path>
      {onBike && (
        <>
          {wheel(REAR)}
          {wheel(FRONT)}
        </>
      )}
      {!onBike && (
        <g>
          {bob}
          {arm(true)}
        </g>
      )}
      {leg('far')}
      {bike}
      <g>
        {bob}
        <g transform={pose.tail}>
          {[coat.outline && { stroke: coat.outline, strokeWidth: 7.8 }, { stroke: coat.tail ?? coat.limb, strokeWidth: 6 }].map(
            (layer, i) =>
              layer && (
                <path key={i} d={CARDIO_TAIL} fill="none" strokeLinecap="round" {...layer}>
                  {!still && <animate attributeName="d" values={`${CARDIO_TAIL};${CARDIO_TAIL_UP};${CARDIO_TAIL}`} {...loop(1.6)} />}
                </path>
              ),
          )}
        </g>
        {onBike && <path d="M45 66 q9 -4 19 0 q-1 3.6 -9 3.4 q-9 0 -10 -3.4 Z" className="cat-iron" />}
        <g transform={pose.body}>
          <ellipse cx="67" cy="54" rx="23" ry={15.5 * (coat.girth ?? 1)} fill={coat.fur} {...edge(coat)} />
          <g clipPath={`url(#${id}body)`}>
            <ellipse cx="69" cy="61" rx="15" ry="7.5" fill={coat.belly} />
            {coat.leaning}
          </g>
        </g>
      </g>
      {leg('near')}
      <g>
        {bob}
        <g transform={`${pose.head} rotate(4) scale(.86) translate(-60 -42)`}>
          <UprightHead coat={coat} clip={`${id}head`} />
          {onBike ? (
            <>
              <path d="M40.5 36 C40 19 50 14.5 60 14.5 C70 14.5 80 19 79.5 36 Q60 28 40.5 36 Z" className="cardio-gear" />
              <path d="M52 18.5 Q50 24 50.5 30 M60 16.5 V29 M68 18.5 Q70 24 69.5 30" fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M41.5 37 Q44 54 55 58.4 M78.5 37 Q76 54 65 58.4" fill="none" stroke={cat === 'tortie' ? '#9aa1ad' : '#3a3f4a'} strokeWidth="1.1" />
            </>
          ) : (
            <>
              <path d="M41.2 35.6 Q42.4 31.6 44.8 29 Q60 23.6 75.2 29 Q77.6 31.6 78.8 35.6 Q60 28.6 41.2 35.6 Z" className="cardio-gear" />
              <path d="M43.2 32.4 Q60 26.2 76.8 32.4" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="1.4" />
            </>
          )}
        </g>
        {onBike ? (
          <>
            {line('M79 52 Q86 64 100 56.5', 7, false)}
            <circle cx="101" cy="56" r="4.4" fill={coat.paw} {...pawEdge(coat)} />
          </>
        ) : (
          arm(false)
        )}
      </g>
    </svg>
  )
}
