import type { Beep, Cue } from './cues'

// Sound, voice, vibration and screen wake lock. Everything here is best-effort: a missing API
// (or a browser that refuses) must never break the timer.

let ctx: AudioContext | null = null

/** Must run inside a tap: browsers only allow audio that a user gesture started. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext({ latencyHint: 'interactive' })
    if (ctx.state === 'suspended') void ctx.resume()
    // A silent utterance unlocks speech on browsers that need a gesture for it too.
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ')
      u.volume = 0
      window.speechSynthesis.speak(u)
    }
  } catch {
    /* no audio available */
  }
}

const TONES: Record<Beep, { f: number; ms: number; n?: number }> = {
  tick: { f: 880, ms: 90 },
  go: { f: 1320, ms: 380 },
  rest: { f: 660, ms: 250, n: 2 },
  finish: { f: 990, ms: 220, n: 3 },
}

export function beep(kind: Beep, volume = 0.35) {
  if (!ctx) return
  if (ctx.state === 'suspended') void ctx.resume()
  const t = TONES[kind]
  const start = ctx.currentTime + 0.01
  for (let i = 0; i < (t.n ?? 1); i++) {
    const at = start + i * ((t.ms + 90) / 1000)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = t.f
    // Short attack/release so beeps click-free and brief (they sit on top of music).
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume, at + 0.01)
    gain.gain.setValueAtTime(volume, at + t.ms / 1000 - 0.03)
    gain.gain.linearRampToValueAtTime(0, at + t.ms / 1000)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + t.ms / 1000 + 0.02)
  }
}

let voice: SpeechSynthesisVoice | null | undefined
function pickVoice() {
  if (voice !== undefined || !('speechSynthesis' in window)) return voice
  const vs = window.speechSynthesis.getVoices()
  if (!vs.length) return null
  voice = vs.find((v) => v.lang === 'en-GB') ?? vs.find((v) => v.lang.startsWith('en')) ?? null
  return voice
}

export function say(text: string) {
  if (!('speechSynthesis' in window)) return
  const synth = window.speechSynthesis
  // Numbers replace whatever is still queued so the count never lags behind the clock.
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.rate = 1.15
  u.lang = 'en-GB'
  const v = pickVoice()
  if (v) u.voice = v
  synth.speak(u)
}

export function vibrate(ms: number) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* unsupported */
  }
}

export function play(c: Cue) {
  if (c.beep) beep(c.beep)
  if (c.say) say(c.say)
  if (c.vibrate) vibrate(c.vibrate)
}

// ---------- Screen wake lock ----------
let lock: WakeLockSentinel | null = null
// Two independent reasons to keep the screen on: a running session, and the "whenever the app is open" setting.
const reasons = { session: false, app: false }
const wantedNow = () => reasons.session || reasons.app

async function acquire() {
  if (!wantedNow() || lock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return
  try {
    lock = await navigator.wakeLock.request('screen')
    lock.addEventListener('release', () => (lock = null))
  } catch {
    lock = null // e.g. battery saver; the timer still works, the screen may just dim
  }
}

const onVisible = () => void acquire()

/** Keep the screen on while a session runs (or always, if the setting is on); re-acquired when the app comes back to the front. */
export function keepAwake(on: boolean, reason: keyof typeof reasons = 'session') {
  reasons[reason] = on
  if (wantedNow()) {
    void acquire()
    document.addEventListener('visibilitychange', onVisible)
  } else {
    document.removeEventListener('visibilitychange', onVisible)
    void lock?.release()
    lock = null
  }
}

export const wakeLockSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator
