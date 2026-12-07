import { MUSCLES, type Exercise, type HealthSession, type Muscle, type Session, type SetLog } from './types'
import { setVolume } from './performance'

/** Monday 00:00 of the week containing `d`, shifted by `offset` weeks. */
export function weekStart(d: Date, offset = 0): Date {
  const s = new Date(d)
  s.setHours(0, 0, 0, 0)
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7) + offset * 7)
  return s
}
export const addDays = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

const within = (iso: string, from: Date, to: Date) => {
  const t = new Date(iso).getTime()
  return t >= from.getTime() && t < to.getTime()
}

/** How much a set counts towards "sets per muscle": a Tabata round is half a set; secondary muscles get half. */
export const setWeight = (s: Pick<SetLog, 'method'>) => (s.method === 'TABATA' ? 0.5 : 1)

export interface WeekStats {
  from: Date
  to: Date
  sessions: number
  minutes: number
  sets: number
  volume: number
  perMuscle: Record<Muscle, number>
  /** Volume per day, Monday first. */
  byDay: { day: string; date: Date; volume: number; sets: number }[]
  sauna: { count: number; minutes: number }
  cold: { count: number; minutes: number }
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function weeklyStats(from: Date, data: { sessions: Session[]; sets: SetLog[]; exercises: Map<string, Exercise>; health: HealthSession[] }): WeekStats {
  const to = addDays(from, 7)
  const sessions = data.sessions.filter((s) => !s.deleted && within(s.started_at, from, to))
  const sets = data.sets.filter((s) => !s.deleted && within(s.date, from, to) && (s.weight_kg !== null || s.actual_reps !== null))
  const perMuscle = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>
  let volume = 0
  const byDay = DAYS.map((day, i) => ({ day, date: addDays(from, i), volume: 0, sets: 0 }))
  for (const s of sets) {
    const ex = data.exercises.get(s.exercise_id)
    const v = setVolume(s, ex?.implements ?? 1)
    volume += v
    const sd = new Date(s.date).toDateString() // calendar day, safe across clock changes
    const di = byDay.findIndex((d) => d.date.toDateString() === sd)
    if (byDay[di]) {
      byDay[di].volume += v
      byDay[di].sets += 1
    }
    if (!ex) continue
    const w = setWeight(s)
    for (const m of ex.primary_muscles) perMuscle[m] += w
    for (const m of ex.secondary_muscles) if (!ex.primary_muscles.includes(m)) perMuscle[m] += w / 2
  }
  const minutes = sessions.reduce((n, s) => n + (s.ended_at ? Math.max(0, (new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()) / 60000) : 0), 0)
  const health = data.health.filter((h) => !h.deleted && within(h.started_at, from, to))
  const h = (t: HealthSession['type']) => {
    const xs = health.filter((x) => x.type === t)
    return { count: xs.length, minutes: Math.round(xs.reduce((n, x) => n + x.duration_s, 0) / 60) }
  }
  return { from, to, sessions: sessions.length, minutes: Math.round(minutes), sets: sets.length, volume: Math.round(volume), perMuscle, byDay, sauna: h('SAUNA'), cold: h('COLD_PLUNGE') }
}

/** Volume and session count for the `weeks` weeks ending with the week of `now` (oldest first). */
export function weeklyTrend(now: Date, weeks: number, data: Parameters<typeof weeklyStats>[1]) {
  return Array.from({ length: weeks }, (_, i) => {
    const from = weekStart(now, i - weeks + 1)
    const w = weeklyStats(from, data)
    return { from, volume: w.volume, sessions: w.sessions }
  })
}

/** Heatmap bands for sets per muscle per week (one hue, light to dark). */
export const HEAT = [
  { min: 0, max: 0, color: '#E7E5E4', label: '0' },
  { min: 0.01, max: 3.99, color: '#FDD3C6', label: '1–3' },
  { min: 4, max: 6.99, color: '#FB9A7E', label: '4–6' },
  { min: 7, max: 9.99, color: '#F0603A', label: '7–9' },
  { min: 10, max: Infinity, color: '#B83216', label: '10+' },
]
export const heatColor = (n: number) => (HEAT.find((b) => n >= b.min && n <= b.max) ?? HEAT[0]).color
