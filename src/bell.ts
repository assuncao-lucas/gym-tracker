/**
 * The rest bell, played with Web Audio.
 *
 * iPhone rules this works around:
 * - Sound is allowed only on an audio context first started by a tap, so `unlockAudio()` must be
 *   called from a tap handler (starting the rest, or "Test alarm").
 * - Web Audio plays on the "ambient" channel, which the silent switch mutes. Setting the page's
 *   audio session to "playback" (iOS 17+) plays through it. It may pause music from other apps, so
 *   it is set only while the bell rings, and put back to "auto" afterwards so the music can resume.
 * - When another app takes the audio (a WhatsApp voice message, a call), the context is left
 *   "interrupted", or even claims to be "running" while staying mute, and only a tap may start
 *   sound again. So leaving the app marks the context stale, and the first tap after coming back
 *   replaces it with a fresh one (`watchAudio()`).
 */

interface AudioSessionLike {
  type: string
}

let ctx: AudioContext | null = null
/** Set when the context can no longer be trusted to make sound. */
let stale = false

function audioSession(): AudioSessionLike | undefined {
  return (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession
}

/** Creates (or, if stale, replaces) and resumes the audio context. Call it inside a tap handler. */
export function unlockAudio(): void {
  try {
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
    const buffer = ctx.createBuffer(1, 1, 22050)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(ctx.destination)
    src.start()
  } catch {
    // no sound available: the countdown still works
  }
}

/**
 * Keeps the bell working after other apps used the audio: marks the context stale when the app is
 * hidden, and renews it on the next tap. Call once at startup; returns a function that stops it.
 */
export function watchAudio(): () => void {
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') stale = true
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

let restoreTimer: ReturnType<typeof setTimeout> | undefined

/** Rings the bell now: three strikes of a small bell, about two seconds in all. */
export function ringBell(): void {
  if (!ctx) return
  const session = audioSession()
  try {
    if (session) session.type = 'playback'
  } catch {
    // older Safari: the silent switch still mutes the bell
  }
  void ctx.resume().then(() => {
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
  clearTimeout(restoreTimer)
  restoreTimer = setTimeout(() => {
    try {
      if (session) session.type = 'auto'
    } catch {
      // nothing to restore
    }
  }, 3000)
}
