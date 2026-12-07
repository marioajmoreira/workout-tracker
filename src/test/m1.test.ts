import { beforeEach, describe, expect, it } from 'vitest'
import { WorkoutDB } from '../data/db'
import { save, seedIfEmpty, softDelete } from '../data/repo'
import { SEED_EQUIPMENT, SEED_EXERCISES, SEED_ROUTINES, SEED_TIMESTAMP } from '../data/seed'
import { formatDate, formatDateTime, parseUkDate } from '../domain/dates'
import { seedId } from '../domain/ids'
import { filterExercises, isAvailable, moveItem, ownedWeights, routineCoverage } from '../domain/library'
import { MUSCLES, type Equipment, type Exercise } from '../domain/types'
import { parseKg } from '../ui/EquipmentScreen'
import { draftToRoutine } from '../ui/PlaylistScreen'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('seed data', () => {
  it('has about 40 exercises with valid, unique ids and known muscles', () => {
    expect(SEED_EXERCISES.length).toBeGreaterThanOrEqual(40)
    const ids = SEED_EXERCISES.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of SEED_EXERCISES) {
      expect(e.id).toMatch(UUID)
      expect(e.primary_muscles.length).toBeGreaterThan(0)
      for (const m of [...e.primary_muscles, ...e.secondary_muscles]) expect(MUSCLES).toContain(m)
      expect(e.form_cues.length).toBeGreaterThan(10)
    }
  })

  it('substitutes and routine slots point at real exercises', () => {
    const ids = new Set(SEED_EXERCISES.map((e) => e.id))
    for (const e of SEED_EXERCISES) for (const s of e.substitutes) expect(ids).toContain(s)
    for (const r of SEED_ROUTINES) for (const b of r.definition.blocks) for (const s of b.slots) expect(ids).toContain(s.exerciseId)
  })

  it('seed ids are deterministic so two devices seed identical ids', () => {
    expect(seedId('ex:kb-swing')).toBe(seedId('ex:kb-swing'))
    expect(seedId('ex:kb-swing')).not.toBe(seedId('ex:kb-press'))
  })

  it("contains Mario's home kit", () => {
    const home = SEED_EQUIPMENT.filter((e) => e.profile === 'Home')
    expect(ownedWeights(home, 'Home', 'kettlebell')).toEqual([2, 4, 6, 8, 12, 18])
    expect(home.find((e) => e.type === 'dumbbell')).toMatchObject({ weight_kg: 5, quantity: 1 })
    expect(home.find((e) => e.type === 'barbell')).toMatchObject({ weight_kg: 15 })
  })

  it('all seed rows carry the old seed timestamp so the Sheet always wins', () => {
    for (const r of [...SEED_EQUIPMENT, ...SEED_EXERCISES, ...SEED_ROUTINES]) expect(r.updated_at).toBe(SEED_TIMESTAMP)
  })

  it('bar range-of-motion lifts do not track 1RM', () => {
    const bar = SEED_EXERCISES.filter((e) => e.equipment_type === 'barbell')
    expect(bar.length).toBeGreaterThanOrEqual(2)
    for (const e of bar) expect(e.track_1rm).toBe(false)
  })
})

describe('library filtering by profile', () => {
  const byKey = (name: string) => SEED_EXERCISES.find((e) => e.name === name)!

  it('hides two-dumbbell exercises at home when only one dumbbell is owned', () => {
    expect(isAvailable(byKey('Dumbbell bench press'), SEED_EQUIPMENT, 'Home')).toBe(false)
    expect(isAvailable(byKey('Dumbbell overhead triceps extension'), SEED_EQUIPMENT, 'Home')).toBe(true)
  })

  it('double kettlebell work is allowed at home because several bells are owned', () => {
    expect(isAvailable(byKey('Double kettlebell front squat'), SEED_EQUIPMENT, 'Home')).toBe(true)
  })

  it('machines only show in the Gym profile; bodyweight shows everywhere', () => {
    expect(isAvailable(byKey('Leg press'), SEED_EQUIPMENT, 'Home')).toBe(false)
    expect(isAvailable(byKey('Leg press'), SEED_EQUIPMENT, 'Gym')).toBe(true)
    expect(isAvailable(byKey('Push-up'), SEED_EQUIPMENT, 'Home')).toBe(true)
  })

  it('searches by muscle label as well as name', () => {
    const hits = filterExercises(SEED_EXERCISES, { equipment: SEED_EQUIPMENT, profile: 'Home', query: 'hamstrings' })
    expect(hits.map((e) => e.name)).toContain('Kettlebell swing')
    expect(hits.every((e) => [...e.primary_muscles, ...e.secondary_muscles].includes('hamstrings'))).toBe(true)
  })

  it('adding a second 5 kg dumbbell unlocks dumbbell-pair exercises', () => {
    const more: Equipment[] = SEED_EQUIPMENT.map((e) => (e.type === 'dumbbell' && e.profile === 'Home' ? { ...e, quantity: 2 } : e))
    expect(isAvailable(byKey('Dumbbell bench press'), more, 'Home')).toBe(true)
  })
})

