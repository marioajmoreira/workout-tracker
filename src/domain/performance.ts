import type { Exercise, SetLog } from './types'

// Everything here is pure: sets in, numbers out. Weight is per implement (one bell / one dumbbell).

/** Epley estimated one-rep max. Only meaningful for 1–12 reps; returns null outside that. */
export function epley(weightKg: number | null, reps: number | null): number | null {
  if (!weightKg || !reps || reps < 1 || reps > 12) return null
  return reps === 1 ? weightKg : Math.round(weightKg * (1 + reps / 30) * 10) / 10
}

export const setVolume = (s: Pick<SetLog, 'weight_kg' | 'actual_reps'>, implementsCount: number) => (s.weight_kg ?? 0) * implementsCount * (s.actual_reps ?? 0)

const live = (sets: SetLog[]) => sets.filter((s) => !s.deleted && (s.weight_kg !== null || s.actual_reps !== null))

export interface PRs {
  heaviest: { weight: number; reps: number | null; date: string } | null
  /** Most reps ever done at each weight, heaviest weight first. */
  mostRepsAt: { weight: number; reps: number; date: string }[]
  best1RM: { value: number; weight: number; reps: number; date: string } | null
  bestSessionVolume: { volume: number; date: string; sessionId: string } | null
}

export function personalRecords(sets: SetLog[], ex: Pick<Exercise, 'implements' | 'track_1rm'>): PRs {
  const s = live(sets)
  let heaviest: PRs['heaviest'] = null
  let best1RM: PRs['best1RM'] = null
  const reps = new Map<number, { reps: number; date: string }>()
  const sessions = new Map<string, { volume: number; date: string }>()
  for (const x of s) {
    if (x.weight_kg && (!heaviest || x.weight_kg > heaviest.weight || (x.weight_kg === heaviest.weight && (x.actual_reps ?? 0) > (heaviest.reps ?? 0))))
      heaviest = { weight: x.weight_kg, reps: x.actual_reps, date: x.date }
    if (x.weight_kg !== null && x.actual_reps) {
      const r = reps.get(x.weight_kg)
      if (!r || x.actual_reps > r.reps) reps.set(x.weight_kg, { reps: x.actual_reps, date: x.date })
    }
    if (ex.track_1rm) {
      const e = epley(x.weight_kg, x.actual_reps)
      if (e && (!best1RM || e > best1RM.value)) best1RM = { value: e, weight: x.weight_kg!, reps: x.actual_reps!, date: x.date }
    }
    const v = sessions.get(x.session_id) ?? { volume: 0, date: x.date }
    v.volume += setVolume(x, ex.implements)
    if (x.date < v.date) v.date = x.date
    sessions.set(x.session_id, v)
  }
  let bestSessionVolume: PRs['bestSessionVolume'] = null
  for (const [sessionId, v] of sessions) if (v.volume > 0 && (!bestSessionVolume || v.volume > bestSessionVolume.volume)) bestSessionVolume = { ...v, sessionId }
  return {
    heaviest,
    mostRepsAt: [...reps.entries()].map(([weight, r]) => ({ weight, ...r })).sort((a, b) => b.weight - a.weight),
    best1RM,
    bestSessionVolume,
  }
}

export interface SessionSummary {
  sessionId: string
  date: string
  sets: SetLog[]
  topWeight: number | null
  best1RM: number | null
  volume: number
  totalReps: number
}

