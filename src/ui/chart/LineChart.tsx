import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { DUMBBELL } from '../dumbbell'
import { nearestIndex, niceScale, placeEndLabel, timeTicks } from './scale'

export interface ChartPoint {
  x: number // epoch ms
  y: number
  /** Shown under the value in the tooltip (e.g. the set behind it). */
  note?: string
  /** Shown in place of the value (formatY), at the line's end and in the tooltip. */
  label?: string
}

const HEIGHT = 250
// The top band holds the tooltip and the end label, so neither ever covers the line.
const MARGIN = { top: 56, right: 20, bottom: 28 }
const MAX_MARKERS = 40

/**
 * A single-series line over time: 2px line, dumbbell markers (the Workout tab icon, ~16px), hairline grid,
 * the latest value labelled at the line end, and a crosshair + tooltip that follows a finger
 * or the mouse (and the arrow keys when focused). One series, so no legend: the title says
 * what is plotted. Every value is also in the sessions table under the chart.
 */
export function LineChart({
  points,
  ariaLabel,
  formatY,
  formatAxisY,
  formatAxisX,
  formatDate,
}: {
  points: readonly ChartPoint[]
  ariaLabel: string
  formatY(y: number): string
  formatAxisY(y: number): string
  formatAxisX(x: number, spanMs: number): string
  formatDate(x: number): string
}) {
  const wrapper = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = wrapper.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    setWidth(el.getBoundingClientRect().width)
    return () => observer.disconnect()
  }, [])

  const activeIndex = active !== null && active < points.length ? active : null

  if (points.length === 0) return <div ref={wrapper} className="chart" style={{ height: HEIGHT }} />

  const ys = points.map((p) => p.y)
  const scale = niceScale(Math.min(...ys), Math.max(...ys), 4)
  const left = Math.max(...scale.ticks.map((t) => formatAxisY(t).length)) * 7.5 + 10
  const plotW = Math.max(10, width - left - MARGIN.right)
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom
  const first = points[0].x
  const last = points[points.length - 1].x
  const span = last - first

  // Points sit a little inside the grid so the end dumbbells clear the y-axis labels.
  const inset = 10
  const sx = (x: number) =>
    span === 0 ? left + plotW / 2 : left + inset + ((x - first) / span) * (plotW - 2 * inset)
  const sy = (y: number) => MARGIN.top + (1 - (y - scale.min) / (scale.max - scale.min)) * plotH
  const xs = points.map((p) => sx(p.x))

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)},${sy(p.y).toFixed(1)}`).join('')
  // about 100px per date label ("28 de out." is ~75px wide), so neighbours never touch
  const xTicks = timeTicks(first, last, Math.min(4, Math.floor(plotW / 100) + 1))

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setActive(nearestIndex(xs, e.clientX - rect.left))
  }
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const current = activeIndex ?? points.length - 1
    // step a day at a time: points sharing a day share an x
    const x = points[current].x
    const prev = points.findIndex((p) => p.x === points.findLast((q) => q.x < x)?.x)
    const next = points.findIndex((p) => p.x > x)
    if (e.key === 'ArrowLeft') setActive(prev >= 0 ? prev : current)
    else if (e.key === 'ArrowRight') setActive(next >= 0 ? next : current)
    else if (e.key === 'Home') setActive(0)
    else if (e.key === 'End') setActive(points.length - 1)
    else return
    e.preventDefault()
  }

  const lastIndex = points.length - 1
  // The latest value, printed next to the last point wherever it does not cover the line.
  const endText = points[lastIndex].label ?? formatY(points[lastIndex].y)
  const endLabel = placeEndLabel(
    points.map((p, i) => ({ x: xs[i], y: sy(p.y) })),
    endText.length * 7.5,
    { left, right: left + plotW, top: MARGIN.top, bottom: MARGIN.top + plotH },
  )
  const showMarkers = points.length <= MAX_MARKERS
  const activePoint = activeIndex !== null ? points[activeIndex] : null
  // Two workouts on one day share an x: the crosshair picks the day and shows every value on it.
  const activeDay = activePoint ? points.filter((p) => p.x === activePoint.x) : []
  const activeValues = activeDay.map((p) => p.label ?? formatY(p.y)).join(' · ')
  const activeNotes = activeDay.map((p) => p.note).filter(Boolean).join(' · ')

  // Tooltip box: centred on the crosshair, kept inside the chart.
  const TIP_W = activeDay.length > 1 ? 210 : 150
  const tipLeft =
    activeIndex !== null ? Math.min(Math.max(xs[activeIndex] - TIP_W / 2, 0), Math.max(0, width - TIP_W)) : 0

  return (
    <div ref={wrapper} className="chart" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={ariaLabel}
          tabIndex={0}
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
          onFocus={() => setActive((a) => a ?? lastIndex)}
          onBlur={() => setActive(null)}
          onKeyDown={onKey}
        >
          {/* grid + y axis labels */}
          {scale.ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={left} x2={left + plotW} y1={sy(t)} y2={sy(t)} />
              <text className="chart-axis" x={left - 8} y={sy(t)} dy="0.32em" textAnchor="end">
                {formatAxisY(t)}
              </text>
            </g>
          ))}
          {/* x axis labels */}
          {xTicks.map((t, i) => (
            <text
              key={t}
              className="chart-axis"
              x={sx(t)}
              y={HEIGHT - 8}
              textAnchor={xTicks.length === 1 ? 'middle' : i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
            >
              {formatAxisX(t, span)}
            </text>
          ))}

          {/* crosshair */}
          {activeIndex !== null && (
            <line className="chart-crosshair" x1={xs[activeIndex]} x2={xs[activeIndex]} y1={MARGIN.top - 8} y2={MARGIN.top + plotH} />
          )}

          <path className="chart-line" d={path} />

          {points.map((p, i) =>
            showMarkers || i === lastIndex || p.x === activePoint?.x ? (
              // the Workout tab's dumbbell, centred on the point; bigger and filled when selected
              <g
                key={i}
                className={p.x === activePoint?.x ? 'chart-marker active' : 'chart-marker'}
                transform={`translate(${xs[i]} ${sy(p.y)}) scale(${p.x === activePoint?.x ? 1.05 : 0.85}) translate(-12 -12)`}
              >
                {/* a patch of card colour, so the line stops at the dumbbell */}
                <rect className="chart-marker-bg" x="1" y="4.5" width="22" height="15" rx="4" />
                {DUMBBELL}
              </g>
            ) : null,
          )}

          {/* direct label: the latest value, at the line end */}
          {activeIndex === null && (
            <text className="chart-end-label" x={endLabel.x} y={endLabel.y} textAnchor={endLabel.anchor}>
              {endText}
            </text>
          )}
        </svg>
      )}

      {activePoint && (
        <div className="chart-tooltip" style={{ left: tipLeft, width: TIP_W }} aria-hidden="true">
          <strong>{activeValues}</strong>
          {activeNotes && <span>{activeNotes}</span>}
          <span>{formatDate(activePoint.x)}</span>
        </div>
      )}
      <div className="visually-hidden" aria-live="polite">
        {activePoint ? `${formatDate(activePoint.x)}: ${activeValues}${activeNotes ? ` (${activeNotes})` : ''}` : ''}
      </div>
    </div>
  )
}
