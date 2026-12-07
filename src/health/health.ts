import type { HealthType } from '../domain/types'

// ---------- Guided breathing ----------
export type BreathKind = 'in' | 'top' | 'hold' | 'out'
export interface BreathStep {
  kind: BreathKind
  label: string
  s: number
}
export interface BreathPattern {
  id: string
  name: string
  hint: string
  steps: BreathStep[]
}

const IN = (s: number): BreathStep => ({ kind: 'in', label: 'Breathe in', s })
const OUT = (s: number): BreathStep => ({ kind: 'out', label: 'Breathe out', s })
const HOLD = (s: number): BreathStep => ({ kind: 'hold', label: 'Hold', s })

export const PATTERNS: BreathPattern[] = [
  { id: 'box', name: 'Box 4-4-4-4', hint: 'Steady and calm. Good for settling into the heat.', steps: [IN(4), HOLD(4), OUT(4), HOLD(4)] },
  { id: 'long-exhale', name: 'Long exhale 4-8', hint: 'Slow, long breaths out. Helps you ride out the cold-shock gasp.', steps: [IN(4), OUT(8)] },
  { id: 'sigh', name: 'Physiological sigh', hint: 'Two breaths in through the nose, one long breath out. Quick reset.', steps: [IN(2), { kind: 'top', label: 'Top up', s: 1 }, OUT(6)] },
  { id: 'resonant', name: 'Coherent 5.5-5.5', hint: 'Even in and out, about 5.5 breaths a minute.', steps: [IN(5.5), OUT(5.5)] },
  { id: '478', name: '4-7-8', hint: 'In for 4, hold for 7, out for 8. Deep relaxation.', steps: [IN(4), HOLD(7), OUT(8)] },
]

export const DEFAULT_PATTERN: Record<HealthType, string> = { SAUNA: 'box', COLD_PLUNGE: 'long-exhale' }
export const patternById = (id: string) => PATTERNS.find((p) => p.id === id) ?? PATTERNS[0]

export const cycleSeconds = (p: BreathPattern) => p.steps.reduce((n, s) => n + s.s, 0)

/** Circle size for each step's end: full on the in-breath, small on the out-breath, unchanged on holds. */
const SMALL = 0.55
const FULL = 1
const TOP = 1.08

export interface BreathState {
  step: BreathStep
  stepIndex: number
  cycle: number // 1-based
  stepElapsed: number // seconds
  stepRemaining: number // whole seconds shown, rounded up
  scale: number // circle scale, 0.55 … 1.08
}

/** Where in the pattern we are, from elapsed time only (no ticking state, so it can't drift). */
export function breathAt(p: BreathPattern, elapsedMs: number): BreathState {
  const total = cycleSeconds(p)
  const t = Math.max(0, elapsedMs / 1000)
  const cycle = Math.floor(t / total) + 1
  let into = t - (cycle - 1) * total
  let scaleBefore = SMALL
  for (let i = 0; i < p.steps.length; i++) {
    const step = p.steps[i]
    const target = step.kind === 'in' ? FULL : step.kind === 'top' ? TOP : step.kind === 'out' ? SMALL : scaleBefore
    if (into < step.s || i === p.steps.length - 1) {
      const f = Math.min(1, into / step.s)
      const eased = 0.5 - Math.cos(Math.PI * f) / 2
      return { step, stepIndex: i, cycle, stepElapsed: into, stepRemaining: Math.max(1, Math.ceil(step.s - into)), scale: scaleBefore + (target - scaleBefore) * eased }
    }
    into -= step.s
    scaleBefore = target
  }
  throw new Error('unreachable')
}

// ---------- Session clock (sauna / cold plunge) ----------
export interface HealthClock {
  startedAt: number
  pausedAt: number | null
  pausedMs: number
}
export const startClock = (now: number): HealthClock => ({ startedAt: now, pausedAt: null, pausedMs: 0 })
export const clockElapsedMs = (c: HealthClock, now: number) => Math.max(0, (c.pausedAt ?? now) - c.startedAt - c.pausedMs)
export const pauseClock = (c: HealthClock, now: number): HealthClock => (c.pausedAt === null ? { ...c, pausedAt: now } : c)
export const resumeClock = (c: HealthClock, now: number): HealthClock => (c.pausedAt === null ? c : { ...c, pausedMs: c.pausedMs + (now - c.pausedAt), pausedAt: null })

export const DEFAULT_TARGET_S: Record<HealthType, number> = { SAUNA: 15 * 60, COLD_PLUNGE: 3 * 60 }
export const HEALTH_LABEL: Record<HealthType, string> = { SAUNA: 'Sauna', COLD_PLUNGE: 'Cold plunge' }

export interface TimeCue {
  id: string
  /** Elapsed seconds at which it fires. */
  at: number
  say: string
  beep?: 'tick' | 'go' | 'rest' | 'finish'
}

export function spokenDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  const mins = m ? `${m} minute${m === 1 ? '' : 's'}` : ''
  const secs = s ? `${s} seconds` : ''
  return [mins, secs].filter(Boolean).join(' ')
}

/**
 * Time announcements while counting up: every 5 minutes in the sauna, every 30 seconds in the cold,
 * a heads-up 1 minute (sauna) / 15 seconds (cold) before the target, and the target itself.
 */
export function timeCues(type: HealthType, targetS: number | null, upToS = 60 * 60): TimeCue[] {
  const every = type === 'SAUNA' ? 300 : 30
  const out: TimeCue[] = []
  for (let t = every; t <= upToS; t += every) if (t !== targetS) out.push({ id: `e${t}`, at: t, say: spokenDuration(t) })
  if (targetS) {
    const warn = type === 'SAUNA' ? 60 : 15
    if (targetS > warn * 2) out.push({ id: 'warn', at: targetS - warn, say: `${spokenDuration(warn)} to go` })
    out.push({ id: 'target', at: targetS, say: `Target reached. ${spokenDuration(targetS)}`, beep: 'finish' })
  }
  return out.sort((a, b) => a.at - b.at)
}

/** Cues due now; anything more than 1.5 s late (app was in the background) is dropped silently. */
export function dueTimeCues(cues: TimeCue[], elapsedS: number, fired: Set<string>): { play: TimeCue[]; drop: TimeCue[] } {
  const play: TimeCue[] = []
  const drop: TimeCue[] = []
  for (const c of cues) {
    if (fired.has(c.id) || elapsedS < c.at) continue
    ;(elapsedS - c.at > 1.5 ? drop : play).push(c)
  }
  if (play.length > 1) drop.push(...play.splice(0, play.length - 1))
  return { play, drop }
}

/** Weekly totals for the Health screen. Week starts on Monday. */
export function weekTotals(sessions: { type: HealthType; started_at: string; duration_s: number; deleted: boolean }[], now: Date) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  const inWeek = sessions.filter((s) => !s.deleted && new Date(s.started_at) >= start)
  const sum = (t: HealthType) => inWeek.filter((s) => s.type === t).reduce((n, s) => n + s.duration_s, 0)
  return { weekStart: start, sauna: { count: inWeek.filter((s) => s.type === 'SAUNA').length, seconds: sum('SAUNA') }, cold: { count: inWeek.filter((s) => s.type === 'COLD_PLUNGE').length, seconds: sum('COLD_PLUNGE') } }
}
