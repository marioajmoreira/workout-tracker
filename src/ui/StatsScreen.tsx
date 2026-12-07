import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../data/db'
import { addDays, HEAT, heatColor, weeklyStats, weeklyTrend, weekStart } from '../domain/dashboard'
import { formatDate } from '../domain/dates'
import { MUSCLE_LABELS } from '../domain/muscles'
import { MUSCLES, type Muscle } from '../domain/types'
import { BodyMap } from './BodyMap'
import { Screen } from './common'

const CORAL = '#E8532F'
const INK = '#57534E'
const GRID = '#E7E5E4'
const fmtSets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

export function StatsScreen() {
  const [offset, setOffset] = useState(0)
  const data = useLiveQuery(async () => ({
    sessions: await db.sessions.toArray(),
    sets: await db.sets.toArray(),
    exercises: new Map((await db.exercises.toArray()).map((e) => [e.id, e])),
    health: await db.health.toArray(),
  }))
  if (!data) return <Screen title="This week"><p className="text-stone-600">Loading…</p></Screen>

  const from = weekStart(new Date(), offset)
  const w = weeklyStats(from, data)
  const trend = weeklyTrend(addDays(from, 3), 8, data).map((t) => ({ week: formatDate(t.from.toISOString()).slice(0, 5), full: `Week of ${formatDate(t.from.toISOString())}`, volume: t.volume, sessions: t.sessions }))
  const ranked = MUSCLES.map((m) => ({ m, n: w.perMuscle[m] })).sort((a, b) => b.n - a.n)
  const worked = ranked.filter((r) => r.n > 0)
  const untrained = ranked.filter((r) => r.n === 0).map((r) => MUSCLE_LABELS[r.m])
  const maxSets = Math.max(1, ...worked.map((r) => r.n))
  const title = offset === 0 ? 'This week' : offset === -1 ? 'Last week' : 'Week'
  const range = `${formatDate(from.toISOString()).slice(0, 5)} – ${formatDate(addDays(from, 6).toISOString())}`

  return (
    <Screen title={title} right={<Link to="/history" className="min-h-11 px-3.5 flex items-center rounded-full bg-white text-sm font-semibold text-coral-deep">All workouts</Link>}>
      <div className="flex items-center justify-between gap-2">
        <button aria-label="Previous week" onClick={() => setOffset(offset - 1)} className="w-12 h-12 rounded-2xl bg-white text-2xl font-bold">
          ‹
        </button>
        <span className="font-semibold tabular-nums">{range}</span>
        <button aria-label="Next week" disabled={offset >= 0} onClick={() => setOffset(offset + 1)} className="w-12 h-12 rounded-2xl bg-white text-2xl font-bold disabled:opacity-30">
          ›
        </button>
      </div>

      <section aria-label="Totals" className="grid grid-cols-2 gap-2">
        <Tile value={String(w.sessions)} label={w.sessions === 1 ? 'workout' : 'workouts'} />
        <Tile value={w.volume.toLocaleString('en-GB')} label="kg volume (kg × reps)" />
        <Tile value={String(w.sets)} label="sets logged" />
        <Tile value={String(w.minutes)} label="minutes training" />
      </section>

      <section aria-label="Sets per muscle" className="flex flex-col gap-3 p-4 rounded-3xl bg-white">
        <h2 className="font-semibold">Sets per muscle</h2>
        <BodyMap fill={(m: Muscle) => heatColor(w.perMuscle[m])} label={`Sets per muscle this week: ${worked.length ? worked.map((r) => `${MUSCLE_LABELS[r.m]} ${fmtSets(r.n)}`).join(', ') : 'none'}`} />
        <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-stone-700" aria-label="Legend">
          {HEAT.map((b) => (
            <span key={b.label} className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-sm border border-stone-300" style={{ background: b.color }} />
              {b.label} sets
            </span>
          ))}
        </div>
        {worked.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {worked.map(({ m, n }) => (
              <li key={m} className="grid grid-cols-[96px_1fr_36px] items-center gap-2 text-sm">
                <span>{MUSCLE_LABELS[m]}</span>
                <span className="h-3 rounded-full bg-stone-100 overflow-hidden">
                  <span className="block h-full rounded-full" style={{ width: `${(n / maxSets) * 100}%`, background: CORAL }} />
                </span>
                <span className="text-right font-semibold tabular-nums">{fmtSets(n)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">No sets logged this week.</p>
        )}
        {worked.length > 0 && untrained.length > 0 && <p className="text-sm text-stone-600">Not trained: {untrained.join(', ')}.</p>}
        <p className="text-xs text-stone-600">A set counts 1 for its primary muscles and ½ for secondary ones; a Tabata round counts ½.</p>
      </section>

      <section aria-label="Volume by day" className="flex flex-col gap-2 p-4 rounded-3xl bg-white">
        <h2 className="font-semibold">Volume by day</h2>
        <div className="h-44" role="img" aria-label={`Volume by day: ${w.byDay.map((d) => `${d.day} ${d.volume} kg`).join(', ')}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={w.byDay.map((d) => ({ ...d, volume: Math.round(d.volume) }))} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="day" tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} />
              <YAxis tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} width={48} />
              <Tooltip formatter={(v) => [`${Number(v).toLocaleString('en-GB')} kg`, 'Volume']} cursor={{ fill: '#F5F5F4' }} />
              <Bar dataKey="volume" fill={CORAL} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section aria-label="Last 8 weeks" className="flex flex-col gap-2 p-4 rounded-3xl bg-white">
        <h2 className="font-semibold">Last 8 weeks · volume</h2>
        <div className="h-44" role="img" aria-label={`Weekly volume: ${trend.map((t) => `${t.full} ${t.volume} kg`).join(', ')}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="week" tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} />
              <YAxis tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} width={48} />
              <Tooltip formatter={(v, _n, item) => [`${Number(v).toLocaleString('en-GB')} kg · ${item?.payload?.sessions ?? 0} workouts`, 'Volume']} labelFormatter={(_, p) => (p?.[0]?.payload?.full as string) ?? ''} cursor={{ fill: '#F5F5F4' }} />
              <Bar dataKey="volume" fill={CORAL} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section aria-label="Sauna and cold plunge" className="grid grid-cols-2 gap-2">
        <Tile value={`${w.sauna.minutes} min`} label={`sauna · ${w.sauna.count} session${w.sauna.count === 1 ? '' : 's'}`} />
        <Tile value={`${w.cold.minutes} min`} label={`cold plunge · ${w.cold.count} session${w.cold.count === 1 ? '' : 's'}`} />
      </section>
    </Screen>
  )
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col p-3 rounded-2xl bg-white">
      <span className="font-display text-2xl font-bold tabular-nums">{value}</span>
      <span className="text-xs text-stone-600">{label}</span>
    </div>
  )
}