/** One row per session that included this exercise, newest first. */
export function exerciseHistory(sets: SetLog[], ex: Pick<Exercise, 'implements' | 'track_1rm'>): SessionSummary[] {
  const by = new Map<string, SetLog[]>()
  for (const x of live(sets)) by.set(x.session_id, [...(by.get(x.session_id) ?? []), x])
  return [...by.entries()]
    .map(([sessionId, ss]) => {
      ss.sort((a, b) => a.date.localeCompare(b.date))
      const ws = ss.map((x) => x.weight_kg ?? 0)
      const ones = ex.track_1rm ? ss.map((x) => epley(x.weight_kg, x.actual_reps) ?? 0) : []
      return {
        sessionId,
        date: ss[0].date,
        sets: ss,
        topWeight: Math.max(...ws) || null,
        best1RM: ones.length ? Math.max(...ones) || null : null,
        volume: ss.reduce((v, x) => v + setVolume(x, ex.implements), 0),
        totalReps: ss.reduce((n, x) => n + (x.actual_reps ?? 0), 0),
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date))
}

// ---------- Double progression ----------
export type HintKind = 'increase' | 'big-jump' | 'add-reps' | 'hold' | 'hold-hard' | 'decrease' | 'none'

export interface Hint {
  kind: HintKind
  /** Suggested weight for next time (per implement), if any. */
  weight: number | null
  /** Suggested rep goal per set, if any. */
  reps: number | null
  message: string
}

/** Next heavier / lighter weight you own; at the gym (no list) a 2.5 kg step. */
function neighbour(current: number, owned: number[] | null, dir: 1 | -1): number | null {
  if (!owned) return dir > 0 ? current + 2.5 : Math.max(0, current - 2.5)
  const sorted = [...owned].sort((a, b) => a - b)
  return dir > 0 ? (sorted.find((w) => w > current) ?? null) : ([...sorted].reverse().find((w) => w < current) ?? null)
}

const mode = (xs: number[]) => {
  const c = new Map<number, number>()
  xs.forEach((x) => c.set(x, (c.get(x) ?? 0) + 1))
  return [...c.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null
}

/**
 * Double progression from the most recent session: work up to the top of the rep range on every set,
 * then move to the next weight. "Hard" sets hold you back; "Easy" ones push the reps on faster.
 * A jump of more than a third AND more than 4 kg (e.g. 12 → 18 kg bells) is too big: build reps or sets first.
 * Normal kettlebell steps (2 → 4, 8 → 12) count as fine.
 */
export function progressionHint(lastSession: SetLog[], owned: number[] | null): Hint {
  const sets = live(lastSession).filter((s) => s.mode !== 'TIME' && s.actual_reps !== null)
  const none: Hint = { kind: 'none', weight: null, reps: null, message: '' }
  if (!sets.length) return none
  const top = sets.find((s) => s.planned_reps)?.planned_reps ?? null
  const bottom = sets.find((s) => s.planned_reps_min)?.planned_reps_min ?? null
  const weight = mode(sets.map((s) => s.weight_kg ?? 0))
  if (!top || weight === null) return none
  const reps = sets.map((s) => s.actual_reps!)
  const hard = sets.filter((s) => s.feel === 'HARD').length
  const easy = sets.every((s) => s.feel === 'EASY')
  const allTop = reps.every((r) => r >= top)
  const missedBottom = bottom !== null && reps.filter((r) => r < bottom).length > sets.length / 2
  const w = weight ? `${weight} kg` : 'this weight'

  if (allTop && !hard) {
    if (!weight) return { kind: 'add-reps', weight: null, reps: top + 2, message: `Every set hit ${top}. Raise the target to ${top + 2} reps or add load.` }
    const next = neighbour(weight, owned, 1)
    if (next === null) return { kind: 'add-reps', weight, reps: top + 2, message: `Top of the range on every set and no heavier weight owned: add reps, a set, or slow the tempo.` }
    if (next / weight > 1.34 && next - weight > 4)
      return {
        kind: 'big-jump',
        weight,
        reps: top + 2,
        message: `Top of the range at ${w}, but ${next} kg is a +${Math.round((next / weight - 1) * 100)}% jump. Build to ${top + 2} reps or add a set first, or try ${next} kg on the first set only.`,
      }
    return { kind: 'increase', weight: next, reps: bottom ?? top, message: `Every set hit ${top} reps without feeling hard: move up to ${next} kg and start at ${bottom ?? top} reps.` }
  }
  if (allTop && hard) return { kind: 'hold-hard', weight, reps: top, message: `Top of the range, but ${hard === 1 ? 'one set' : `${hard} sets`} felt hard. Stay at ${w} until it feels OK.` }
  if (missedBottom || (hard === sets.length && sets.length > 1)) {
    const lighter = weight ? neighbour(weight, owned, -1) : null
    return lighter
      ? { kind: 'decrease', weight: lighter, reps: top, message: `Below ${bottom ?? top} reps on most sets. Drop to ${lighter} kg and build back up, or stay at ${w} and aim for ${bottom ?? top}.` }
      : { kind: 'hold', weight, reps: bottom ?? top, message: `Below the range on most sets. Stay at ${w} and aim for ${bottom ?? top} reps per set.` }
  }
  const goal = Math.min(top, Math.max(...reps) + (easy ? 2 : 1))
  return easy
    ? { kind: 'add-reps', weight, reps: goal, message: `Felt easy: push the reps faster. Aim for ${goal} per set at ${w}.` }
    : { kind: 'hold', weight, reps: goal, message: `Stay at ${w} and add a rep per set: aim for ${goal} (top of range ${top}).` }
}

/** The sets of the most recent session for an exercise. */
export function lastSessionSets(sets: SetLog[]): SetLog[] {
  const s = live(sets)
  if (!s.length) return []
  const latest = s.reduce((a, b) => (a.date > b.date ? a : b))
  return s.filter((x) => x.session_id === latest.session_id)
}
