import type { Phase } from './timeline'

/**
 * Timer engine. Everything is derived from wall-clock timestamps (Date.now), never from counting
 * ticks, so it cannot drift and it catches up correctly after the app was in the background.
 * All functions are pure: they take a state and a time and return a new state plus what happened.
 */
export interface EngineState {
  index: number
  /** When the current phase started (ms). Shifted forward on resume so paused time doesn't count. */
  phaseStart: number
  pausedAt: number | null
  /** Extra time added to the current phase (+10s), ms. */
  extraMs: number
  finished: boolean
  startedAt: number
}

export interface PhaseEnd {
  index: number
  endedAt: number
  /** How long the phase actually ran (ms), excluding pauses. */
  elapsedMs: number
  endedBy: 'time' | 'done' | 'skip'
}

export const startEngine = (now: number): EngineState => ({ index: 0, phaseStart: now, pausedAt: null, extraMs: 0, finished: false, startedAt: now })

export const elapsedMs = (st: EngineState, now: number) => Math.max(0, (st.pausedAt ?? now) - st.phaseStart)

/** Remaining ms of the current phase, or null when it is open-ended. */
export function remainingMs(phases: Phase[], st: EngineState, now: number): number | null {
  const p = phases[st.index]
  if (!p || p.durationS === null) return null
  return p.durationS * 1000 + st.extraMs - elapsedMs(st, now)
}

/** Seconds shown on screen: rounded up, so 0.2s left still shows "1". */
export function displaySeconds(phases: Phase[], st: EngineState, now: number): number | null {
  const r = remainingMs(phases, st, now)
  return r === null ? null : Math.max(0, Math.ceil(r / 1000))
}

function next(phases: Phase[], st: EngineState, at: number): EngineState {
  const index = st.index + 1
  return { ...st, index, phaseStart: at, extraMs: 0, finished: index >= phases.length, pausedAt: st.pausedAt === null ? null : at }
}

/**
 * Moves through every phase whose time is up. After the app returns from the background this can
 * cross several phases at once; each next phase starts exactly when the previous one should have
 * ended, so the schedule stays where it would have been.
 */
export function advance(phases: Phase[], st: EngineState, now: number): { state: EngineState; ended: PhaseEnd[] } {
  const ended: PhaseEnd[] = []
  let s = st
  while (!s.finished && s.pausedAt === null) {
    const p = phases[s.index]
    if (p.durationS === null) break
    const total = p.durationS * 1000 + s.extraMs
    const endAt = s.phaseStart + total
    if (endAt > now) break
    ended.push({ index: s.index, endedAt: endAt, elapsedMs: total, endedBy: 'time' })
    s = next(phases, s, endAt)
  }
  return { state: s, ended }
}

function endNow(phases: Phase[], st: EngineState, now: number, endedBy: PhaseEnd['endedBy']) {
  if (st.finished) return { state: st, ended: [] as PhaseEnd[] }
  const at = st.pausedAt ?? now
  const end: PhaseEnd = { index: st.index, endedAt: at, elapsedMs: elapsedMs(st, now), endedBy }
  return { state: next(phases, st, at), ended: [end] }
}

/** DONE: ends open-ended or rep-target work early. Ignored for fixed-time phases. */
export function done(phases: Phase[], st: EngineState, now: number) {
  const p = phases[st.index]
  if (!p || !(p.durationS === null || p.canFinishEarly)) return { state: st, ended: [] as PhaseEnd[] }
  return endNow(phases, st, now, 'done')
}

export const skip = (phases: Phase[], st: EngineState, now: number) => endNow(phases, st, now, 'skip')

export const pause = (st: EngineState, now: number): EngineState => (st.pausedAt !== null || st.finished ? st : { ...st, pausedAt: now })

export const resume = (st: EngineState, now: number): EngineState =>
  st.pausedAt === null ? st : { ...st, phaseStart: st.phaseStart + (now - st.pausedAt), pausedAt: null }

export const addSeconds = (st: EngineState, seconds: number): EngineState => ({ ...st, extraMs: st.extraMs + seconds * 1000 })
