import { beforeEach, describe, expect, it } from 'vitest'
import { WorkoutDB } from '../data/db'
import { save, seedIfEmpty, softDelete } from '../data/repo'
import { SEED_EXERCISES, SEED_ROUTINES } from '../data/seed'
import type { SetLog } from '../domain/types'
import { OfflineError } from '../sync/api'
import { SyncDeferred, syncGate, syncOnce } from '../sync/engine'
import { FakeSheets } from '../sync/fakeSheets'
import { fromRow, isoToSerial, serialToIso, specFor, toRow } from '../sync/schema'

const tick = () => new Promise((r) => setTimeout(r, 5))

async function device(name: string) {
  const d = new WorkoutDB(`${name}-${Math.random()}`)
  await seedIfEmpty(d)
  return d
}

function setRecord(overrides: Partial<SetLog> = {}): SetLog {
  return {
    id: '',
    session_id: 'session-1',
    date: new Date(2026, 11, 7, 18, 30).toISOString(),
    exercise_id: SEED_EXERCISES[0].id,
    exercise_name: SEED_EXERCISES[0].name,
    block_index: 0,
    method: 'INTERVAL',
    round: 1,
    set_number: 1,
    mode: 'REPS',
    planned_reps_min: 15,
    planned_reps: 20,
    actual_reps: 18,
    weight_kg: 12,
    duration_s: 41,
    rpe: null,
    feel: 'OK',
    notes: '',
    device: 'phone',
    updated_at: '',
    deleted: false,
    ...overrides,
  }
}

const setsTab = (fake: FakeSheets, id: string) => fake.rows(id, 'Sets')
const col = (name: string) => specFor('sets').columns.findIndex((c) => c.name === name)