describe('playlist helpers', () => {
  it('moveItem swaps neighbours and ignores out-of-range moves', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
  })

  it('turns a Tabata draft into a rotating Tabata block of TIME slots', () => {
    const swing = SEED_EXERCISES[0]
    const r = draftToRoutine({ routineId: null, name: ' Finisher ', method: 'TABATA', rounds: 8, slots: [{ exerciseId: swing.id, mode: 'REPS' }, { exerciseId: SEED_EXERCISES[1].id, mode: 'REPS' }] })
    const b = r.definition.blocks[0]
    expect(r.name).toBe('Finisher')
    expect(b.method).toBe('TABATA')
    expect(b.tabata).toMatchObject({ workS: 20, restS: 10, rounds: 8, cycle: 'ROTATE' })
    expect(b.slots.every((s) => s.mode === 'TIME')).toBe(true)
  })

  it('reports primary-muscle coverage for a routine', () => {
    const byId = new Map<string, Exercise>(SEED_EXERCISES.map((e) => [e.id, e]))
    expect(routineCoverage(SEED_ROUTINES[0], byId)).toEqual(expect.arrayContaining(['glutes', 'quads', 'lats', 'front_delts']))
  })
})

describe('dates (display dd/mm/yyyy, storage ISO)', () => {
  it('formats and parses UK dates', () => {
    const iso = new Date(2026, 11, 7, 9, 5).toISOString()
    expect(formatDate(iso)).toBe('07/12/2026')
    expect(formatDateTime(iso)).toBe('07/12/2026 09:05')
    expect(parseUkDate('07/12/2026 09:05')).toBe(iso)
    expect(parseUkDate('31/02/2026')).toBeNull()
    expect(formatDate('not a date')).toBe('')
  })

  it('parses kg with comma or dot decimals and rejects nonsense', () => {
    expect(parseKg('12,5')).toBe(12.5)
    expect(parseKg('16')).toBe(16)
    expect(parseKg('-1')).toBeNull()
    expect(parseKg('abc')).toBeNull()
  })
})

describe('local store', () => {
  let d: WorkoutDB
  beforeEach(async () => {
    d = new WorkoutDB(`test-${Math.random()}`)
    await d.open()
  })

  it('seeds once and does not queue seed rows for sync', async () => {
    expect(await seedIfEmpty(d)).toBe(true)
    expect(await seedIfEmpty(d)).toBe(false)
    expect(await d.exercises.count()).toBe(SEED_EXERCISES.length)
    expect(await d.outbox.count()).toBe(0)
  })

  it('save stamps updated_at and queues each record once, even when edited twice', async () => {
    const r = await save<Equipment>('equipment', { id: '', profile: 'Home', type: 'kettlebell', name: 'KB 16', weight_kg: 16, quantity: 1 } as Equipment, d)
    expect(r.id).toMatch(UUID)
    expect(r.updated_at > SEED_TIMESTAMP).toBe(true)
    await save<Equipment>('equipment', { ...r, weight_kg: 16.5 }, d)
    expect(await d.outbox.count()).toBe(1)
    expect((await d.equipment.get(r.id))?.weight_kg).toBe(16.5)
  })

  it('soft delete keeps the row, flags it and queues it', async () => {
    await seedIfEmpty(d)
    const id = SEED_ROUTINES[0].id
    await softDelete('routines', id, d)
    const row = await d.routines.get(id)
    expect(row?.deleted).toBe(true)
    expect(await d.outbox.where('[table+id]').equals(['routines', id]).count()).toBe(1)
  })
})

