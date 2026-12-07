import { describe, expect, it } from 'vitest'
import { SEED_EXERCISES } from '../data/seed'
import { heatColor, HEAT, weeklyStats, weeklyTrend, weekStart } from '../domain/dashboard'
import type { HealthSession, Session, SetLog } from '../domain/types'

const ex = new Map(SEED_EXERCISES.map((e) => [e.id, e]))
const byName = (n: string) => SEED_EXERCISES.find((e) => e.name === n)!
const at = (d: number, h = 18) => new Date(2026, 11, d, h).toISOString() // December 2026; Mon 07/12

const session = (id: string, d: number, mins = 30): Session => ({
  id, routine_id: 'r', routine_name: 'R', profile: 'Home', started_at: at(d), ended_at: new Date(new Date(at(d)).getTime() + mins * 60000).toISOString(),
  timer_methods_used: ['INTERVAL'], device: 'Phone', notes: '', updated_at: '', deleted: false,
})
let k = 0
const set = (sid: string, d: number, name: string, w: number | null, r: number | null, o: Partial<SetLog> = {}): SetLog => ({
  id: `x${++k}`, session_id: sid, date: at(d, 18), exercise_id: byName(name).id, exercise_name: name, block_index: 0, method: 'INTERVAL', round: 1, set_number: 1,
  mode: 'REPS', planned_reps_min: 8, planned_reps: 12, actual_reps: r, weight_kg: w, duration_s: 30, rpe: null, feel: 'OK', notes: '', device: 'Phone', updated_at: '', deleted: false, ...o,
})
const health = (d: number, type: HealthSession['type'], s: number): HealthSession => ({
  id: `h${++k}`, type, started_at: at(d, 20), ended_at: null, duration_s: s, target_s: null, temperature_c: null, breathing_pattern: '', feel: null, notes: '', device: 'Phone', updated_at: '', deleted: false,
})

describe('weekly dashboard', () => {
  const data = {
    sessions: [session('a', 7, 25), session('b', 9, 40), session('old', 3)],
    sets: [
      set('a', 7, 'Kettlebell goblet squat', 12, 10), // quads, glutes primary; adductors, abs, upper back secondary
      set('a', 7, 'Kettlebell goblet squat', 12, 10),
      set('b', 9, 'Kettlebell swing', 12, 20, { method: 'TABATA' }), // half a set
      set('b', 9, 'Double kettlebell front squat', 8, 8), // 2 implements: 8 x 2 x 8 = 128
      set('b', 9, 'Kettlebell press', 8, 8, { deleted: true }),
      set('old', 3, 'Kettlebell press', 8, 8),
    ],
    exercises: ex,
    health: [health(8, 'SAUNA', 1800), health(8, 'COLD_PLUNGE', 180), health(10, 'COLD_PLUNGE', 120), health(1, 'SAUNA', 900)],
  }

  it('weeks start on Monday', () => {
    expect(weekStart(new Date(2026, 11, 9, 15)).toDateString()).toBe(new Date(2026, 11, 7).toDateString())
    expect(weekStart(new Date(2026, 11, 13, 23)).toDateString()).toBe(new Date(2026, 11, 7).toDateString()) // Sunday
    expect(weekStart(new Date(2026, 11, 9), -1).toDateString()).toBe(new Date(2026, 10, 30).toDateString())
  })

  it('totals: sessions, minutes, sets, volume (two-implement moves count double)', () => {
    const w = weeklyStats(weekStart(new Date(2026, 11, 9)), data)
    expect(w).toMatchObject({ sessions: 2, minutes: 65, sets: 4 })
    expect(w.volume).toBe(12 * 10 * 2 + 12 * 20 + 8 * 2 * 8)
  })

  it('sets per muscle: primary 1, secondary 0.5, Tabata rounds count half', () => {
    const w = weeklyStats(weekStart(new Date(2026, 11, 9)), data)
    expect(w.perMuscle.quads).toBe(2 + 1) // 2 goblet + 1 front squat
    expect(w.perMuscle.glutes).toBe(2 + 0.5 + 1) // goblet x2, swing tabata half, front squat
    expect(w.perMuscle.adductors).toBe(1 + 0.5) // secondary on goblet (2 x 0.5) and front squat (0.5)
    expect(w.perMuscle.hamstrings).toBe(0.5)
    expect(w.perMuscle.chest).toBe(0)
  })

  it('volume by day, Monday first', () => {
    const w = weeklyStats(weekStart(new Date(2026, 11, 9)), data)
    expect(w.byDay.map((d) => d.day)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(w.byDay[0].volume).toBe(240)
    expect(w.byDay[2].volume).toBe(240 + 128)
    expect(w.byDay[1].volume).toBe(0)
  })

  it('sauna and cold plunge minutes for the week', () => {
    const w = weeklyStats(weekStart(new Date(2026, 11, 9)), data)
    expect(w.sauna).toEqual({ count: 1, minutes: 30 })
    expect(w.cold).toEqual({ count: 2, minutes: 5 })
  })

  it('trend over several weeks, oldest first', () => {
    const t = weeklyTrend(new Date(2026, 11, 9), 3, data)
    expect(t.map((x) => x.sessions)).toEqual([0, 1, 2])
    expect(t[1].volume).toBe(64)
  })

  it('heatmap bands are one hue getting darker', () => {
    expect(heatColor(0)).toBe(HEAT[0].color)
    expect(heatColor(0.5)).toBe(HEAT[1].color)
    expect(heatColor(4)).toBe(HEAT[2].color)
    expect(heatColor(9.5)).toBe(HEAT[3].color)
    expect(heatColor(14)).toBe(HEAT[4].color)
  })
})
