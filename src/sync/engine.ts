import type { Table } from 'dexie'
import type { WorkoutDB } from '../data/db'
import { nowIso } from '../domain/dates'
import type { TableName } from '../domain/types'
import type { SheetsApi } from './api'
import { colLetter, fromRow, rowHash, SPECS, toRow, type Row, type TableSpec } from './schema'

export interface SyncDeps {
  db: WorkoutDB
  api: SheetsApi
  now?: () => string
}

export interface SyncReport {
  spreadsheetId: string
  created: boolean
  pulled: number // local rows changed by the pull
  pushed: number // rows written to the Sheet
  handEdits: number // Sheet edits made by hand that were picked up
  skipped: { tab: string; row: number; reason: string }[]
}

type AnyRec = Record<string, unknown> & { updated_at: string }

/** Set while a timer phase is running: sync must not touch the network then. */
export const syncGate = { timerActive: false }
export class SyncDeferred extends Error {}

const tableOf = (d: WorkoutDB, t: TableName) => d.table(t) as Table<AnyRec, string>
const keyOf = (spec: TableSpec, r: Record<string, unknown>) => String(r[spec.key])
const lastCol = (spec: TableSpec) => colLetter(spec.columns.length)

async function enqueue(d: WorkoutDB, table: TableName, id: string, now: string) {
  if (!(await d.outbox.where('[table+id]').equals([table, id]).first())) await d.outbox.add({ table, id, queued_at: now })
}

/** Finds the app's spreadsheet (second device) or creates it (first device). Cached on the device. */
/** Bump when a tab is added, so existing Sheets get the new tab on their next sync. */
export const SHEET_SCHEMA_VERSION = 3

export async function ensureSpreadsheet({ db: d, api }: SyncDeps): Promise<{ id: string; created: boolean }> {
  const cached = (await d.kv.get('spreadsheetId'))?.value as string | undefined
  if (cached) {
    if ((await d.kv.get('sheetSchema'))?.value !== SHEET_SCHEMA_VERSION) {
      await api.ensureTabs(cached)
      await d.kv.put({ key: 'sheetSchema', value: SHEET_SCHEMA_VERSION })
    }
    return { id: cached, created: false }
  }
  let id = await api.findSpreadsheet()
  let created = false
  if (!id) {
    id = await api.createSpreadsheet()
    created = true
  } else await api.ensureTabs(id)
  await d.kv.put({ key: 'spreadsheetId', value: id })
  await d.kv.put({ key: 'sheetSchema', value: SHEET_SCHEMA_VERSION })
  return { id, created }
}

/**
 * Pull: read every tab and merge into IndexedDB, last-write-wins on updated_at per id.
 * - A row whose content changed in the Sheet while its updated_at did not is a HAND EDIT: it wins,
 *   gets a fresh timestamp, and is queued so the Sheet (and the other device) see the new time.
 * - Local rows the Sheet doesn't have are queued (first sync seeds the Sheet this way).
 * - Rows that can't be read (no id, broken JSON) are skipped; a local copy, if any, is pushed over them.
 */
export async function pull(deps: SyncDeps, spreadsheetId: string, report: SyncReport) {
  const { db: d, api } = deps
  const now = deps.now ?? nowIso
  const ranges = SPECS.map((s) => `${s.tab}!A:${lastCol(s)}`)
  const values = await api.getValues(spreadsheetId, ranges)

  for (const [i, spec] of SPECS.entries()) {
    const rows = (values[i] ?? []).slice(1)
    const table = tableOf(d, spec.table)

    // Decode, and collapse accidental duplicate ids to the newest row.
    const sheet = new Map<string, AnyRec>()
    rows.forEach((row, r) => {
      if (!row.length || row.every((c) => c === '' || c === null || c === undefined)) return
      const dec = fromRow(spec, row)
      if (!dec.ok) {
        report.skipped.push({ tab: spec.tab, row: r + 2, reason: dec.reason })
        return
      }
      const rec = dec.record as AnyRec
      const k = keyOf(spec, rec)
      const prev = sheet.get(k)
      if (!prev || rec.updated_at > prev.updated_at) sheet.set(k, rec)
    })

    await d.transaction('rw', [table, d.outbox, d.rowMeta], async () => {
      for (const [k, rec] of sheet) {
        const local = await table.get(k)
        const meta = await d.rowMeta.get([spec.table, k])
        const hash = rowHash(spec, rec)
        const handEdited = !!meta && meta.hash !== hash && meta.updated_at === rec.updated_at

        if (!local) {
          await table.put(rec)
          report.pulled++
        } else if (handEdited) {
          await table.put({ ...rec, updated_at: now() })
          await enqueue(d, spec.table, k, now())
          report.pulled++
          report.handEdits++
        } else if (rec.updated_at > local.updated_at) {
          if (rowHash(spec, local) !== hash) report.pulled++
          await table.put(rec)
          await d.outbox.where('[table+id]').equals([spec.table, k]).delete()
        } else if (rec.updated_at < local.updated_at) {
          await enqueue(d, spec.table, k, now())
        }
        await d.rowMeta.put({ table: spec.table, id: k, hash, updated_at: rec.updated_at })
      }

      // Anything only this device has goes up on the next push.
      for (const local of await table.toArray()) {
        const k = keyOf(spec, local)
        if (!sheet.has(k) && !local.deleted) await enqueue(d, spec.table, k, now())
      }
    })
  }
}

