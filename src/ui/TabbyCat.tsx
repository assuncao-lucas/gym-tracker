import { useId } from 'react'

/** The app's mascot: an orange tabby ("gato malhado"). Fixed colours, the same in every theme. */
const FUR = '#f08c3a'
const FUR_DARK = '#e8822e'
const STRIPE = '#b5541b'
const CREAM = '#fde6c8'
const PINK = '#f6a5a0'
const NOSE = '#e0707a'
const INK = '#2b1d14'

export type CatPose = 'sleep' | 'lift'

interface Props {
  pose: CatPose
  className?: string
  /** Accessible name; without one the drawing is decorative. */
  title?: string
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** SMIL timing shared by the lifting arms and dumbbells: press up, then lower, over 1.6 s. */
const LIFT = {
  dur: '1.6s',
  repeatCount: 'indefinite',
  keyTimes: '0;0.45;1',
  calcMode: 'spline',
  keySplines: '.4 0 .2 1;.4 0 .2 1',
} as const

export function TabbyCat({ pose, className, title }: Props) {
  const id = useId()
  const still = prefersReducedMotion()
  const a11y = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true }
  return pose === 'sleep' ? (
    <svg className={className} viewBox="14 18 106 82" {...a11y}>
      {/* body, curled up */}
      <path d="M30 90 C26 66 50 56 70 58 C92 60 100 76 96 90 Z" fill={FUR} />
      <path d="M58 60 q4 6 2 12 M70 59 q4 7 2 14 M82 63 q3 6 1 12" fill="none" stroke={STRIPE} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M94 88 C90 96 52 97 40 92" fill="none" stroke={FUR_DARK} strokeWidth="6.5" strokeLinecap="round" />
      <path d="M70 92 l1 4.5 M80 91.5 l1 4.5" stroke={STRIPE} strokeWidth="2" strokeLinecap="round" />
      {/* head resting on the floor */}
      <path d="M22 70 L21 54 L32 62 Z M44 62 L46 50 L52 63 Z" fill={FUR} stroke={FUR} strokeWidth="2" strokeLinejoin="round" />
      <path d="M24.5 66 L24 58 L29.5 63 Z M45.5 62 L46.5 55 L49.5 62 Z" fill={PINK} />
      <ellipse cx="36" cy="76" rx="17" ry="14" fill={FUR} />
      <path d="M32 63.5 l1 5 M37 63 l0 5.5 M42 64 l-1 5" stroke={STRIPE} strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="36" cy="82" rx="7" ry="5" fill={CREAM} />
      <path d="M26 75 q3 2.4 6 0 M40 75 q3 2.4 6 0" fill="none" stroke={INK} strokeWidth="1.3" strokeLinecap="round" />
      <path d="M34.3 79.5 h3.4 l-1.7 1.8 Z" fill={NOSE} />
      <ellipse cx="48" cy="90" rx="7" ry="3.6" fill={CREAM} />
      {/* its dumbbell, waiting */}
      <g transform="translate(108 92) scale(0.85)">
        <rect x="-9" y="-1.2" width="18" height="2.4" rx="1" className="cat-bar" />
        <rect x="-11" y="-5" width="5" height="10" rx="1.5" className="cat-iron" />
        <rect x="6" y="-5" width="5" height="10" rx="1.5" className="cat-iron" />
      </g>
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
  ) : (
    <svg className={className} viewBox="10 -2 100 100" {...a11y}>
      <defs>
        <g id={`${id}db`}>
          <rect x="-10" y="-1.3" width="20" height="2.6" rx="1.2" className="cat-bar" />
          <rect x="-13" y="-6.5" width="5" height="13" rx="1.6" className="cat-iron" />
          <rect x="8" y="-6.5" width="5" height="13" rx="1.6" className="cat-iron" />
        </g>
      </defs>
      {/* tail */}
      <path d="M78 86 C96 90 100 72 92 64 C88 60 84 64 87 67" fill="none" stroke={FUR_DARK} strokeWidth="6" strokeLinecap="round" />
      <path d="M92 76 l5 -1 M95 68 l4 2" stroke={STRIPE} strokeWidth="2" strokeLinecap="round" />
      {/* body */}
      <ellipse cx="60" cy="74" rx="21" ry="20" fill={FUR} />
      <ellipse cx="60" cy="78" rx="11" ry="14" fill={CREAM} />
      <path d="M41 70 l6 1 M40 78 l6 0 M79 70 l-6 1 M80 78 l-6 0" stroke={STRIPE} strokeWidth="2.2" strokeLinecap="round" />
      <ellipse cx="50" cy="93" rx="7" ry="4" fill={CREAM} />
      <ellipse cx="70" cy="93" rx="7" ry="4" fill={CREAM} />
      {/* arms pressing a dumbbell in each paw */}
      {[
        ['M45 64 Q30 52 33 30', 'M45 64 Q31 40 35 12'],
        ['M75 64 Q90 52 87 30', 'M75 64 Q89 40 85 12'],
      ].map(([down, up], i) => (
        <path key={i} d={still ? up : down} fill="none" stroke={FUR_DARK} strokeWidth="7" strokeLinecap="round">
          {!still && <animate attributeName="d" values={`${down};${up};${down}`} {...LIFT} />}
        </path>
      ))}
      <g transform={still ? undefined : 'translate(0 18)'}>
        {!still && <animateTransform attributeName="transform" type="translate" values="0 18;0 0;0 18" {...LIFT} />}
        <use href={`#${id}db`} x="35" y="12" />
        <use href={`#${id}db`} x="85" y="12" />
        <circle cx="35" cy="12" r="4.6" fill={CREAM} />
        <circle cx="85" cy="12" r="4.6" fill={CREAM} />
      </g>
      {/* head */}
      <path d="M43 36 L44 16 L56 27 Z M77 36 L76 16 L64 27 Z" fill={FUR} stroke={FUR} strokeWidth="2" strokeLinejoin="round" />
      <path d="M46 31 L46.5 21 L53 27 Z M74 31 L73.5 21 L67 27 Z" fill={PINK} />
      <ellipse cx="60" cy="42" rx="20" ry="17" fill={FUR} />
      <path d="M55 27 l1 6 M60 26 l0 7 M65 27 l-1 6" stroke={STRIPE} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M40.5 41 l5 1 M41 46 l5 0 M79.5 41 l-5 1 M79 46 l-5 0" stroke={STRIPE} strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="60" cy="49" rx="8" ry="6" fill={CREAM} />
      <circle cx="52" cy="41" r="2.8" fill={INK} />
      <circle cx="68" cy="41" r="2.8" fill={INK} />
      <circle cx="53" cy="40" r="0.9" fill="#fff" />
      <circle cx="69" cy="40" r="0.9" fill="#fff" />
      <path d="M58 46 h4 l-2 2.2 Z" fill={NOSE} />
      <path d="M60 48.2 v1.4 M56.8 50.6 q1.6 1.6 3.2 0 q1.6 1.6 3.2 0" fill="none" stroke={INK} strokeWidth="1" strokeLinecap="round" />
      <path d="M48 49 l-9 -1 M48 51 l-9 2 M72 49 l9 -1 M72 51 l9 2" stroke="#8a6a55" strokeWidth="0.7" strokeLinecap="round" />
    </svg>
  )
}