describe('custom exercises', async () => {
  const { blankForm, cycleMuscle, formFromExercise, formToRecord, validate } = await import('../domain/exerciseForm')
  const halo = SEED_EXERCISES.find((e) => e.name === 'Kettlebell halo')!

  it('tapping a muscle cycles primary → secondary → cleared', () => {
    let f = blankForm()
    f = cycleMuscle(f, 'obliques')
    expect(f.primary).toEqual(['obliques'])
    f = cycleMuscle(f, 'obliques')
    expect(f).toMatchObject({ primary: [], secondary: ['obliques'] })
    f = cycleMuscle(f, 'obliques')
    expect(f).toMatchObject({ primary: [], secondary: [] })
  })

  it('a variation copies the original and lists it as a substitute', () => {
    const f = formFromExercise(halo, true)
    expect(f.name).toBe('Kettlebell halo (variation)')
    expect(f.primary).toEqual(halo.primary_muscles)
    expect(f.substitutes[0]).toBe(halo.id)
    expect(f.track_1rm).toBe(false)
  })

  it('requires a unique name and at least one primary muscle', () => {
    expect(validate(blankForm(), SEED_EXERCISES)).toHaveLength(2)
    const dup = { ...formFromExercise(halo, true), name: 'kettlebell HALO' }
    expect(validate(dup, SEED_EXERCISES)).toContain('An exercise with this name already exists.')
    const ok = { ...formFromExercise(halo, true), name: 'Kettlebell halo with twist', primary: [...halo.primary_muscles, 'obliques' as const] }
    expect(validate(ok, SEED_EXERCISES)).toEqual([])
    // Editing an exercise may keep its own name.
    expect(validate(formFromExercise(halo), SEED_EXERCISES, halo.id)).toEqual([])
  })

  it('saves a custom exercise that then shows in the home library', async () => {
    const d = new WorkoutDB(`test-${Math.random()}`)
    await seedIfEmpty(d)
    const f = { ...formFromExercise(halo, true), name: 'Kettlebell halo with twist', primary: [...halo.primary_muscles, 'obliques' as const] }
    const rec = await save<Exercise>('exercises', formToRecord(f, 'custom-1') as Exercise, d)
    const lib = filterExercises(await d.exercises.toArray(), { equipment: SEED_EQUIPMENT, profile: 'Home', query: 'with twist' })
    expect(lib.map((e) => e.id)).toEqual([rec.id])
    expect(rec.substitutes).toEqual([halo.id])
    expect(await d.outbox.count()).toBe(1)
  })
})

describe('combined exercises', async () => {
  const { combine, combinedName } = await import('../domain/exerciseForm')
  const find = (n: string) => SEED_EXERCISES.find((e) => e.name === n)!

  it('merges goblet squat + press into one compound move', () => {
    const f = combine(find('Kettlebell goblet squat'), find('Kettlebell press'))
    expect(f.name).toBe('Kettlebell goblet squat to press')
    expect(f.primary).toEqual(['quads', 'glutes', 'front_delts', 'triceps'])
    expect(f.secondary).not.toContain('quads')
    expect(f.track_1rm).toBe(false)
    expect(f.components).toEqual([find('Kettlebell goblet squat').id, find('Kettlebell press').id])
    expect(f.equipment_type).toBe('kettlebell')
  })

  it('merges halo + Russian twist with obliques as primary', () => {
    const f = combine(find('Kettlebell halo'), find('Kettlebell Russian twist'))
    expect(f.name).toBe('Kettlebell halo to Russian twist')
    expect(f.primary).toEqual(expect.arrayContaining(['front_delts', 'side_delts', 'obliques', 'abs']))
    // abs is secondary on the halo but primary on the twist: primary wins, no duplicates.
    expect(f.secondary).not.toContain('abs')
  })

  it('a bodyweight part takes the loaded part’s equipment, and two-handed wins', () => {
    const f = combine(find('Push-up'), find('Dumbbell row'))
    expect(f.equipment_type).toBe('dumbbell')
    expect(combine(find('Kettlebell swing'), find('Double kettlebell front squat')).implements).toBe(2)
  })

  it('names unrelated exercises in full', () => {
    expect(combinedName('Push-up', 'Plank')).toBe('Push-up to Plank')
  })

  it('an app update adds new seed exercises to an existing device without touching edits', async () => {
    const d = new WorkoutDB(`test-${Math.random()}`)
    await seedIfEmpty(d)
    const twist = find('Kettlebell Russian twist')
    await d.exercises.delete(twist.id) // simulate a device seeded before the twist existed
    const swing = find('Kettlebell swing')
    await d.exercises.put({ ...swing, form_cues: 'my own cue', updated_at: '2026-12-01T00:00:00.000Z' })
    expect(await seedIfEmpty(d)).toBe(true)
    expect(await d.exercises.get(twist.id)).toBeTruthy()
    expect((await d.exercises.get(swing.id))?.form_cues).toBe('my own cue')
  })
})
