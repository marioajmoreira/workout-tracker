import { colLetter, SPECS, type Row, type TableSpec } from './schema'

export interface ValueRange {
  range: string
  values: Row[]
}

/** The only Google calls the sync engine makes. Real implementation below; an in-memory fake lives in fakeSheets.ts. */
export interface SheetsApi {
  /** Spreadsheet created by this app (drive.file only sees those), or null. */
  findSpreadsheet(): Promise<string | null>
  /** Creates "Workout Tracker" with all tabs, headers and date formats. Returns its id. */
  createSpreadsheet(): Promise<string>
  getValues(spreadsheetId: string, ranges: string[]): Promise<Row[][]>
  updateValues(spreadsheetId: string, data: ValueRange[]): Promise<void>
  appendValues(spreadsheetId: string, tab: string, rows: Row[]): Promise<void>
  /** Adds any tabs a newer app version needs (with header row and formats). Returns the tabs added. */
  ensureTabs(spreadsheetId: string): Promise<string[]>
}

export class AuthError extends Error {}
export class OfflineError extends Error {}

const APP_PROPERTY = { key: 'workoutTracker', value: 'v1' }
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE = 'https://www.googleapis.com/drive/v3/files'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** fetch with exponential backoff on rate limits / server errors / network drops. */
export async function fetchWithBackoff(url: string, init: RequestInit, opts: { tries?: number; baseMs?: number } = {}): Promise<Response> {
  const tries = opts.tries ?? 5
  const base = opts.baseMs ?? 500
  let lastErr: unknown
  for (let attempt = 0; attempt < tries; attempt++) {
    if (attempt > 0) await sleep(base * 2 ** (attempt - 1) + Math.random() * base)
    let res: Response
    try {
      res = await fetch(url, init)
    } catch (e) {
      lastErr = new OfflineError(String(e))
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw lastErr
      continue
    }
    if (res.status === 401) throw new AuthError('Google sign-in expired')
    if (res.status === 429 || res.status >= 500) {
      lastErr = new Error(`Google API ${res.status}`)
      continue
    }
    if (!res.ok) throw new Error(`Google API ${res.status}: ${(await res.text()).slice(0, 300)}`)
    return res
  }
  throw lastErr
}

function dateFormatRequests(spec: TableSpec, sheetId: number) {
  return spec.columns
    .map((col, ci) => ({ col, ci }))
    .filter(({ col }) => col.kind === 'date' || col.kind === 'date?')
    .map(({ ci }) => ({
      repeatCell: {
        range: { sheetId, startRowIndex: 1, startColumnIndex: ci, endColumnIndex: ci + 1 },
        cell: { userEnteredFormat: { numberFormat: { type: 'DATE_TIME', pattern: 'dd/mm/yyyy hh:mm' } } },
        fields: 'userEnteredFormat.numberFormat',
      },
    }))
}

function headerRequest(spec: TableSpec, sheetId: number) {
  return {
    updateCells: {
      start: { sheetId, rowIndex: 0, columnIndex: 0 },
      rows: [{ values: spec.columns.map((col) => ({ userEnteredValue: { stringValue: col.name }, userEnteredFormat: { textFormat: { bold: true } } })) }],
      fields: 'userEnteredValue,userEnteredFormat.textFormat.bold',
    },
  }
}

export function googleSheetsApi(getToken: () => Promise<string>): SheetsApi {
  const call = async (url: string, method = 'GET', body?: unknown) => {
    const token = await getToken()
    const res = await fetchWithBackoff(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    return res.status === 204 ? null : res.json()
  }

  return {
    async findSpreadsheet() {
      const q = `appProperties has { key='${APP_PROPERTY.key}' and value='${APP_PROPERTY.value}' } and trashed=false`
      const data = await call(`${DRIVE}?q=${encodeURIComponent(q)}&orderBy=createdTime&fields=files(id,name,createdTime)&spaces=drive`)
      return data?.files?.[0]?.id ?? null
    },

    async createSpreadsheet() {
      const created = await call(SHEETS, 'POST', {
        properties: { title: 'Workout Tracker', locale: 'en_GB', timeZone: 'Europe/London' },
        sheets: SPECS.map((spec, i) => ({
          properties: { sheetId: i + 1, title: spec.tab, gridProperties: { frozenRowCount: 1, columnCount: spec.columns.length } },
          data: [
            {
              startRow: 0,
              startColumn: 0,
              rowData: [{ values: spec.columns.map((col) => ({ userEnteredValue: { stringValue: col.name }, userEnteredFormat: { textFormat: { bold: true } } })) }],
            },
          ],
        })),
      })
      const id: string = created.spreadsheetId
      // Date columns display as dd/mm/yyyy hh:mm while staying real dates for sorting and pivots.
      const requests = SPECS.flatMap((spec, i) => dateFormatRequests(spec, i + 1))
      if (requests.length) await call(`${SHEETS}/${id}:batchUpdate`, 'POST', { requests })
      await call(`${DRIVE}/${id}?fields=id`, 'PATCH', { appProperties: { [APP_PROPERTY.key]: APP_PROPERTY.value } })
      return id
    },

    async ensureTabs(id) {
      const meta = await call(`${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`)
      const have = new Set<string>((meta.sheets ?? []).map((x: { properties: { title: string } }) => x.properties.title))
      const missing = SPECS.map((spec, i) => ({ spec, sheetId: 100 + i })).filter(({ spec }) => !have.has(spec.tab))
      if (!missing.length) return []
      await call(`${SHEETS}/${id}:batchUpdate`, 'POST', {
        requests: [
          ...missing.map(({ spec, sheetId }) => ({
            addSheet: { properties: { sheetId, title: spec.tab, gridProperties: { frozenRowCount: 1, columnCount: spec.columns.length } } },
          })),
          ...missing.flatMap(({ spec, sheetId }) => [headerRequest(spec, sheetId), ...dateFormatRequests(spec, sheetId)]),
        ],
      })
      return missing.map(({ spec }) => spec.tab)
    },

    async getValues(id, ranges) {
      const qs = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&')
      const data = await call(`${SHEETS}/${id}/values:batchGet?${qs}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&majorDimension=ROWS`)
      return (data.valueRanges ?? []).map((vr: { values?: Row[] }) => vr.values ?? [])
    },

    async updateValues(id, data) {
      if (!data.length) return
      await call(`${SHEETS}/${id}/values:batchUpdate`, 'POST', { valueInputOption: 'RAW', data })
    },

    async appendValues(id, tab, rows) {
      if (!rows.length) return
      const spec = SPECS.find((s) => s.tab === tab)!
      const range = encodeURIComponent(`${tab}!A1:${colLetter(spec.columns.length)}1`)
      await call(`${SHEETS}/${id}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, 'POST', { values: rows })
    },
  }
}
