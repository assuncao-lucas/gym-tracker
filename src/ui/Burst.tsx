import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/** The confetti: paper bits, stars and little dumbbell plates. */
type Kind = 'paper' | 'star' | 'plate'

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  spin: number
  size: number
  color: string
  kind: Kind
}

const GRAVITY = 900 // px/s²
const DRAG = 0.985
const LIFE = 2.6 // s

function star(g: CanvasRenderingContext2D, r: number) {
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2
    const d = i % 2 === 0 ? r : r * 0.45
    g.lineTo(Math.cos(a) * d, Math.sin(a) * d)
  }
  g.closePath()
  g.fill()
}

/**
 * Confetti exploding out of points on the screen, one burst after the other (`at`, in seconds, and
 * where, in page coordinates), then falling off. Drawn on a canvas over everything; nothing with
 * reduced motion.
 */
export function Burst({ bursts, colors }: { bursts: { at: number; x: number; y: number; count?: number }[]; colors: string[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const g = el?.getContext('2d')
    if (!el || !g || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const dpr = window.devicePixelRatio || 1
    const resize = () => {
      el.width = innerWidth * dpr
      el.height = innerHeight * dpr
    }
    resize()
    const pieces: Piece[] = []
    const fired = new Set<number>()
    const start = performance.now()
    let last = start
    let frame = 0
    const tick = (now: number) => {
      const t = (now - start) / 1000
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      bursts.forEach((b, i) => {
        if (fired.has(i) || t < b.at) return
        fired.add(i)
        for (let n = 0; n < (b.count ?? 70); n++) {
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6
          const speed = 280 + Math.random() * 520
          const kind: Kind = n % 9 === 0 ? 'plate' : n % 4 === 0 ? 'star' : 'paper'
          pieces.push({
            x: b.x,
            y: b.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 14,
            size: kind === 'plate' ? 9 : kind === 'star' ? 7 + Math.random() * 4 : 5 + Math.random() * 5,
            color: kind === 'plate' ? '#3a3d45' : colors[n % colors.length],
            kind,
          })
        }
      })
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, innerWidth, innerHeight)
      for (const p of pieces) {
        p.vx *= DRAG
        p.vy = p.vy * DRAG + GRAVITY * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.angle += p.spin * dt
        g.save()
        g.translate(p.x, p.y)
        g.rotate(p.angle)
        g.globalAlpha = Math.max(0, 1 - Math.max(0, t - LIFE + 0.8) / 0.8)
        g.fillStyle = p.color
        if (p.kind === 'star') star(g, p.size)
        else if (p.kind === 'plate') {
          g.beginPath()
          g.roundRect(-p.size * 0.3, -p.size, p.size * 0.6, p.size * 2, 2)
          g.fill()
        } else g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        g.restore()
      }
      const lastBurst = Math.max(...bursts.map((b) => b.at))
      if (t < lastBurst + LIFE) frame = requestAnimationFrame(tick)
      else g.clearRect(0, 0, innerWidth, innerHeight)
    }
    frame = requestAnimationFrame(tick)
    addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('resize', resize)
    }
  }, [bursts, colors])
  // on the body, so that no transformed ancestor (a sheet sliding up) moves or clips it
  return createPortal(<canvas ref={canvas} className="burst" aria-hidden="true" />, document.body)
}
