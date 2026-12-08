import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../data/db'
import { save, setSetting, softDelete } from '../data/repo'
import {
  bmi, bmiCategory, GENERAL_TIPS, guideFor, GUIDES, lastValues, latestWithChange, parseMeasure, series, siteLabel, waistToHeight, waistToHeightLabel,
  type BodyMetric, type SiteGuide,
} from '../domain/body'
import { formatDate, formatDateTime, parseUkDate } from '../domain/dates'
import { BODY_SITES, type BodyEntry, type BodySite } from '../domain/types'
import { BodyMap, NEUTRAL } from './BodyMap'
import { Screen, Stepper } from './common'
import { Sheet } from './PlayerScreen'
import { defaultDeviceName } from './SettingsScreen'

const CORAL = '#E8532F'
const INK = '#57534E'
const GRID = '#E7E5E4'

/** Recovery | Body switcher shown at the top of both Health screens. */
export function HealthTabs() {
  const cls = ({ isActive }: { isActive: boolean }) => `min-h-12 grid place-items-center rounded-xl font-semibold ${isActive ? 'bg-coral text-coral-ink' : 'text-stone-700'}`
  return (
    <nav aria-label="Health sections" className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white">
      <NavLink to="/health" end className={cls}>
        Recovery
      </NavLink>
      <NavLink to="/health/body" className={cls}>
        Body
      </NavLink>
    </nav>
  )
}

const signed = (n: number | null, unit: string) => (n === null ? '' : `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toFixed(1)}${unit}`)

function useHeight(): [number | null, (cm: number) => void] {
  const row = useLiveQuery(() => db.settings.get('body'), [])
  let h: number | null = null
  try {
    h = row ? (JSON.parse(row.value).heightCm ?? null) : null
  } catch {
    /* none */
  }
  return [h, (cm) => void setSetting('body', JSON.stringify({ heightCm: cm }))]
}

async function deviceName() {
  return ((await db.kv.get('device'))?.value as string) ?? defaultDeviceName()
}

