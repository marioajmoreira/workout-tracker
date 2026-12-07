import { describe, expect, it } from 'vitest'
import { newBlock } from '../domain/routine'
import type { RoutineDefinition } from '../domain/types'
import { countdownCues, DEFAULT_CUES, dueCues, startCue, type CueContext } from '../player/cues'
import { addSeconds, advance, displaySeconds, done, pause, remainingMs, resume, skip, startEngine, type EngineState } from '../player/engine'
import { BETWEEN_BLOCKS_SECONDS, compileTimeline, type Phase } from '../player/timeline'

const reps = (id: string, restAfterS?: number) => ({ exerciseId: id, mode: 'REPS' as const, repMin: 8, repMax: 12, restAfterS })
const time = (id: string, workS = 30) => ({ exerciseId: id, mode: 'TIME' as const, workS })

const circuit: RoutineDefinition = {
  blocks: [{ ...newBlock('INTERVAL', 'Circuit'), rounds: 2, restBetweenExercisesS: 20, restBetweenRoundsS: 60, slots: [time('a', 30), reps('b'), time('c', 50)] }],
}
const tabata = (count = 1, cycle: 'ROTATE' | 'REPEAT' = 'ROTATE'): RoutineDefinition => ({
  blocks: [{ ...newBlock('TABATA', 'Finisher'), slots: [time('x'), time('y')], tabata: { workS: 20, restS: 10, rounds: 4, count, restBetweenTabatasS: 60, cycle } }],
})
const shape = (ps: Phase[]) => ps.map((p) => `${p.kind[0]}${p.durationS ?? '∞'}${p.kind === 'PREP' ? '' : p.exerciseId}`)

describe('phase sequencing', () => {
  it('Interval: work, rest between exercises, rest between rounds, no trailing rest', () => {
    const ps = compileTimeline(circuit)
    expect(shape(ps)).toEqual(['P5', 'W30a', 'R20b', 'W∞b', 'R20c', 'W50c', 'R60a', 'W30a', 'R20b', 'W∞b', 'R20c', 'W50c'])
    expect(ps.filter((p) => p.kind === 'WORK').map((p) => `${p.round}/${p.roundsTotal}`)).toEqual(['1/2', '1/2', '1/2', '2/2', '2/2', '2/2'])
    expect(ps.filter((p) => p.kind === 'WORK').every((p) => p.logAfter)).toBe(true)
    expect(ps[6]).toMatchObject({ kind: 'REST', restReason: 'round', round: 2 })
    expect(ps.find((p) => p.exerciseId === 'b' && p.kind === 'WORK')).toMatchObject({ durationS: null, canFinishEarly: true, repMin: 8, repMax: 12 })
  })

  it('per-exercise rest overrides and zero rests are respected', () => {
    const def: RoutineDefinition = { blocks: [{ ...newBlock(), rounds: 1, restBetweenExercisesS: 0, slots: [reps('a', 45), reps('b'), reps('c')] }] }
    expect(shape(compileTimeline(def))).toEqual(['P5', 'W∞a', 'R45b', 'W∞b', 'W∞c'])
  })

  it('Tabata rotates exercises, and the log prompt comes after the last round', () => {
    const ps = compileTimeline(tabata())
    expect(shape(ps)).toEqual(['P5', 'W20x', 'R10y', 'W20y', 'R10x', 'W20x', 'R10y', 'W20y'])
    expect(ps.filter((p) => p.tabataLogAfter)).toHaveLength(1)
    expect(ps[ps.length - 1].tabataLogAfter).toBe(true)
  })

  it('Tabata can repeat one exercise, and several Tabatas get the longer rest between them', () => {
    expect(shape(compileTimeline(tabata(1, 'REPEAT'))).filter((s) => s.startsWith('W'))).toEqual(['W20x', 'W20x', 'W20x', 'W20x'])
    const ps = compileTimeline(tabata(2))
    expect(ps.filter((p) => p.kind === 'WORK')).toHaveLength(8)
    const between = ps.find((p) => p.restReason === 'tabata')!
    expect(between).toMatchObject({ durationS: 60, tabata: 2, round: 1, exerciseId: 'x' })
  })

  it('blocks are joined by a rest that announces the next block', () => {
    const ps = compileTimeline({ blocks: [...circuit.blocks, ...tabata().blocks] })
    const br = ps.find((p) => p.restReason === 'block')!
    expect(br).toMatchObject({ durationS: BETWEEN_BLOCKS_SECONDS, blockName: 'Finisher', method: 'TABATA', exerciseId: 'x' })
  })

  it('counts sets per exercise', () => {
    const ps = compileTimeline(circuit).filter((p) => p.kind === 'WORK' && p.exerciseId === 'a')
    expect(ps.map((p) => p.setNumber)).toEqual([1, 2])
  })
})

