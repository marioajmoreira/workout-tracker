import { OfflineError, type SheetsApi } from './api'
import { SPECS, type Row } from './schema'

/** In-memory stand-in for one Google account's Drive + Sheets. Used by tests (and could back a demo mode). */
export class FakeSheets {
  spreadsheets = new Map<string, Map<string, Row[]>>()
  calls: string[] = []
  private n = 0

  tab(id: string, tab: string): Row[] {
    return this.spreadsheets.get(id)!.get(tab)!
  }
  /** Data rows only (no header). */
  rows(id: string, tab: string): Row[] {
    return this.tab(id, tab).slice(1)
  }

  /** A per-device client. `online` and `loseNextAppendResponse` simulate network trouble on that device. */
  client(): SheetsApi & { online: boolean; loseNextAppendResponse: boolean } {
    const self = this
    const api = {
      online: true,
      loseNextAppendResponse: false,
      guard(name: string) {
        if (!api.online) throw new OfflineError('offline')
        self.calls.push(name)
      },
      async findSpreadsheet() {
        api.guard('find')
        return [...self.spreadsheets.keys()][0] ?? null
      },
      async createSpreadsheet() {
        api.guard('create')
        const id = `sheet-${++self.n}`
        self.spreadsheets.set(id, new Map(SPECS.map((s) => [s.tab, [s.columns.map((c) => c.name)]])))
        return id
      },
      async ensureTabs(id: string) {
        api.guard('ensureTabs')
        const book = self.spreadsheets.get(id)!
        const added: string[] = []
        for (const spec of SPECS)
          if (!book.has(spec.tab)) {
            book.set(spec.tab, [spec.columns.map((c) => c.name)])
            added.push(spec.tab)
          }
        return added
      },
      async getValues(id: string, ranges: string[]) {
        api.guard('get')
        return ranges.map((r) => readRange(self.spreadsheets.get(id)!, r))
      },
      async updateValues(id: string, data: { range: string; values: Row[] }[]) {
        api.guard('update')
        for (const d of data) writeRange(self.spreadsheets.get(id)!, d.range, d.values)
      },
      async appendValues(id: string, tab: string, rows: Row[]) {
        api.guard('append')
        self.tab(id, tab).push(...rows.map((r) => [...r]))
        if (api.loseNextAppendResponse) {
          api.loseNextAppendResponse = false
          throw new OfflineError('connection dropped after the write landed')
        }
      },
    }
    return api
  }
}

function parse(range: string) {
  const [tab, ref] = range.split('!')
  const m = ref.match(/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/)!
  const col = (s: string) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
  return { tab, c1: col(m[1]) - 1, r1: m[2] ? +m[2] - 1 : 0, c2: col(m[3] ?? m[1]) - 1, r2: m[4] ? +m[4] - 1 : Infinity }
}

function readRange(book: Map<string, Row[]>, range: string): Row[] {
  const { tab, c1, r1, c2, r2 } = parse(range)
  const rows = book.get(tab) ?? []
  return rows.slice(r1, r2 === Infinity ? undefined : r2 + 1).map((row) => {
    const out = row.slice(c1, c2 + 1)
    while (out.length && (out[out.length - 1] === '' || out[out.length - 1] === undefined)) out.pop() // like the real API
    return out
  })
}

function writeRange(book: Map<string, Row[]>, range: string, values: Row[]) {
  const { tab, c1, r1 } = parse(range)
  const rows = book.get(tab)!
  values.forEach((v, i) => {
    const row = (rows[r1 + i] ??= [])
    v.forEach((cell, j) => (row[c1 + j] = cell))
  })
}
