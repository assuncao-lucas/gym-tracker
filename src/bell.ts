/**
 * The rest bell, played with Web Audio.
 *
 * iPhone rules this works around:
 * - Sound is allowed only on an audio context first started by a tap, so `unlockAudio()` must be
 *   called from a tap handler (starting the rest, or "Test the bell"). Once started that way, the
 *   context may be suspended and resumed later without a tap.
 * - Other apps' music must keep playing: the bell sounds over it. The page's audio session is set
 *   to "ambient" (iOS 17+; mixes with other audio) rather than left on "auto", where starting
 *   audio stopped Spotify. "playback" would ring through the silent switch, but it stops the music
 *   and Spotify does not resume it, so in silent mode the bell stays mute.
 * - The context is suspended between bells, so the app holds no audio while idle.
 * - When another app takes the audio (a WhatsApp voice message, a call), the context is left
 *   "interrupted", or even claims to be fine while staying mute, and only a tap may start sound
 *   again. So leaving the app marks the context stale, and the first tap after coming back
 *   replaces it with a fresh one (`watchAudio()`).
 */

interface AudioSessionLike {
  type: string
}

/** How long the bell needs, in ms, before the audio is released again. */
const RING_MS = 2700

let ctx: AudioContext | null = null
/** Set when the context can no longer be trusted to make sound. */
let stale = false
let ringing = false
let releaseTimer: ReturnType<typeof setTimeout> | undefined

function setSessionType(type: 'ambient'): void {
  const session = (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession
  try {
    if (session && session.type !== type) session.type = type
  } catch {
    // older Safari: no audio session API (the silent switch then mutes the bell)
  }
}

/** Holds no audio between bells. */
function release(): void {
  if (ringing) return
  void ctx?.suspend().catch(() => {})
}

/**
 * Creates (or, if stale, replaces) the audio context and starts it, as iOS requires, inside the
 * tap that calls this; then suspends it again right away. Call it inside a tap handler.
 */
export function unlockAudio(): void {
  try {
    setSessionType('ambient')
    if (ctx && (stale || ctx.state === 'closed' || (ctx.state as string) === 'interrupted')) {
      void ctx.close().catch(() => {})
      ctx = null
    }
    stale = false
    if (!ctx) {
      const fresh = new AudioContext()
      fresh.onstatechange = () => {
        if ((fresh.state as string) === 'interrupted') stale = true
      }
      ctx = fresh
    }
    void ctx.resume()
    // A silent blip started inside the tap: older iOS only unlocks a context that has played.
    const src = ctx.createBufferSource()
    src.buffer = ctx.createBuffer(1, 1, 22050)
    src.connect(ctx.destination)
    src.start()
    clearTimeout(releaseTimer)
    releaseTimer = setTimeout(release, 300)
  } catch {
    // no sound available: the countdown still works
  }
}

/**
 * Keeps the bell working after other apps used the audio, and keeps the app from holding the
 * audio: marks the context stale when the app is hidden and renews it on the next tap; on coming
 * back, makes sure nothing is left holding the audio. Call once at startup; returns a cleanup.
 */
export function watchAudio(): () => void {
  setSessionType('ambient')
  release()
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      stale = true
      ringing = false
    }
    release()
  }
  // iOS unlocks audio on touchend and click (not on touchstart or pointerdown).
  const onTap = () => {
    if (ctx && stale) unlockAudio()
  }
  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('touchend', onTap, true)
  document.addEventListener('click', onTap, true)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    document.removeEventListener('touchend', onTap, true)
    document.removeEventListener('click', onTap, true)
  }
}

/** Rings the bell now, over any music: three strikes of a small bell. */
export function ringBell(): void {
  if (!ctx) return
  ringing = true
  setSessionType('ambient')
  void ctx
    .resume()
    .then(() => {
      if (!ctx) return
      const now = ctx.currentTime + 0.05
      // A few inharmonic partials, each fading out on its own.
      const partials = [
        { ratio: 1, gain: 0.55, decay: 1.6 },
        { ratio: 2.32, gain: 0.25, decay: 0.9 },
        { ratio: 4.25, gain: 0.12, decay: 0.45 },
      ]
      for (const strike of [0, 0.45, 0.9]) {
        for (const p of partials) {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          const t0 = now + strike
          osc.frequency.value = 1046.5 * p.ratio
          gain.gain.setValueAtTime(0.0001, t0)
          gain.gain.exponentialRampToValueAtTime(p.gain, t0 + 0.005)
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + p.decay)
          osc.connect(gain).connect(ctx.destination)
          osc.start(t0)
          osc.stop(t0 + p.decay + 0.05)
        }
      }
    })
    .catch(() => {})
  clearTimeout(releaseTimer)
  releaseTimer = setTimeout(() => {
    ringing = false
    release()
  }, RING_MS)
}

