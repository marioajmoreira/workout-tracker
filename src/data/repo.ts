import { nowIso } from '../domain/dates'
import { newId } from '../domain/ids'
import type { Equipment, Exercise, Routine, SyncFields, TableName } from '../domain/types'
import { db, type WorkoutDB } from './db'
import { SEED_EQUIPMENT, SEED_EXERCISES, SEED_ROUTINES } from './seed'

type SyncTable = Exclude<TableName, 'settings'>

/** Queue a record for the next push. One outbox entry per record; the push reads current state. */
async function enqueue(d: WorkoutDB, table: TableName, id: string) {
  const existing = await d.outbox.where('[table+id]').equals([table, id]).first()
  if (!existing) await d.outbox.add({ table, id, queued_at: nowIso() })
}

/** Insert or update a synced record: stamps updated_at and queues it, in one transaction. */
export async function save<T extends SyncFields>(table: SyncTable, record: Omit<T, 'updated_at'> & Partial<SyncFields>, d: WorkoutDB = db): Promise<T> {
  const full = { ...record, id: record.id || newId(), deleted: record.deleted ?? false, updated_at: nowIso() } as unknown as T
  await d.transaction('rw', d.table(table), d.outbox, async () => {
    await d.table(table).put(full)
    await enqueue(d, table, full.id)
  })
  return full
}

/** Soft delete: the row stays (in IndexedDB and the Sheet) with deleted = TRUE. */
export async function softDelete(table: SyncTable, id: string, d: WorkoutDB = db) {
  await d.transaction('rw', d.table(table), d.outbox, async () => {
    const rec = await d.table(table).get(id)
    if (!rec) return
    await d.table(table).put({ ...rec, deleted: true, updated_at: nowIso() })
    await enqueue(d, table, id)
  })
}

export async function setSetting(key: string, value: string, d: WorkoutDB = db) {
  await d.transaction('rw', d.settings, d.outbox, async () => {
    await d.settings.put({ key, value, updated_at: nowIso() })
    await enqueue(d, 'settings', key)
  })
}

/**
 * Seeds the local store once. Seed rows are NOT queued: they reach the Sheet only when the app
 * creates the Sheet (milestone 2). Deterministic ids + an old timestamp mean a second device's
 * seed merges with the Sheet's rows instead of duplicating them.
 */
export async function seedIfEmpty(d: WorkoutDB = db) {
  const done = await d.kv.get('seeded')
  if (done) return false
  await d.transaction('rw', [d.equipment, d.exercises, d.routines, d.kv], async () => {
    await d.equipment.bulkPut(SEED_EQUIPMENT)
    await d.exercises.bulkPut(SEED_EXERCISES)
    await d.routines.bulkPut(SEED_ROUTINES)
    await d.kv.put({ key: 'seeded', value: nowIso() })
  })
  return true
}

export const live = {
  exercises: (d: WorkoutDB = db) => d.exercises.filter((e) => !e.deleted).sortBy('name') as Promise<Exercise[]>,
  equipment: (d: WorkoutDB = db) => d.equipment.filter((e) => !e.deleted).toArray() as Promise<Equipment[]>,
  routines: (d: WorkoutDB = db) => d.routines.filter((r) => !r.deleted).sortBy('name') as Promise<Routine[]>,
}