describe('two-device sync through the Sheet', () => {
  let fake: FakeSheets
  let A: WorkoutDB, B: WorkoutDB
  let apiA: ReturnType<FakeSheets['client']>, apiB: ReturnType<FakeSheets['client']>

  beforeEach(async () => {
    fake = new FakeSheets()
    apiA = fake.client()
    apiB = fake.client()
    A = await device('phone')
    B = await device('tablet')
    syncGate.timerActive = false
  })

  it('first device creates the Sheet and writes the seed once; second device finds it and adds nothing', async () => {
    const ra = await syncOnce({ db: A, api: apiA })
    expect(ra.created).toBe(true)
    expect(fake.rows(ra.spreadsheetId, 'Exercises')).toHaveLength(SEED_EXERCISES.length)
    expect(fake.rows(ra.spreadsheetId, 'Routines')).toHaveLength(SEED_ROUTINES.length)
    expect(await A.outbox.count()).toBe(0)

    fake.calls = []
    const rb = await syncOnce({ db: B, api: apiB })
    expect(rb.created).toBe(false)
    expect(rb.spreadsheetId).toBe(ra.spreadsheetId)
    expect(fake.calls).not.toContain('append')
    expect(fake.calls).not.toContain('create')
    expect(fake.rows(ra.spreadsheetId, 'Exercises')).toHaveLength(SEED_EXERCISES.length)
  })

  it('PROOF: log on A offline, go online, open B — the set appears once, no duplicates', async () => {
    const { spreadsheetId } = await syncOnce({ db: A, api: apiA })
    await syncOnce({ db: B, api: apiB })

    apiA.online = false
    const logged = await save<SetLog>('sets', setRecord(), A)
    await expect(syncOnce({ db: A, api: apiA })).rejects.toBeInstanceOf(OfflineError)
    expect(await A.outbox.count()).toBe(1) // queued, not lost

    apiA.online = true
    await syncOnce({ db: A, api: apiA })
    await syncOnce({ db: A, api: apiA }) // a repeated sync must not duplicate
    await syncOnce({ db: B, api: apiB })

    expect(setsTab(fake, spreadsheetId)).toHaveLength(1)
    const onB = await B.sets.get(logged.id)
    expect(onB).toMatchObject({ weight_kg: 12, actual_reps: 18, feel: 'OK' })
    expect(await A.outbox.count()).toBe(0)
    expect(await B.outbox.count()).toBe(0)
  })

  it('a retried push after a lost response updates the row instead of appending a duplicate', async () => {
    const { spreadsheetId } = await syncOnce({ db: A, api: apiA })
    await save<SetLog>('sets', setRecord(), A)
    apiA.loseNextAppendResponse = true
    await expect(syncOnce({ db: A, api: apiA })).rejects.toBeInstanceOf(OfflineError)
    expect(setsTab(fake, spreadsheetId)).toHaveLength(1) // the write landed
    await syncOnce({ db: A, api: apiA })
    expect(setsTab(fake, spreadsheetId)).toHaveLength(1)
    expect(await A.outbox.count()).toBe(0)
  })

  it('last write wins per record across devices', async () => {
    const { spreadsheetId } = await syncOnce({ db: A, api: apiA })
    const s = await save<SetLog>('sets', setRecord(), A)
    await syncOnce({ db: A, api: apiA })
    await syncOnce({ db: B, api: apiB })

    await save<SetLog>('sets', { ...s, weight_kg: 16 }, A) // older edit
    await tick()
    await save<SetLog>('sets', { ...(await B.sets.get(s.id))!, weight_kg: 18 }, B) // newer edit

    await syncOnce({ db: A, api: apiA }) // A pushes 16
    await syncOnce({ db: B, api: apiB }) // B sees 16 is older, keeps and pushes 18
    await syncOnce({ db: A, api: apiA }) // A takes 18

    expect((await A.sets.get(s.id))?.weight_kg).toBe(18)
    expect((await B.sets.get(s.id))?.weight_kg).toBe(18)
    expect(setsTab(fake, spreadsheetId)[0][col('weight_kg')]).toBe(18)
    expect(setsTab(fake, spreadsheetId)).toHaveLength(1)
  })

  it('a hand edit in the Sheet (without touching updated_at) is picked up by both devices', async () => {
    const { spreadsheetId } = await syncOnce({ db: A, api: apiA })
    const s = await save<SetLog>('sets', setRecord({ weight_kg: 12 }), A)
    await syncOnce({ db: A, api: apiA })
    await syncOnce({ db: B, api: apiB })

    setsTab(fake, spreadsheetId)[0][col('weight_kg')] = 14 // Mario fixes the weight in the Sheet
    await tick()
    const r = await syncOnce({ db: A, api: apiA })
    expect(r.handEdits).toBe(1)
    expect((await A.sets.get(s.id))?.weight_kg).toBe(14)
    await syncOnce({ db: B, api: apiB })
    expect((await B.sets.get(s.id))?.weight_kg).toBe(14)
    // A stamped a fresh updated_at into the Sheet so LWW stays consistent.
    expect(setsTab(fake, spreadsheetId)[0][col('updated_at')]).toBe((await A.sets.get(s.id))?.updated_at)
  })

  it('soft deletes travel as deleted = TRUE and are not re-sent', async () => {
    const { spreadsheetId } = await syncOnce({ db: A, api: apiA })
    await syncOnce({ db: B, api: apiB })
    const id = SEED_ROUTINES[0].id
    await softDelete('routines', id, A)
    await syncOnce({ db: A, api: apiA })
    const routines = fake.rows(spreadsheetId, 'Routines')
    expect(routines).toHaveLength(SEED_ROUTINES.length)
    expect(routines.find((r) => r[0] === id)?.[4]).toBe(true)
    await syncOnce({ db: B, api: apiB })
    expect((await B.routines.get(id))?.deleted).toBe(true)
    expect(await B.outbox.count()).toBe(0)
  })

  it('an edit made while a push is running is not lost', async () => {
    await syncOnce({ db: A, api: apiA })
    const s = await save<SetLog>('sets', setRecord(), A)
    const original = apiA.appendValues
    apiA.appendValues = async (...args) => {
      await original.apply(apiA, args)
      await save<SetLog>('sets', { ...s, notes: 'edited mid-push' }, A)
    }
    await syncOnce({ db: A, api: apiA })
    expect(await A.outbox.count()).toBe(1) // still queued for the next push
    apiA.appendValues = original
    await syncOnce({ db: A, api: apiA })
    await syncOnce({ db: B, api: apiB })
    expect((await B.sets.get(s.id))?.notes).toBe('edited mid-push')
  })

  it('a broken hand edit (invalid JSON) is reported and repaired from the device copy', async () => {
    const { spreadsheetId } = await syncOnce({ db: A, api: apiA })
    fake.rows(spreadsheetId, 'Routines')[0][2] = '{not json'
    const r = await syncOnce({ db: A, api: apiA })
    expect(r.skipped).toEqual([expect.objectContaining({ tab: 'Routines', reason: expect.stringContaining('JSON') })])
    expect(() => JSON.parse(String(fake.rows(spreadsheetId, 'Routines')[0][2]))).not.toThrow()
  })

  it('never touches the network while a timer is running', async () => {
    syncGate.timerActive = true
    await save<SetLog>('sets', setRecord(), A)
    await expect(syncOnce({ db: A, api: apiA })).rejects.toBeInstanceOf(SyncDeferred)
    expect(fake.calls).toEqual([])
    syncGate.timerActive = false
  })

  it('custom exercises and playlists made before connecting are uploaded on first sync', async () => {
    await save('routines', { id: '', name: 'My playlist', definition: { blocks: [] } } as never, A)
    const { spreadsheetId } = await syncOnce({ db: A, api: apiA })
    expect(fake.rows(spreadsheetId, 'Routines').map((r) => r[1])).toContain('My playlist')
  })
})

describe('Sheet row format', () => {
  it('stores dates as real Sheet dates and reads them back', () => {
    const iso = new Date(2026, 11, 7, 18, 30).toISOString()
    const serial = isoToSerial(iso)
    expect(Math.floor(serial)).toBe(46363) // 07/12/2026 in Sheets
    expect(serialToIso(serial)).toBe(iso)
  })

  it('round-trips a set and accepts friendly hand-typed values', () => {
    const spec = specFor('sets')
    const rec = { ...setRecord({ id: 'x1', updated_at: '2026-12-07T18:31:00.000Z' }) }
    const back = fromRow(spec, toRow(spec, rec as never))
    expect(back.ok && back.record).toMatchObject({ id: 'x1', weight_kg: 12, rpe: null, date: rec.date, deleted: false })

    const row = toRow(spec, rec as never)
    row[col('weight_kg')] = '12,5' // typed with a comma
    row[col('date')] = '07/12/2026 18:30' // typed as text
    row[col('deleted')] = 'TRUE'
    const typed = fromRow(spec, row)
    expect(typed.ok && typed.record).toMatchObject({ weight_kg: 12.5, date: rec.date, deleted: true })
  })

  it('reads muscle lists typed by hand', () => {
    const spec = specFor('exercises')
    const row = toRow(spec, SEED_EXERCISES[0] as never)
    row[3] = 'Glutes, upper back, nonsense'
    const dec = fromRow(spec, row)
    expect(dec.ok && dec.record.primary_muscles).toEqual(['glutes', 'upper_back'])
  })
})