describe('timer engine (timestamps, no drift)', () => {
  const ps = compileTimeline(circuit) // P5, W30a, R20b, W∞b …
  const T0 = 1_000_000

  it('stays exact however irregular the ticks are', () => {
    let st = startEngine(T0)
    // Ticks arrive late and unevenly (busy main thread); time comes only from timestamps.
    for (const t of [T0 + 333, T0 + 1999, T0 + 4999, T0 + 5001]) st = advance(ps, st, t).state
    expect(st.index).toBe(1) // PREP ended at exactly T0 + 5000
    expect(st.phaseStart).toBe(T0 + 5000)
    expect(displaySeconds(ps, st, T0 + 5001)).toBe(30)
    expect(displaySeconds(ps, st, T0 + 5000 + 29_001)).toBe(1)
    st = advance(ps, st, T0 + 35_000).state
    expect(st.index).toBe(2)
    expect(st.phaseStart).toBe(T0 + 35_000)
  })

  it('pause freezes the clock and resume continues where it stopped', () => {
    let st = advance(ps, startEngine(T0), T0 + 5000).state // W30a starts at T0+5000
    st = pause(st, T0 + 15_000) // 10s in
    expect(remainingMs(ps, st, T0 + 100_000)).toBe(20_000)
    st = advance(ps, st, T0 + 100_000).state
    expect(st.index).toBe(1) // nothing moves while paused
    st = resume(st, T0 + 100_000)
    expect(remainingMs(ps, st, T0 + 100_000)).toBe(20_000)
    expect(advance(ps, st, T0 + 120_000).state.index).toBe(2)
  })

  it('skip ends the phase now; +10s extends the current one', () => {
    let st = advance(ps, startEngine(T0), T0 + 5000).state
    const r = skip(ps, st, T0 + 9000)
    expect(r.ended[0]).toMatchObject({ index: 1, endedBy: 'skip', elapsedMs: 4000 })
    st = addSeconds(r.state, 10) // R20b becomes 30s
    expect(remainingMs(ps, st, T0 + 9000)).toBe(30_000)
    expect(advance(ps, st, T0 + 38_999).state.index).toBe(2)
    expect(advance(ps, st, T0 + 39_000).state.index).toBe(3)
  })

  it('open-ended reps work waits for DONE and records how long the set took', () => {
    let st = advance(ps, startEngine(T0), T0 + 55_000).state // P5 + W30 + R20 → W∞b at T0+55000
    expect(st.index).toBe(3)
    st = advance(ps, st, T0 + 999_000).state
    expect(st.index).toBe(3) // still waiting
    expect(displaySeconds(ps, st, T0 + 999_000)).toBeNull()
    const r = done(ps, st, T0 + 97_000)
    expect(r.ended[0]).toMatchObject({ index: 3, endedBy: 'done', elapsedMs: 42_000 })
    expect(r.state.index).toBe(4)
    expect(r.state.phaseStart).toBe(T0 + 97_000)
  })

  it('DONE is ignored on fixed-time work', () => {
    const st = advance(ps, startEngine(T0), T0 + 5000).state
    expect(done(ps, st, T0 + 6000).state).toBe(st)
  })

  it('background resync: jumps across several phases to exactly where it should be', () => {
    const tb = compileTimeline(tabata()) // P5 W20 R10 W20 R10 W20 R10 W20
    let st: EngineState = startEngine(T0)
    // The phone sleeps for 47.5s, then the app comes back.
    const r = advance(tb, st, T0 + 47_500)
    st = r.state
    expect(r.ended.map((e) => e.index)).toEqual([0, 1, 2]) // PREP, WORK, REST passed
    expect(st.index).toBe(3) // in the 2nd work phase
    expect(st.phaseStart).toBe(T0 + 35_000)
    expect(displaySeconds(tb, st, T0 + 47_500)).toBe(8)
    st = advance(tb, st, T0 + 10_000_000).state
    expect(st.finished).toBe(true)
  })
})