/**
 * Push the outbox. Idempotent: the id column is re-read first, so a row that already exists
 * (including one whose append "failed" after it actually landed) is updated in place, never duplicated.
 */
export async function push(deps: SyncDeps, spreadsheetId: string, report: SyncReport) {
  const { db: d, api } = deps
  const entries = await d.outbox.toArray()
  if (!entries.length) return

  const specs = SPECS.filter((s) => entries.some((e) => e.table === s.table))
  const idCols = await api.getValues(spreadsheetId, specs.map((s) => `${s.tab}!A:A`))

  const updates: { range: string; values: Row[] }[] = []
  const appends = new Map<string, Row[]>()
  const pushed: { seq: number; spec: TableSpec; key: string; rec: AnyRec }[] = []

  for (const [i, spec] of specs.entries()) {
    const rowOf = new Map<string, number>()
    ;(idCols[i] ?? []).forEach((r, idx) => {
      const k = r[0]
      if (idx > 0 && k && !rowOf.has(String(k))) rowOf.set(String(k), idx + 1)
    })
    for (const e of entries.filter((x) => x.table === spec.table)) {
      const rec = await tableOf(d, spec.table).get(e.id)
      if (!rec) {
        await d.outbox.delete(e.seq!)
        continue
      }
      const values = toRow(spec, rec)
      const at = rowOf.get(e.id)
      if (at) updates.push({ range: `${spec.tab}!A${at}:${lastCol(spec)}${at}`, values: [values] })
      else appends.set(spec.tab, [...(appends.get(spec.tab) ?? []), values])
      pushed.push({ seq: e.seq!, spec, key: e.id, rec })
    }
  }

  await api.updateValues(spreadsheetId, updates)
  for (const [tab, rows] of appends) for (let i = 0; i < rows.length; i += 500) await api.appendValues(spreadsheetId, tab, rows.slice(i, i + 500))

  // Clear only entries whose record hasn't changed again while we were pushing.
  await d.transaction('rw', [d.outbox, d.rowMeta, ...SPECS.map((s) => d.table(s.table))], async () => {
    for (const p of pushed) {
      const current = await tableOf(d, p.spec.table).get(p.key)
      if (current && current.updated_at === p.rec.updated_at) await d.outbox.delete(p.seq)
      await d.rowMeta.put({ table: p.spec.table, id: p.key, hash: rowHash(p.spec, p.rec), updated_at: p.rec.updated_at })
    }
  })
  report.pushed += pushed.length
}

/** One full sync: find/create the Sheet, pull (merge), then push what's left. */
export async function syncOnce(deps: SyncDeps): Promise<SyncReport> {
  if (syncGate.timerActive) throw new SyncDeferred('A timer is running')
  const { id, created } = await ensureSpreadsheet(deps)
  const report: SyncReport = { spreadsheetId: id, created, pulled: 0, pushed: 0, handEdits: 0, skipped: [] }
  await pull(deps, id, report)
  await push(deps, id, report)
  await deps.db.kv.put({ key: 'lastSync', value: (deps.now ?? nowIso)() })
  return report
}
