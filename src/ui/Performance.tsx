import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../data/db'
import { formatDate } from '../domain/dates'
import { ownedWeights } from '../domain/library'
import { exerciseHistory, lastSessionSets, personalRecords, progressionHint, type Hint } from '../domain/performance'
import type { Equipment, Exercise, Profile, SetLog } from '../domain/types'
import { Segmented, useProfile } from './common'

// Chart colours: validated pair (coral + blue) on white, ΔE ≥ 25 under colour-blindness simulation.
const SERIES = { weight: '#E8532F', oneRm: '#2F6FD6' }
const INK = '#57534E'
const GRID = '#E7E5E4'

export async function exerciseSets(exerciseId: string): Promise<SetLog[]> {
  return db.sets.where('[exercise_id+date]').between([exerciseId, ''], [exerciseId, '￿']).toArray()
}

/** Weights to suggest from: owned kit in the profile, or null (free +2.5 kg steps) when there is none. */
export function suggestionWeights(equipment: Equipment[], profile: Profile, ex: Exercise): number[] | null {
  if (ex.equipment_type === 'bodyweight') return []
  const w = ownedWeights(equipment, profile, ex.equipment_type)
  return w.length ? w : null
}

export function hintFor(sets: SetLog[], equipment: Equipment[], profile: Profile, ex: Exercise): Hint {
  return progressionHint(lastSessionSets(sets), suggestionWeights(equipment, profile, ex))
}

const fmtKg = (n: number) => `${Math.round(n * 10) / 10}`

