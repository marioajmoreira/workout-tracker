import type { Phase } from './timeline'

export interface CueSettings {
  voice: boolean
  beeps: boolean
  haptics: boolean
  /** Voice every 5 seconds from this many seconds remaining (default 30: 30, 25, 20, 15, 10). */
  fiveSecondFrom: number
  /** Voice every second below this many seconds remaining (default 10: 9, 8 … 1). */
  perSecondBelow: number
  /** "Halfway" on phases longer than 45 seconds. */
  halfway: boolean
}

export const DEFAULT_CUES: CueSettings = { voice: true, beeps: true, haptics: true, fiveSecondFrom: 30, perSecondBelow: 10, halfway: true }

export type Beep = 'tick' | 'go' | 'rest' | 'finish'

export interface Cue {
  id: string
  /** Fires when the remaining seconds drop to this value (start cues use the full duration). */
  at: number
  say?: string
  beep?: Beep
  vibrate?: number
}

export interface CueContext {
  name: (exerciseId: string) => string
  /** Weight to announce for the next exercise (target, else last time), or null. */
  weight: (exerciseId: string) => number | null
}

const kilos = (w: number | null) => (w ? `, ${String(w).replace('.', ' point ')} kilos` : '')

/** What to say and play the moment a phase starts. */
export function startCue(p: Phase, prev: Phase | undefined, ctx: CueContext): Cue {
  const name = ctx.name(p.exerciseId)
  if (p.kind === 'PREP') return { id: 'start', at: p.durationS ?? 0, say: `Get ready. First, ${name}${kilos(ctx.weight(p.exerciseId))}`, vibrate: 100 }
  if (p.kind === 'REST') {
    const what = p.restReason === 'block' ? `Next block, ${p.blockName}. First, ${name}` : p.restReason === 'tabata' ? `Rest. Tabata ${p.tabata} next, starting with ${name}` : `Rest. Next, ${name}`
    return { id: 'start', at: p.durationS ?? 0, say: `${what}${kilos(ctx.weight(p.exerciseId))}`, beep: 'rest', vibrate: 200 }
  }
  // WORK
  const rotating = p.method === 'TABATA' && prev?.kind !== 'PREP'
  let say = prev?.kind === 'PREP' || !prev ? 'Go' : 'Work'
  if (p.durationS === null) say = `Go. ${name}${p.repMin && p.repMax ? `, ${p.repMin} to ${p.repMax} reps` : ''}`
  else if (rotating) say = `Work. ${name}`
  else if (p.mode === 'REPS_IN_TIME' && p.repMax) say = `Go. ${p.repMax} reps`
  return { id: 'start', at: p.durationS ?? 0, say, beep: 'go', vibrate: 300 }
}

/** Countdown cues for a timed phase, keyed by seconds remaining. Open-ended work has none. */
export function countdownCues(p: Phase, s: CueSettings, startHasSpeech = true): Cue[] {
  const D = p.durationS
  if (D === null) return []
  const out: Cue[] = []
  const half = s.halfway && D > 45 ? Math.floor(D / 2) : -1
  for (let sec = D - 1; sec >= 1; sec--) {
    // Keep the first seconds clear so the start announcement isn't talked over (short Tabata rests).
    const quiet = startHasSpeech && sec > D - 3
    const tick = sec <= 3
    let say: string | undefined
    if (sec === half) say = 'Halfway'
    else if (sec < s.perSecondBelow) say = String(sec)
    else if (sec <= s.fiveSecondFrom && sec % 5 === 0) say = String(sec)
    if (quiet && !tick) say = undefined
    if (say || tick) out.push({ id: `t${sec}`, at: sec, say, beep: tick ? 'tick' : undefined, vibrate: tick ? 40 : undefined })
  }
  return out
}

/**
 * Picks the cues to play now. A cue is due once the remaining time reaches it; cues more than
 * `staleAfter` seconds overdue (e.g. after the app was in the background) are dropped silently
 * instead of being played as a burst.
 */
export function dueCues(cues: Cue[], remainingSec: number, fired: Set<string>, staleAfter = 1.2): { play: Cue[]; drop: Cue[] } {
  const play: Cue[] = []
  const drop: Cue[] = []
  for (const c of cues) {
    if (fired.has(c.id) || remainingSec > c.at) continue
    if (c.at - remainingSec > staleAfter) drop.push(c)
    else play.push(c)
  }
  // Only the latest of several due cues is worth saying.
  if (play.length > 1) {
    play.sort((a, b) => a.at - b.at)
    drop.push(...play.splice(1))
  }
  return { play, drop }
}

/** Applies settings: strips voice/beep/vibration that are switched off. */
export function applySettings(c: Cue, s: CueSettings): Cue {
  return { ...c, say: s.voice ? c.say : undefined, beep: s.beeps ? c.beep : undefined, vibrate: s.haptics ? c.vibrate : undefined }
}