/**
 * A record's celebration, over any music: a firework's boom with crackles, then a short fanfare
 * (C–E–G–C). Needs the context unlocked by the tap that finished the workout.
 */
export function playCelebration(): void {
  if (!ctx) return
  ringing = true
  setSessionType('ambient')
  void ctx
    .resume()
    .then(() => {
      if (!ctx) return
      const c = ctx
      const now = c.currentTime + 0.05
      const noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      // the boom: a falling low thump under a burst of filtered noise
      const thump = c.createOscillator()
      const thumpGain = c.createGain()
      thump.frequency.setValueAtTime(140, now)
      thump.frequency.exponentialRampToValueAtTime(40, now + 0.35)
      thumpGain.gain.setValueAtTime(0.0001, now)
      thumpGain.gain.exponentialRampToValueAtTime(0.7, now + 0.01)
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45)
      thump.connect(thumpGain).connect(c.destination)
      thump.start(now)
      thump.stop(now + 0.5)
      const blast = (t0: number, gain: number, cutoff: number, decay: number) => {
        const src = c.createBufferSource()
        const filter = c.createBiquadFilter()
        const g = c.createGain()
        src.buffer = noise
        filter.type = 'lowpass'
        filter.frequency.value = cutoff
        g.gain.setValueAtTime(0.0001, t0)
        g.gain.exponentialRampToValueAtTime(gain, t0 + 0.005)
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay)
        src.connect(filter).connect(g).connect(c.destination)
        src.start(t0, Math.random() * 0.5)
        src.stop(t0 + decay + 0.02)
      }
      blast(now, 0.5, 1800, 0.5)
      // crackles as the sparks spread
      for (let i = 0; i < 12; i++) blast(now + 0.15 + Math.random() * 0.6, 0.12 + Math.random() * 0.1, 6000, 0.05)
      // the fanfare, bright and short, ending on a held chord
      const notes = [523.25, 659.25, 783.99, 1046.5]
      notes.forEach((freq, i) => {
        const t0 = now + 0.35 + i * 0.11
        const last = i === notes.length - 1
        for (const f of last ? [freq, 659.25, 783.99] : [freq]) {
          const osc = c.createOscillator()
          const g = c.createGain()
          osc.type = 'triangle'
          osc.frequency.value = f
          const length = last ? 0.9 : 0.16
          g.gain.setValueAtTime(0.0001, t0)
          g.gain.exponentialRampToValueAtTime(last ? 0.22 : 0.3, t0 + 0.01)
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + length)
          osc.connect(g).connect(c.destination)
          osc.start(t0)
          osc.stop(t0 + length + 0.05)
        }
      })
    })
    .catch(() => {})
  clearTimeout(releaseTimer)
  releaseTimer = setTimeout(() => {
    ringing = false
    release()
  }, RING_MS)
}

/**
 * The cat eating its treat: a few crunches, then a gulp `gulpAfter` seconds later. Needs the context
 * unlocked by the tap that finished the workout.
 */
export function playSnack(gulpAfter: number): void {
  if (!ctx) return
  ringing = true
  void ctx
    .resume()
    .then(() => {
      if (!ctx) return
      const c = ctx
      const now = c.currentTime + 0.02
      const noise = c.createBuffer(1, c.sampleRate / 4, c.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      for (const t of [0, 0.32, 0.62, 0.9]) {
        const src = c.createBufferSource()
        const filter = c.createBiquadFilter()
        const g = c.createGain()
        src.buffer = noise
        filter.type = 'bandpass'
        filter.frequency.value = 2400
        g.gain.setValueAtTime(0.0001, now + t)
        g.gain.exponentialRampToValueAtTime(0.35, now + t + 0.004)
        g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.07)
        src.connect(filter).connect(g).connect(c.destination)
        src.start(now + t)
        src.stop(now + t + 0.1)
      }
      const t0 = now + gulpAfter
      const osc = c.createOscillator()
      const g = c.createGain()
      osc.frequency.setValueAtTime(420, t0)
      osc.frequency.exponentialRampToValueAtTime(110, t0 + 0.2)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.exponentialRampToValueAtTime(0.45, t0 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24)
      osc.connect(g).connect(c.destination)
      osc.start(t0)
      osc.stop(t0 + 0.3)
    })
    .catch(() => {})
  clearTimeout(releaseTimer)
  releaseTimer = setTimeout(
    () => {
      ringing = false
      release()
    },
    (gulpAfter + 1) * 1000,
  )
}