describe('cue schedule', () => {
  const ctx: CueContext = { name: (id) => ({ a: 'Kettlebell swing', b: 'Goblet squat' })[id] ?? id, weight: (id) => (id === 'b' ? 12 : null) }
  const phase = (durationS: number | null, kind: Phase['kind'] = 'WORK'): Phase => ({ ...compileTimeline(circuit)[1], kind, durationS })
  const spoken = (cues: ReturnType<typeof countdownCues>) => cues.filter((c) => c.say).map((c) => `${c.at}:${c.say}`)

  it('30s phase: every 5s from 30, then every second from 9, beeps on the last 3', () => {
    const cues = countdownCues(phase(30), DEFAULT_CUES)
    expect(spoken(cues)).toEqual(['25:25', '20:20', '15:15', '10:10', '9:9', '8:8', '7:7', '6:6', '5:5', '4:4', '3:3', '2:2', '1:1'])
    expect(cues.filter((c) => c.beep === 'tick').map((c) => c.at)).toEqual([3, 2, 1])
  })

  it('60s phase: no 5s cues above 30, plus a halfway cue', () => {
    const said = spoken(countdownCues(phase(60), DEFAULT_CUES))
    expect(said[0]).toBe('30:Halfway')
    expect(said).not.toContain('55:55')
    expect(said).toContain('25:25')
  })

  it('45s or shorter: no halfway', () => {
    expect(spoken(countdownCues(phase(45), DEFAULT_CUES)).some((s) => s.includes('Halfway'))).toBe(false)
  })

  it('10s Tabata rest: keeps the first seconds clear for the announcement, still counts down', () => {
    expect(spoken(countdownCues(phase(10, 'REST'), DEFAULT_CUES))).toEqual(['7:7', '6:6', '5:5', '4:4', '3:3', '2:2', '1:1'])
  })

  it('thresholds are configurable', () => {
    const said = spoken(countdownCues(phase(40), { ...DEFAULT_CUES, fiveSecondFrom: 20, perSecondBelow: 5, halfway: false }))
    expect(said).toEqual(['20:20', '15:15', '10:10', '5:5', '4:4', '3:3', '2:2', '1:1'])
  })

  it('open-ended work has no countdown', () => {
    expect(countdownCues(phase(null), DEFAULT_CUES)).toEqual([])
  })

  it('start cues announce the next exercise and its weight during rest', () => {
    const ps = compileTimeline(circuit)
    expect(startCue(ps[0], undefined, ctx).say).toBe('Get ready. First, Kettlebell swing')
    expect(startCue(ps[1], ps[0], ctx).say).toBe('Go')
    expect(startCue(ps[2], ps[1], ctx).say).toBe('Rest. Next, Goblet squat, 12 kilos')
    expect(startCue(ps[3], ps[2], ctx).say).toBe('Go. Goblet squat, 8 to 12 reps')
  })

  it('cue firing plays the due cue, and drops a backlog after the app was in the background', () => {
    const cues = countdownCues(phase(30), DEFAULT_CUES)
    const fired = new Set<string>()
    expect(dueCues(cues, 25.4, fired).play).toEqual([])
    expect(dueCues(cues, 24.9, fired).play.map((c) => c.say)).toEqual(['25'])
    // Back from background at 4.5s left: 25 … 5 are stale, nothing is blurted out.
    const r = dueCues(cues, 4.5, new Set(['t25']))
    expect(r.play.map((c) => c.say)).toEqual(['5'])
    expect(r.drop.map((c) => c.say)).toContain('20')
  })
})

describe('session logging', async () => {
  const { WorkoutDB } = await import('../data/db')
  const { seedIfEmpty } = await import('../data/repo')
  const { SEED_EXERCISES, SEED_ROUTINES } = await import('../data/seed')
  const { buildSet, lastTimes, saveSet, sessionVolume, startSession, endSession } = await import('../player/session')

  it('records planned vs actual, weight, duration, feel; "last time" reads the newest set', async () => {
    const d = new WorkoutDB(`s-${Math.random()}`)
    await seedIfEmpty(d)
    const routine = SEED_ROUTINES[0]
    const session = await startSession(d, { ...routine, updated_at: '', deleted: false }, 'Home', 'Phone')
    const ps = compileTimeline(routine.definition)
    const work = ps.filter((p) => p.kind === 'WORK')
    const goblet = SEED_EXERCISES.find((e) => e.id === work[1].exerciseId)!
    const T = Date.UTC(2026, 11, 7, 18, 0)
    await saveSet(d, buildSet({ phase: work[1], exercise: goblet, sessionId: session.id, device: 'Phone', endedAt: T, elapsedMs: 41_400, weightKg: 12, reps: 10, feel: 'OK', rpe: null }))
    await saveSet(d, buildSet({ phase: work[6], exercise: goblet, sessionId: session.id, device: 'Phone', endedAt: T + 300_000, elapsedMs: 38_000, weightKg: 12, reps: 12, feel: 'EASY', rpe: 7 }))
    const sets = await d.sets.where('session_id').equals(session.id).sortBy('date')
    expect(sets[0]).toMatchObject({ planned_reps_min: 8, planned_reps: 12, actual_reps: 10, weight_kg: 12, duration_s: 41, round: 1, set_number: 1, method: 'INTERVAL', device: 'Phone' })
    expect((await lastTimes(d, [goblet.id])).get(goblet.id)).toMatchObject({ weight: 12, reps: 12 })
    expect(sessionVolume(sets, new Map(SEED_EXERCISES.map((e) => [e.id, e])))).toBe(12 * 10 + 12 * 12)
    await endSession(d, session.id, ['INTERVAL'])
    expect((await d.sessions.get(session.id))?.ended_at).toBeTruthy()
    expect(await d.outbox.count()).toBe(3) // session + 2 sets, queued for the push at session end
  })
})