export function Performance({ ex }: { ex: Exercise }) {
  const [profile] = useProfile()
  const sets = useLiveQuery(() => exerciseSets(ex.id), [ex.id])
  const equipment = useLiveQuery(() => db.equipment.toArray(), []) ?? []
  const [view, setView] = useState<'weight' | 'volume'>('weight')
  if (!sets) return null

  const history = exerciseHistory(sets, ex)
  if (!history.length)
    return (
      <section className="p-4 rounded-2xl border border-dashed border-stone-300 text-sm text-stone-600">
        No sets logged yet. History, records and the chart appear after your first workout with this exercise.
      </section>
    )

  const pr = personalRecords(sets, ex)
  const hint = hintFor(sets, equipment, profile, ex)
  const chart = [...history].reverse().map((h) => ({ date: formatDate(h.date).slice(0, 5), full: formatDate(h.date), weight: h.topWeight, oneRm: h.best1RM, volume: Math.round(h.volume) }))
  const topReps = pr.heaviest ? pr.mostRepsAt.find((r) => r.weight === pr.heaviest!.weight) : undefined

  return (
    <>
      {hint.kind !== 'none' && (
        <section aria-label="Progression" className="flex flex-col gap-1 p-4 rounded-2xl bg-coral-soft border border-coral">
          <span className="text-xs font-bold tracking-widest text-coral-deep">NEXT TIME</span>
          <span className="leading-relaxed">{hint.message}</span>
        </section>
      )}

      <section aria-label="Personal records" className="grid grid-cols-2 gap-2">
        <Tile label="Heaviest" value={pr.heaviest ? `${fmtKg(pr.heaviest.weight)} kg` : '—'} sub={pr.heaviest ? formatDate(pr.heaviest.date) : ''} />
        <Tile label={pr.heaviest ? `Most reps at ${fmtKg(pr.heaviest.weight)} kg` : 'Most reps'} value={topReps ? String(topReps.reps) : '—'} sub={topReps ? formatDate(topReps.date) : ''} />
        <Tile
          label="Best estimated 1RM"
          value={ex.track_1rm ? (pr.best1RM ? `${fmtKg(pr.best1RM.value)} kg` : '—') : 'Not tracked'}
          sub={ex.track_1rm ? (pr.best1RM ? `${pr.best1RM.weight} kg × ${pr.best1RM.reps} · Epley` : 'Needs a set of 1–12 reps') : 'Off for this exercise'}
        />
        <Tile label="Best session volume" value={pr.bestSessionVolume ? `${Math.round(pr.bestSessionVolume.volume).toLocaleString('en-GB')} kg` : '—'} sub={pr.bestSessionVolume ? formatDate(pr.bestSessionVolume.date) : ''} />
      </section>
      {pr.mostRepsAt.length > 1 && (
        <p className="text-sm text-stone-600">
          Most reps by weight: {pr.mostRepsAt.map((r) => `${fmtKg(r.weight)} kg × ${r.reps}`).join(' · ')}
        </p>
      )}

      <section aria-label="Progress chart" className="flex flex-col gap-2 p-3 rounded-2xl bg-white">
        <div className="flex justify-between items-center gap-2">
          <h2 className="font-semibold">Over time</h2>
          <div className="w-44">
            <Segmented label="Chart" value={view} options={[{ value: 'weight', label: 'Weight' }, { value: 'volume', label: 'Volume' }]} onChange={setView} />
          </div>
        </div>
        {chart.length < 2 ? (
          <p className="text-sm text-stone-600">The chart starts after a second session.</p>
        ) : (
          <div className="h-56" role="img" aria-label={`${ex.name}: ${view === 'weight' ? 'top weight' : 'volume'} per session over ${chart.length} sessions`}>
            <ResponsiveContainer width="100%" height="100%">
              {view === 'weight' ? (
                <LineChart data={chart} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} />
                  <YAxis tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} unit=" kg" width={56} domain={['auto', 'auto']} />
                  <Tooltip formatter={(v, n) => [`${v} kg`, String(n)]} labelFormatter={(_, p) => (p?.[0]?.payload?.full as string) ?? ''} />
                  <Legend wrapperStyle={{ fontSize: 12, color: INK }} />
                  <Line name="Top weight" type="monotone" dataKey="weight" stroke={SERIES.weight} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: SERIES.weight }} isAnimationActive={false} connectNulls />
                  {ex.track_1rm && (
                    <Line name="Estimated 1RM" type="monotone" dataKey="oneRm" stroke={SERIES.oneRm} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: SERIES.oneRm }} isAnimationActive={false} connectNulls />
                  )}
                </LineChart>
              ) : (
                <BarChart data={chart} margin={{ top: 8, right: 12, bottom: 0, left: -6 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} />
                  <YAxis tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} width={56} />
                  <Tooltip formatter={(v) => [`${Number(v).toLocaleString('en-GB')} kg`, 'Volume']} labelFormatter={(_, p) => (p?.[0]?.payload?.full as string) ?? ''} cursor={{ fill: '#F5F5F4' }} />
                  <Bar name="Volume (kg × reps)" dataKey="volume" fill={SERIES.weight} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section aria-label="History" className="flex flex-col gap-2">
        <h2 className="font-semibold">History</h2>
        <div className="overflow-x-auto rounded-2xl bg-white">
          <table className="w-full text-sm table-fixed">
            <thead>
              <tr className="text-left text-xs text-stone-600 border-b border-stone-200">
                <th className="p-3 font-semibold w-28">Date</th>
                <th className="p-3 font-semibold">Sets (kg × reps)</th>
                <th className="p-3 font-semibold text-right w-20">Volume</th>
              </tr>
            </thead>
            <tbody>
              {history.slice(0, 30).map((h) => (
                <tr key={h.sessionId} className="border-b border-stone-100 last:border-0">
                  <td className="p-3 align-top whitespace-nowrap">
                    <Link to={`/history/${h.sessionId}`} className="font-semibold text-coral-deep underline-offset-2 hover:underline">
                      {formatDate(h.date)}
                    </Link>
                  </td>
                  <td className="p-3 align-top">
                    {h.sets.map((s, i) => (
                      <span key={s.id} className="whitespace-nowrap">
                        {i > 0 && ', '}
                        {s.weight_kg !== null ? `${fmtKg(s.weight_kg)}` : 'BW'} × {s.actual_reps ?? '—'}
                        {s.feel === 'HARD' ? ' (hard)' : s.feel === 'EASY' ? ' (easy)' : ''}
                      </span>
                    ))}
                  </td>
                  <td className="p-3 align-top text-right tabular-nums">{Math.round(h.volume).toLocaleString('en-GB')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex flex-col gap-0.5 p-3 rounded-2xl bg-white">
      <span className="text-xs text-stone-600">{label}</span>
      <span className="font-display text-2xl font-bold">{value}</span>
      <span className="text-xs text-stone-600">{sub}</span>
    </div>
  )
}