export function BodyScreen() {
  const nav = useNavigate()
  const entries = useLiveQuery(() => db.body.toArray(), []) ?? []
  const [height, setHeight] = useHeight()
  const [sheet, setSheet] = useState<'weight' | 'height' | null>(null)
  const [metric, setMetric] = useState<BodyMetric>('weight_kg')

  const w = latestWithChange(entries, 'weight_kg')
  const b = w && height ? bmi(w.value, height) : null
  const cat = bmiCategory(b)
  const waist = latestWithChange(entries, 'waist_cm')
  const whtr = waist && height ? waistToHeight(waist.value, height) : null
  const measured = BODY_SITES.map((s) => ({ s, c: latestWithChange(entries, s) })).filter((x) => x.c)
  const chartMetrics: BodyMetric[] = ['weight_kg', ...(height ? (['bmi'] as BodyMetric[]) : []), ...measured.map((m) => m.s)]
  const data = series(entries, metric).map((p) => ({ date: formatDate(p.date).slice(0, 5), full: formatDate(p.date), v: p.v }))
  const unit = metric === 'weight_kg' ? ' kg' : metric === 'bmi' ? '' : ' cm'
  const history = [...entries].filter((e) => !e.deleted).sort((a, b2) => b2.date.localeCompare(a.date))

  return (
    <Screen title="Health">
      <HealthTabs />

      <section aria-label="Current" className="grid grid-cols-2 gap-2">
        <Tile label="Weight" value={w ? `${w.value} kg` : '—'} sub={w ? `${formatDate(w.date)}${w.sincePrevious !== null ? ` · ${signed(w.sincePrevious, ' kg')}` : ''}` : 'Not logged yet'} />
        <Tile label="BMI" value={b !== null ? String(b) : '—'} sub={cat ? cat.label : height ? 'Log your weight' : 'Add your height'} />
        <button onClick={() => setSheet('height')} className="flex flex-col items-start p-3 rounded-2xl bg-white text-left">
          <span className="text-xs text-stone-600">Height</span>
          <span className="font-display text-2xl font-bold">{height ? `${height} cm` : 'Add'}</span>
          <span className="text-xs text-coral-deep font-semibold">Edit</span>
        </button>
        <Tile label="Waist ÷ height" value={whtr !== null ? whtr.toFixed(2) : '—'} sub={whtr !== null ? waistToHeightLabel(whtr)! : 'Needs waist + height'} />
      </section>
      {b !== null && <p className="text-xs text-stone-600">BMI can’t tell muscle from fat, so it reads high for muscular builds. Waist ÷ height is a better guide to health risk: aim to keep your waist under half your height.</p>}

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setSheet('weight')} className="min-h-16 rounded-2xl bg-coral text-coral-ink text-base font-bold">
          Log weight
        </button>
        <button onClick={() => nav('/health/body/new')} className="min-h-16 rounded-2xl bg-stone-950 text-white text-base font-bold">
          Log measurements
        </button>
      </div>
      <Link to="/health/body/guide" className="min-h-12 grid place-items-center rounded-2xl bg-white font-semibold text-coral-deep">
        How to measure
      </Link>

      {entries.length > 0 && (
        <section aria-label="Trend" className="flex flex-col gap-2 p-3 rounded-2xl bg-white">
          <h2 className="font-semibold">Over time{unit ? ` (${unit.trim()})` : ''}</h2>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {chartMetrics.map((m) => (
              <button key={m} aria-pressed={metric === m} onClick={() => setMetric(m)} className={`shrink-0 min-h-11 px-3 rounded-full text-sm font-semibold ${metric === m ? 'bg-stone-900 text-white' : 'border border-stone-300'}`}>
                {siteLabel(m)}
              </button>
            ))}
          </div>
          {data.length < 2 ? (
            <p className="text-sm text-stone-600">The chart starts after a second {siteLabel(metric).toLowerCase()} reading.</p>
          ) : (
            <div className="h-52" role="img" aria-label={`${siteLabel(metric)} over time: ${data.map((d) => `${d.full} ${d.v}${unit}`).join(', ')}`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} />
                  <YAxis tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} width={44} domain={['auto', 'auto']} />
                  <Tooltip formatter={(v) => [`${v}${unit}`, siteLabel(metric)]} labelFormatter={(_, p) => (p?.[0]?.payload?.full as string) ?? ''} />
                  <Line type="monotone" dataKey="v" stroke={CORAL} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: CORAL }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}

      {measured.length > 0 && (
        <section aria-label="Latest measurements" className="flex flex-col gap-2 p-3 rounded-2xl bg-white">
          <h2 className="font-semibold">Latest measurements</h2>
          <table className="w-full text-sm table-fixed">
            <thead>
              <tr className="text-left text-xs text-stone-600">
                <th className="py-1.5 font-semibold">Site</th>
                <th className="py-1.5 font-semibold text-right w-16">cm</th>
                <th className="py-1.5 font-semibold text-right w-20">vs last</th>
                <th className="py-1.5 font-semibold text-right w-20">vs first</th>
              </tr>
            </thead>
            <tbody>
              {measured.map(({ s, c }) => (
                <tr key={s} className="border-t border-stone-100">
                  <td className="py-2">{guideFor(s).label}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">{c!.value}</td>
                  <td className="py-2 text-right tabular-nums text-stone-700">{signed(c!.sincePrevious, '')}</td>
                  <td className="py-2 text-right tabular-nums text-stone-700">{signed(c!.sinceFirst, '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {history.length > 0 && (
        <section aria-label="Entries" className="flex flex-col gap-2">
          <h2 className="font-semibold">Entries</h2>
          <ul className="flex flex-col gap-2">
            {history.slice(0, 20).map((e) => {
              const count = BODY_SITES.filter((s) => typeof e[s] === 'number').length
              return (
                <li key={e.id}>
                  <Link to={`/health/body/${e.id}`} className="flex justify-between items-center min-h-14 px-4 rounded-2xl bg-white">
                    <span className="flex flex-col">
                      <span className="font-semibold">{formatDate(e.date)}</span>
                      <span className="text-xs text-stone-600">
                        {e.weight_kg ? `${e.weight_kg} kg` : 'No weight'}
                        {count ? ` · ${count} measurement${count === 1 ? '' : 's'}` : ''}
                        {e.notes ? ` · ${e.notes}` : ''}
                      </span>
                    </span>
                    <span className="text-stone-500 text-xl">›</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {sheet === 'weight' && <WeightSheet last={w?.value ?? null} height={height} onClose={() => setSheet(null)} />}
      {sheet === 'height' && (
        <HeightSheet
          value={height}
          onSave={(cm) => {
            setHeight(cm)
            setSheet(null)
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </Screen>
  )
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex flex-col p-3 rounded-2xl bg-white">
      <span className="text-xs text-stone-600">{label}</span>
      <span className="font-display text-2xl font-bold tabular-nums">{value}</span>
      <span className="text-xs text-stone-600">{sub}</span>
    </div>
  )
}

function WeightSheet({ last, height, onClose }: { last: number | null; height: number | null; onClose: () => void }) {
  const [kg, setKg] = useState(last ?? 80)
  const [busy, setBusy] = useState(false)
  return (
    <Sheet>
      <h2 className="font-display text-2xl font-bold">Log weight</h2>
      <div className="grid grid-cols-[72px_1fr_72px] items-center gap-2">
        <button aria-label="Less 0.1 kg" onClick={() => setKg(Math.max(20, Math.round((kg - 0.1) * 10) / 10))} className="min-h-16 rounded-2xl bg-stone-200 text-3xl font-bold">
          −
        </button>
        <label className="flex flex-col items-center">
          <input
            aria-label="Weight in kg"
            inputMode="decimal"
            value={String(kg)}
            onChange={(e) => {
              const v = parseMeasure(e.target.value, 0, 400)
              if (typeof v === 'number') setKg(v)
            }}
            className="w-full text-center font-display text-5xl font-bold bg-transparent tabular-nums"
          />
          <span className="text-sm text-stone-600">kg{height ? ` · BMI ${bmi(kg, height)}` : ''}</span>
        </label>
        <button aria-label="More 0.1 kg" onClick={() => setKg(Math.round((kg + 0.1) * 10) / 10)} className="min-h-16 rounded-2xl bg-stone-200 text-3xl font-bold">
          +
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setKg(Math.max(20, Math.round((kg - 1) * 10) / 10))} className="min-h-12 rounded-xl bg-stone-200 font-semibold">
          −1 kg
        </button>
        <button onClick={() => setKg(Math.round((kg + 1) * 10) / 10)} className="min-h-12 rounded-xl bg-stone-200 font-semibold">
          +1 kg
        </button>
      </div>
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button onClick={onClose} className="min-h-16 rounded-2xl bg-stone-200 font-bold">
          Cancel
        </button>
        <button
          disabled={busy || kg < 20}
          onClick={async () => {
            setBusy(true)
            await save<BodyEntry>('body', { id: '', date: new Date().toISOString(), weight_kg: kg, height_cm: height, bmi: bmi(kg, height), notes: '', device: await deviceName() } as BodyEntry)
            onClose()
          }}
          className="min-h-16 rounded-2xl bg-coral text-coral-ink text-xl font-bold disabled:opacity-50"
        >
          Save
        </button>
      </div>
    </Sheet>
  )
}

function HeightSheet({ value, onSave, onClose }: { value: number | null; onSave: (cm: number) => void; onClose: () => void }) {
  const [cm, setCm] = useState(value ?? 175)
  return (
    <Sheet>
      <h2 className="font-display text-2xl font-bold">Height</h2>
      <p className="text-sm text-stone-600">Stand straight against a wall, barefoot, heels together, looking ahead. Mark the top of your head with something flat and measure to the floor.</p>
      <div className="flex justify-center">
        <Stepper label="height" value={cm} min={100} max={230} unit=" cm" onChange={setCm} />
      </div>
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button onClick={onClose} className="min-h-16 rounded-2xl bg-stone-200 font-bold">
          Cancel
        </button>
        <button onClick={() => onSave(cm)} className="min-h-16 rounded-2xl bg-coral text-coral-ink text-xl font-bold">
          Save
        </button>
      </div>
    </Sheet>
  )
}

// ---------- Site diagram ----------
export function SiteDiagram({ guide }: { guide: Pick<SiteGuide, 'line' | 'label'> }) {
  const { y, x1, x2 } = guide.line
  return (
    <BodyMap
      frontOnly
      fill={() => NEUTRAL}
      label={`Where to measure: ${guide.label}`}
      overlay={
        <g>
          <line x1={x1} y1={y} x2={x2} y2={y} stroke="#FF5A36" strokeWidth={3.5} strokeLinecap="round" />
          <circle cx={x1} cy={y} r={3} fill="#1C0A05" />
          <circle cx={x2} cy={y} r={3} fill="#1C0A05" />
        </g>
      }
    />
  )
}

// ---------- Log / edit measurements ----------
const FIELDS: { key: 'weight_kg' | BodySite; label: string; min: number; max: number }[] = [
  { key: 'weight_kg', label: 'Weight (kg)', min: 20, max: 400 },
  ...GUIDES.map((g) => ({ key: g.site as BodySite, label: g.label, min: 10, max: 250 })),
]

export function BodyEntryScreen() {
  const { id } = useParams()
  const nav = useNavigate()
  const isNew = !id || id === 'new'
  const entries = useLiveQuery(() => db.body.toArray(), [])
  const existing = useLiveQuery(() => (isNew ? undefined : db.body.get(id!)), [id])
  const [height] = useHeight()
  const [values, setValues] = useState<Record<string, string> | null>(null)
  const [dateText, setDateText] = useState<string | null>(null)
  const [notes, setNotes] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState('')

  if (!entries || (!isNew && !existing)) return <Screen title="Measurements" back="/health/body"><p className="text-stone-600">Loading…</p></Screen>
  const last = lastValues(entries)
  const v = values ?? Object.fromEntries(FIELDS.map((f) => [f.key, existing && typeof existing[f.key] === 'number' ? String(existing[f.key]) : '']))
  const date = dateText ?? formatDateTime(existing?.date ?? new Date().toISOString())
  const note = notes ?? existing?.notes ?? ''

  const onSave = async () => {
    const iso = parseUkDate(date)
    if (!iso) return setError('Date must be dd/mm/yyyy hh:mm.')
    const out: Record<string, number | null> = {}
    for (const f of FIELDS) {
      const p = parseMeasure(v[f.key] ?? '', f.min, f.max)
      if (p === undefined) return setError(`${f.label}: enter a number between ${f.min} and ${f.max}.`)
      out[f.key] = p
    }
    if (Object.values(out).every((x) => x === null)) return setError('Enter at least one value.')
    const h = existing?.height_cm ?? height
    await save<BodyEntry>('body', {
      ...(existing ?? {}),
      id: existing?.id ?? '',
      date: iso,
      ...out,
      height_cm: h,
      bmi: bmi(out.weight_kg, h),
      notes: note.trim(),
      device: existing?.device ?? (await deviceName()),
    } as BodyEntry)
    nav('/health/body', { replace: true })
  }

  return (
    <Screen title={isNew ? 'Log measurements' : 'Edit entry'} back="/health/body">
      <p className="text-sm text-stone-600">
        Fill in only what you measured today. Tap <strong>How?</strong> for where to put the tape. The grey number is your last reading.{' '}
        <Link to="/health/body/guide" className="text-coral-deep font-semibold">
          Measuring tips
        </Link>
      </p>
      <label className="flex flex-col gap-1 text-xs text-stone-600">
        Date and time
        <input value={date} onChange={(e) => setDateText(e.target.value)} className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-950" />
      </label>

      <ul className="flex flex-col gap-2">
        {FIELDS.map((f) => {
          const g = f.key === 'weight_kg' ? null : guideFor(f.key)
          const isOpen = open === f.key
          return (
            <li key={f.key} className="flex flex-col gap-2 p-3 rounded-2xl bg-white">
              <div className="flex items-center gap-2">
                <label htmlFor={`m-${f.key}`} className="flex-1 font-semibold">
                  {f.label}
                </label>
                {g && (
                  <button onClick={() => setOpen(isOpen ? null : f.key)} aria-expanded={isOpen} className="min-h-11 px-3 rounded-xl bg-stone-100 text-sm font-semibold text-coral-deep">
                    How?
                  </button>
                )}
                <input
                  id={`m-${f.key}`}
                  inputMode="decimal"
                  value={v[f.key] ?? ''}
                  placeholder={last[f.key] !== undefined ? String(last[f.key]) : '—'}
                  onChange={(e) => setValues({ ...v, [f.key]: e.target.value })}
                  className="w-24 min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-right text-lg font-bold text-stone-950 placeholder:text-stone-400 placeholder:font-normal"
                />
                <span className="w-6 text-sm text-stone-600">{f.key === 'weight_kg' ? 'kg' : 'cm'}</span>
              </div>
              {g && isOpen && (
                <div className="grid grid-cols-[7rem_1fr] gap-3 items-start">
                  <SiteDiagram guide={g} />
                  <div className="flex flex-col gap-1.5 text-sm leading-relaxed">
                    <p>
                      <strong>Where:</strong> {g.where}
                    </p>
                    <p>
                      <strong>How:</strong> {g.how}
                    </p>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <label className="flex flex-col gap-1 text-xs text-stone-600">
        Notes (optional)
        <input value={note} onChange={(e) => setNotes(e.target.value)} className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-950" />
      </label>
      {!height && <p className="text-sm text-stone-600">Add your height on the Body screen to get BMI and waist ÷ height.</p>}
      {error && (
        <p role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </p>
      )}
      <button onClick={onSave} className="min-h-16 rounded-2xl bg-coral text-coral-ink text-lg font-bold">
        Save
      </button>
      {!isNew && existing && (
        <button
          onClick={async () => {
            if (!confirm(`Delete the entry from ${formatDate(existing.date)}?`)) return
            await softDelete('body', existing.id)
            nav('/health/body', { replace: true })
          }}
          className="min-h-14 rounded-2xl bg-white text-red-700 font-semibold"
        >
          Delete entry
        </button>
      )}
    </Screen>
  )
}

// ---------- Full guide ----------
export function MeasureGuideScreen() {
  return (
    <Screen title="How to measure" back="/health/body">
      <section className="flex flex-col gap-2 p-4 rounded-2xl bg-white">
        <h2 className="font-semibold">Every time</h2>
        <ul className="flex flex-col gap-1.5 text-sm leading-relaxed list-disc pl-5">
          {GENERAL_TIPS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
      {GUIDES.filter((g) => !g.site.endsWith('_r_cm')).map((g) => (
        <section key={g.site} className="grid grid-cols-[7rem_1fr] gap-3 items-start p-4 rounded-2xl bg-white">
          <SiteDiagram guide={g} />
          <div className="flex flex-col gap-1.5 text-sm leading-relaxed">
            <h2 className="text-base font-semibold">{g.label.replace(' (left)', '')}</h2>
            <p>
              <strong>Where:</strong> {g.where}
            </p>
            <p>
              <strong>How:</strong> {g.how}
            </p>
            {g.site.endsWith('_l_cm') && <p className="text-stone-600">Measure both sides the same way; the picture shows the left side.</p>}
          </div>
        </section>
      ))}
    </Screen>
  )
}
