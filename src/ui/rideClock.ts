/** A ride's time: 38:20, or 1:02:03 from an hour on. */
export function rideClock(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  const two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

/** Minutes a kilometre takes: 5:30; a dash when hardly moving. */
export function ridePace(kmh: number | undefined): string {
  return kmh === undefined || kmh < 1 ? '–' : rideClock(Math.round(3600 / kmh) * 1000)
}
