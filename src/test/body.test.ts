import { describe, expect, it } from 'vitest'
import { WorkoutDB } from '../data/db'
import { save, seedIfEmpty } from '../data/repo'
import { bmi, bmiCategory, GUIDES, lastValues, latestWithChange, parseMeasure, series, waistToHeight, waistToHeightLabel } from '../domain/body'
import { BODY_SITES, type BodyEntry } from '../domain/types'
import { syncOnce } from '../sync/engine'
import { FakeSheets } from '../sync/fakeSheets'
import { fromRow, specFor, toRow } from '../sync/schema'

let n = 0
const entry = (day: number, o: Partial<BodyEntry> = {}): BodyEntry => ({
  id: `b${++n}`, date: new Date(2026, 11, day, 7).toISOString(), weight_kg: null, height_cm: 178, notes: '', device: 'Phone', updated_at: '', deleted: false, ...o,
})

describe('BMI and waist-to-height', () => {
  it('computes BMI to one decimal and its WHO category', () => {
    expect(bmi(80, 178)).toBe(25.2)
    expect(bmi(70, 180)).toBe(21.6)
    expect(bmi(null, 178)).toBeNull()
    expect(bmi(80, null)).toBeNull()
    expect(bmiCategory(18.4)?.band).toBe('under')
    expect(bmiCategory(24.9)?.band).toBe('healthy')
    expect(bmiCategory(25)?.band).toBe('over')
    expect(bmiCategory(30)?.label).toBe('Obese')
  })

  it('waist-to-height ratio with the NICE 0.5 line', () => {
    expect(waistToHeight(88, 178)).toBe(0.49)
    expect(waistToHeightLabel(0.49)).toBe('Healthy (under 0.5)')
    expect(waistToHeightLabel(0.55)).toContain('Increased')
    expect(waistToHeightLabel(0.62)).toContain('High')
  })
})

describe('body history', () => {
  const entries = [
    entry(1, { weight_kg: 84, waist_cm: 92, chest_cm: 104 }),
    entry(8, { weight_kg: 83.2 }),
    entry(15, { weight_kg: 82.6, waist_cm: 90.5, arm_l_cm: 36.5 }),
    entry(20, { weight_kg: 70, deleted: true }),
  ]

  it('latest value with change since previous and since first reading', () => {
    expect(latestWithChange(entries, 'weight_kg')).toMatchObject({ value: 82.6, sincePrevious: -0.6, sinceFirst: -1.4, count: 3 })
    expect(latestWithChange(entries, 'waist_cm')).toMatchObject({ value: 90.5, sincePrevious: -1.5, sinceFirst: -1.5 })
    expect(latestWithChange(entries, 'arm_l_cm')).toMatchObject({ value: 36.5, sincePrevious: null, sinceFirst: null })
    expect(latestWithChange(entries, 'calf_l_cm')).toBeNull()
    expect(latestWithChange(entries, 'bmi')?.value).toBe(26.1)
  })

  it('series skips entries without that measurement; last values fill the form', () => {
    expect(series(entries, 'waist_cm').map((p) => p.v)).toEqual([92, 90.5])
    expect(lastValues(entries)).toMatchObject({ weight_kg: 82.6, waist_cm: 90.5, chest_cm: 104, arm_l_cm: 36.5 })
  })

  it('parses typed measurements', () => {
    expect(parseMeasure('82,4', 20, 400)).toBe(82.4)
    expect(parseMeasure('  ', 20, 400)).toBeNull()
    expect(parseMeasure('abc', 20, 400)).toBeUndefined()
    expect(parseMeasure('5', 20, 400)).toBeUndefined()
  })

  it('every measurement site has a guide with a line on the figure', () => {
    expect(GUIDES.map((g) => g.site).sort()).toEqual([...BODY_SITES].sort())
    for (const g of GUIDES) {
      expect(g.where.length).toBeGreaterThan(10)
      expect(g.line.x2).toBeGreaterThan(g.line.x1)
    }
    // Front view: the person's left side is on the viewer's right.
    const left = GUIDES.find((g) => g.site === 'arm_l_cm')!
    const right = GUIDES.find((g) => g.site === 'arm_r_cm')!
    expect(left.line.x1).toBeGreaterThan(75)
    expect(right.line.x2).toBeLessThan(75)
  })
})

describe('Body tab in the Sheet', () => {
  it('round-trips an entry, and an older Sheet gets the Body tab added', async () => {
    const spec = specFor('body')
    const e = entry(3, { weight_kg: 82.4, waist_cm: 90, bmi: 26 })
    const dec = fromRow(spec, toRow(spec, e as never))
    expect(dec.ok && dec.record).toMatchObject({ weight_kg: 82.4, waist_cm: 90, height_cm: 178, chest_cm: null, date: e.date })

    const fake = new FakeSheets()
    const A = new WorkoutDB(`body-${Math.random()}`)
    await seedIfEmpty(A)
    const { spreadsheetId } = await syncOnce({ db: A, api: fake.client() })
    fake.spreadsheets.get(spreadsheetId)!.delete('Body')
    await A.kv.put({ key: 'sheetSchema', value: 2 })
    await save<BodyEntry>('body', { ...e, id: '' }, A)
    await syncOnce({ db: A, api: fake.client() })
    expect(fake.rows(spreadsheetId, 'Body')).toHaveLength(1)
    expect(fake.tab(spreadsheetId, 'Body')[0]).toContain('waist_cm')
  })
})
