import { nowIso } from '../domain/dates'
import { newId } from '../domain/ids'
import type { Equipment, Exercise, Routine, SyncFields, TableName } from '../domain/types'
import type { Table } from 'dexie'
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
 * Adds any seed rows this device doesn't have yet (first run, or new seed exercises in an app update).
 * Rows the user has edited or removed are never touched, since they already exist by id.
 * Seed rows are NOT queued: they reach the Sheet only when the app creates the Sheet (milestone 2).
 * Deterministic ids + an old timestamp mean a second device's seed merges with the Sheet's rows.
 */
export async function seedIfEmpty(d: WorkoutDB = db): Promise<boolean> {
  let added = 0
  await d.transaction('rw', [d.equipment, d.exercises, d.routines, d.kv], async () => {
    const firstRun = !(await d.kv.get('seeded'))
    const addMissing = async <T extends { id: string }>(table: Table<T, string>, rows: T[]) => {
      const have = new Set(await table.bulkGet(rows.map((r) => r.id)).then((xs) => xs.filter(Boolean).map((x) => x!.id)))
      const missing = rows.filter((r) => !have.has(r.id))
      if (missing.length) await table.bulkPut(missing)
      added += missing.length
    }
    await addMissing(d.exercises, SEED_EXERCISES)
    // Kit and routines are only seeded on the very first run, so removed kit doesn't come back.
    if (firstRun) {
      await addMissing(d.equipment, SEED_EQUIPMENT)
      await addMissing(d.routines, SEED_ROUTINES)
      await d.kv.put({ key: 'seeded', value: nowIso() })
    }
  })
  return added > 0
}

export const live = {
  exercises: (d: WorkoutDB = db) => d.exercises.filter((e) => !e.deleted).sortBy('name') as Promise<Exercise[]>,
  equipment: (d: WorkoutDB = db) => d.equipment.filter((e) => !e.deleted).toArray() as Promise<Equipment[]>,
  routines: (d: WorkoutDB = db) => d.routines.filter((r) => !r.deleted).sortBy('name') as Promise<Routine[]>,
}
