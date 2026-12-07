import { describe, expect, it } from 'vitest'
import { epley, exerciseHistory, lastSessionSets, personalRecords, progressionHint } from '../domain/performance'
import type { Feel, SetLog } from '../domain/types'

let n = 0
const set = (session: string, day: number, weight: number | null, reps: number | null, o: Partial<SetLog> = {}): SetLog => ({
  id: `s${++n}`,
  session_id: session,
  date: new Date(2026, 10, day, 18, n % 60).toISOString(),
  exercise_id: 'kb-press',
  exercise_name: 'Kettlebell press',
  block_index: 0,
  method: 'INTERVAL',
  round: 1,
  set_number: 1,
  mode: 'REPS',
  planned_reps_min: 6,
  planned_reps: 10,
  actual_reps: reps,
  weight_kg: weight,
  duration_s: 30,
  rpe: null,
  feel: 'OK',
  notes: '',
  device: 'Phone',
  updated_at: '',
  deleted: false,
  ...o,
})
const press = { implements: 1 as const, track_1rm: true }
const OWNED = [2, 4, 6, 8, 12, 18]

describe('estimated 1RM (Epley)', () => {
  it('matches the formula and refuses high-rep sets', () => {
    expect(epley(12, 10)).toBe(16)
    expect(epley(100, 1)).toBe(100)
    expect(epley(20, 5)).toBe(23.3)
    expect(epley(12, 15)).toBeNull()
    expect(epley(null, 5)).toBeNull()
  })
})

describe('PRs and history', () => {
  const sets = [
    set('a', 1, 8, 10), set('a', 1, 8, 10), set('a', 1, 8, 9),
    set('b', 4, 12, 6), set('b', 4, 12, 5), set('b', 4, 8, 12, { feel: 'EASY' }),
    set('c', 8, 12, 8), set('c', 8, 12, 8), set('c', 8, 12, 7),
    set('d', 9, 18, 1, { deleted: true }), // deleted: ignored
  ]

  it('finds heaviest, most reps per weight, best 1RM and best session volume', () => {
    const pr = personalRecords(sets, press)
    expect(pr.heaviest).toMatchObject({ weight: 12, reps: 8 })
    expect(pr.mostRepsAt.map((r) => `${r.weight}x${r.reps}`)).toEqual(['12x8', '8x12'])
    expect(pr.best1RM).toMatchObject({ value: 15.2, weight: 12, reps: 8 }) // 12 x (1 + 8/30)
    expect(pr.bestSessionVolume).toMatchObject({ volume: 12 * 23, sessionId: 'c' })
  })

  it('doubles volume for two-implement exercises and skips 1RM when not tracked', () => {
    const pr = personalRecords(sets, { implements: 2, track_1rm: false })
    expect(pr.best1RM).toBeNull()
    expect(pr.bestSessionVolume?.volume).toBe(2 * 12 * 23)
  })

  it('history: one row per session, newest first, with top weight, best 1RM and volume', () => {
    const h = exerciseHistory(sets, press)
    expect(h.map((r) => r.sessionId)).toEqual(['c', 'b', 'a'])
    expect(h[1]).toMatchObject({ topWeight: 12, volume: 12 * 6 + 12 * 5 + 8 * 12, totalReps: 23 })
    expect(h[1].best1RM).toBeCloseTo(14.4)
    expect(lastSessionSets(sets).map((s) => s.session_id)).toEqual(['c', 'c', 'c'])
  })
})

describe('progression hint (double progression + feel)', () => {
  const session = (weight: number, reps: number[], feels: Feel[] = []) => reps.map((r, i) => set('x', 20, weight, r, { feel: feels[i] ?? 'OK' }))

  it('top of the range on every set, none hard: next owned bell', () => {
    const h = progressionHint(session(6, [10, 10, 10]), OWNED)
    expect(h).toMatchObject({ kind: 'increase', weight: 8, reps: 6 })
  })

  it('a jump over a third and over 4 kg (12 → 18 kg) suggests building reps or a set first', () => {
    const h = progressionHint(session(12, [10, 10, 10]), OWNED)
    expect(h.kind).toBe('big-jump')
    expect(h.weight).toBe(12)
    expect(h.message).toContain('+50%')
  })

  it('normal kettlebell steps (8 → 12) are not flagged as too big', () => {
    expect(progressionHint(session(8, [10, 10]), OWNED)).toMatchObject({ kind: 'increase', weight: 12 })
  })

  it('no heavier bell owned: add reps or a set', () => {
    expect(progressionHint(session(18, [10, 10]), OWNED).kind).toBe('add-reps')
  })

  it('at the gym (no owned list) the next step is +2.5 kg', () => {
    expect(progressionHint(session(40, [10, 10, 10]), null)).toMatchObject({ kind: 'increase', weight: 42.5 })
  })

  it('top of the range but a set felt hard: hold', () => {
    expect(progressionHint(session(8, [10, 10, 10], ['OK', 'OK', 'HARD']), OWNED).kind).toBe('hold-hard')
  })

  it('all easy but below the top: push reps faster', () => {
    expect(progressionHint(session(8, [7, 7, 7], ['EASY', 'EASY', 'EASY']), OWNED)).toMatchObject({ kind: 'add-reps', reps: 9 })
  })

  it('in the range, normal effort: one more rep per set', () => {
    expect(progressionHint(session(8, [8, 7, 7]), OWNED)).toMatchObject({ kind: 'hold', weight: 8, reps: 9 })
  })

  it('below the range on most sets: drop to the next lighter bell', () => {
    expect(progressionHint(session(12, [4, 5, 7]), OWNED)).toMatchObject({ kind: 'decrease', weight: 8 })
  })

  it('timed exercises and empty history give no hint', () => {
    expect(progressionHint([], OWNED).kind).toBe('none')
    expect(progressionHint(session(8, [10]).map((s) => ({ ...s, mode: 'TIME' as const })), OWNED).kind).toBe('none')
  })
})
