import { describe, expect, it } from 'vitest'
import { WorkoutDB } from '../data/db'
import { save, seedIfEmpty } from '../data/repo'
import type { HealthSession } from '../domain/types'
import {
  breathAt, clockElapsedMs, cycleSeconds, dueTimeCues, patternById, pauseClock, PATTERNS, resumeClock, spokenDuration, startClock, timeCues, weekTotals,
} from '../health/health'
import { syncOnce } from '../sync/engine'
import { FakeSheets } from '../sync/fakeSheets'

describe('guided breathing', () => {
  const box = patternById('box')

  it('walks through the steps from elapsed time alone', () => {
    expect(cycleSeconds(box)).toBe(16)
    expect(breathAt(box, 0)).toMatchObject({ stepIndex: 0, cycle: 1, stepRemaining: 4 })
    expect(breathAt(box, 0).step.label).toBe('Breathe in')
    expect(breathAt(box, 4_000).step.label).toBe('Hold')
    expect(breathAt(box, 8_500)).toMatchObject({ stepIndex: 2, stepRemaining: 4 })
    expect(breathAt(box, 15_900)).toMatchObject({ stepIndex: 3, stepRemaining: 1 })
    expect(breathAt(box, 16_000)).toMatchObject({ stepIndex: 0, cycle: 2 })
    expect(breathAt(box, 16 * 60 * 1000 + 4_100)).toMatchObject({ cycle: 61, stepIndex: 1 }) // no drift after an hour
  })

  it('circle grows on the in-breath, holds, shrinks on the out-breath', () => {
    expect(breathAt(box, 0).scale).toBeCloseTo(0.55)
    expect(breathAt(box, 2_000).scale).toBeCloseTo(0.775) // halfway, eased
    expect(breathAt(box, 4_100).scale).toBeCloseTo(1) // hold at the top
    expect(breathAt(box, 12_100).scale).toBeCloseTo(0.55) // hold at the bottom
    const sigh = patternById('sigh')
    expect(breathAt(sigh, 2_999).scale).toBeGreaterThan(1) // the top-up breath goes past full
  })

  it('every pattern is well formed', () => {
    for (const p of PATTERNS) {
      expect(p.steps.some((s) => s.kind === 'in')).toBe(true)
      expect(p.steps.some((s) => s.kind === 'out')).toBe(true)
      expect(cycleSeconds(p)).toBeGreaterThan(5)
    }
    expect(patternById('nope').id).toBe('box')
  })
})

describe('sauna / cold plunge clock and cues', () => {
  it('counts up from timestamps, pausing excluded', () => {
    let c = startClock(1000)
    c = pauseClock(c, 61_000)
    expect(clockElapsedMs(c, 500_000)).toBe(60_000)
    c = resumeClock(c, 500_000)
    expect(clockElapsedMs(c, 530_000)).toBe(90_000)
  })

  it('sauna: every 5 minutes, a 1-minute warning and the target', () => {
    const cues = timeCues('SAUNA', 15 * 60, 20 * 60)
    expect(cues.map((c) => `${c.at}:${c.say}`)).toEqual([
      '300:5 minutes',
      '600:10 minutes',
      '840:1 minute to go',
      '900:Target reached. 15 minutes',
      '1200:20 minutes',
    ])
  })

  it('cold plunge: every 30 seconds, a 15-second warning and the target', () => {
    const cues = timeCues('COLD_PLUNGE', 150, 180)
    expect(cues.map((c) => `${c.at}:${c.say}`)).toEqual([
      '30:30 seconds',
      '60:1 minute',
      '90:1 minute 30 seconds',
      '120:2 minutes',
      '135:15 seconds to go',
      '150:Target reached. 2 minutes 30 seconds',
      '180:3 minutes',
    ])
  })

  it('plays the due cue and drops a backlog after the app was in the background', () => {
    const cues = timeCues('COLD_PLUNGE', 180)
    expect(dueTimeCues(cues, 29.9, new Set()).play).toEqual([])
    expect(dueTimeCues(cues, 30.2, new Set()).play.map((c) => c.say)).toEqual(['30 seconds'])
    const r = dueTimeCues(cues, 120.5, new Set(['e30']))
    expect(r.play.map((c) => c.say)).toEqual(['2 minutes'])
    expect(r.drop.map((c) => c.id)).toEqual(['e60', 'e90'])
  })

  it('speaks durations naturally', () => {
    expect(spokenDuration(45)).toBe('45 seconds')
    expect(spokenDuration(60)).toBe('1 minute')
    expect(spokenDuration(150)).toBe('2 minutes 30 seconds')
  })

  it('weekly totals start on Monday', () => {
    const now = new Date(2026, 11, 9, 12) // Wednesday 09/12/2026
    const s = (type: 'SAUNA' | 'COLD_PLUNGE', d: Date, duration_s: number, deleted = false) => ({ type, started_at: d.toISOString(), duration_s, deleted })
    const t = weekTotals(
      [
        s('SAUNA', new Date(2026, 11, 7, 19), 900), // Monday
        s('SAUNA', new Date(2026, 11, 9, 8), 1200),
        s('COLD_PLUNGE', new Date(2026, 11, 8, 8), 180),
        s('SAUNA', new Date(2026, 11, 6, 19), 900), // Sunday: last week
        s('COLD_PLUNGE', new Date(2026, 11, 9, 9), 120, true), // deleted
      ],
      now,
    )
    expect(t.sauna).toEqual({ count: 2, seconds: 2100 })
    expect(t.cold).toEqual({ count: 1, seconds: 180 })
  })
})

describe('Health tab in the Sheet', () => {
  it('an existing Sheet without a Health tab gets one on the next sync, and sessions sync', async () => {
    const fake = new FakeSheets()
    const api = fake.client()
    const A = new WorkoutDB(`h-${Math.random()}`)
    await seedIfEmpty(A)
    const { spreadsheetId } = await syncOnce({ db: A, api })
    // Simulate a Sheet created before this feature existed.
    fake.spreadsheets.get(spreadsheetId)!.delete('Health')
    await A.kv.put({ key: 'sheetSchema', value: 1 })

    await save<HealthSession>(
      'health',
      { id: '', type: 'SAUNA', started_at: new Date(2026, 11, 7, 19).toISOString(), ended_at: new Date(2026, 11, 7, 19, 15).toISOString(), duration_s: 900, target_s: 900, temperature_c: 85, breathing_pattern: 'box', feel: 'OK', notes: '', device: 'Phone' } as unknown as HealthSession,
      A,
    )
    await syncOnce({ db: A, api })
    expect(fake.tab(spreadsheetId, 'Health')[0]).toContain('temperature_c')
    expect(fake.rows(spreadsheetId, 'Health')).toHaveLength(1)

    const B = new WorkoutDB(`h-${Math.random()}`)
    await seedIfEmpty(B)
    await syncOnce({ db: B, api: fake.client() })
    const onB = await B.health.toArray()
    expect(onB).toHaveLength(1)
    expect(onB[0]).toMatchObject({ type: 'SAUNA', duration_s: 900, temperature_c: 85, breathing_pattern: 'box' })
  })
})
