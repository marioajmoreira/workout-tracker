import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db } from '../data/db'
import { combine } from '../domain/exerciseForm'
import { MUSCLE_LABELS } from '../domain/muscles'
import type { Exercise } from '../domain/types'
import { BodyMap, exerciseFill } from './BodyMap'
import { Screen } from './common'

function Picker({ label, value, onPick, exercises, exclude }: { label: string; value: Exercise | undefined; onPick: (e: Exercise | undefined) => void; exercises: Exercise[]; exclude?: string }) {
  const [q, setQ] = useState('')
  if (value)
    return (
      <div className="flex items-center gap-3 p-3 rounded-2xl bg-white border border-coral">
        <span className="flex-1 flex flex-col">
          <span className="text-xs text-stone-600">{label}</span>
          <span className="font-semibold">{value.name}</span>
        </span>
        <button onClick={() => onPick(undefined)} className="min-h-11 px-3 rounded-xl bg-stone-200 text-sm font-semibold">
          Change
        </button>
      </div>
    )
  const needle = q.trim().toLowerCase()
  const hits = exercises.filter((e) => e.id !== exclude && (!needle || e.name.toLowerCase().includes(needle))).slice(0, needle ? 12 : 6)
  return (
    <div className="flex flex-col gap-2 p-3 rounded-2xl bg-white">
      <label className="flex flex-col gap-1 text-xs text-stone-600">
        {label}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search exercises" className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-950" />
      </label>
      <ul className="flex flex-col gap-1.5">
        {hits.map((e) => (
          <li key={e.id}>
            <button onClick={() => onPick(e)} className="w-full min-h-12 text-left px-3 rounded-xl bg-stone-200">
              {e.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** /exercise/combine?a=<id> — pick two exercises, preview the merge, then continue to the editor. */
export function CombineScreen() {
  const [params] = useSearchParams()
  const all = useLiveQuery(() => db.exercises.filter((e) => !e.deleted).sortBy('name'), []) ?? []
  const [aId, setA] = useState<string | undefined>(params.get('a') ?? undefined)
  const [bId, setB] = useState<string | undefined>()
  const nav = useNavigate()
  const a = all.find((e) => e.id === aId)
  const b = all.find((e) => e.id === bId)
  const merged = a && b ? combine(a, b) : null

  return (
    <Screen title="Combine two" back="/library">
      <p className="text-sm text-stone-600">Build a compound move from two exercises, done back to back as one rep. For example goblet squat + press, or halo + Russian twist.</p>
      <Picker label="First movement" value={a} onPick={(e) => setA(e?.id)} exercises={all} exclude={bId} />
      <Picker label="Then" value={b} onPick={(e) => setB(e?.id)} exercises={all} exclude={aId} />

      {merged && (
        <section className="flex flex-col gap-2 p-4 rounded-3xl bg-white">
          <h2 className="font-display text-xl font-bold">{merged.name}</h2>
          <BodyMap fill={exerciseFill(merged.primary, merged.secondary)} label={`Combined muscles: ${merged.primary.map((m) => MUSCLE_LABELS[m]).join(', ')}`} />
          <p className="text-sm text-stone-700">Primary: {merged.primary.map((m) => MUSCLE_LABELS[m]).join(', ')}</p>
          {merged.secondary.length > 0 && <p className="text-sm text-stone-600">Secondary: {merged.secondary.map((m) => MUSCLE_LABELS[m]).join(', ')}</p>}
          <p className="text-xs text-stone-600">Estimated 1RM is off for combos: the weight is limited by the weaker movement.</p>
        </section>
      )}

      <button disabled={!merged} onClick={() => nav('/exercise/new', { state: { form: merged } })} className="min-h-16 rounded-2xl bg-coral text-coral-ink font-bold text-lg disabled:opacity-40">
        Continue · review and name it
      </button>
    </Screen>
  )
}
