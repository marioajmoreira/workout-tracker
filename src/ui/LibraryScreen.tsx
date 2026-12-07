import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db } from '../data/db'
import { filterExercises } from '../domain/library'
import { MUSCLE_LABELS } from '../domain/muscles'
import { addSlots, defaultSlot, exerciseIds } from '../domain/routine'
import type { EquipmentType, Exercise } from '../domain/types'
import { Screen, useDraft, useProfile } from './common'

const TYPE_LABEL: Record<EquipmentType, string> = {
  kettlebell: 'Kettlebell',
  dumbbell: 'Dumbbell',
  barbell: 'Bar',
  machine: 'Machine',
  cable: 'Cable',
  bodyweight: 'Bodyweight',
  other: 'Other',
}


export function LibraryScreen() {
  const [profile] = useProfile()
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? []
  const equipment = useLiveQuery(() => db.equipment.toArray(), []) ?? []
  const [query, setQuery] = useState('')
  const [type, setType] = useState<EquipmentType | 'all'>('all')
  const { draft, setDraft } = useDraft()
  const nav = useNavigate()

  const visible = filterExercises(exercises, { equipment, profile, type, query }).sort((a, b) => a.name.localeCompare(b.name))
  const typesHere = ['all', ...new Set(filterExercises(exercises, { equipment, profile }).map((e) => e.equipment_type))] as (EquipmentType | 'all')[]
  const target = Math.min(draft.target, draft.def.blocks.length - 1)
  const targetBlock = draft.def.blocks[target]
  const inDraft = exerciseIds(draft.def)
  const inTarget = new Set(targetBlock?.slots.map((s) => s.exerciseId) ?? [])
  const total = draft.def.blocks.reduce((n, b) => n + b.slots.length, 0)

  // + adds to the target block; ✓ (already in the target block) removes it from there.
  const toggle = (ex: Exercise) => {
    if (!targetBlock) return
    const def = inTarget.has(ex.id)
      ? { ...draft.def, blocks: draft.def.blocks.map((b, i) => (i === target ? { ...b, slots: b.slots.filter((s) => s.exerciseId !== ex.id) } : b)) }
      : addSlots(draft.def, target, [defaultSlot(ex)])
    setDraft({ ...draft, def })
  }

  return (
    <Screen
      actionBar
      title={profile}
      right={
        <span className="flex gap-1.5">
          <Link to="/exercise/combine" className="min-h-11 px-3.5 flex items-center rounded-full bg-slate-900 text-sm font-semibold text-orange-300">
            Combine
          </Link>
          <Link to="/exercise/new" className="min-h-11 px-3.5 flex items-center rounded-full bg-slate-900 text-sm font-semibold text-orange-300">
            + New
          </Link>
        </span>
      }
    >
      <label className="flex flex-col gap-1 text-xs text-slate-400">
        Search by name or muscle
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. glutes, press"
          className="min-h-12 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-base text-white"
        />
      </label>
      <div className="flex gap-1.5 overflow-x-auto">
        {typesHere.map((t) => (
          <button
            key={t}
            aria-pressed={type === t}
            onClick={() => setType(t)}
            className={`shrink-0 min-h-11 px-3.5 rounded-full text-sm font-semibold ${type === t ? 'bg-slate-200 text-slate-950' : 'border border-slate-700 bg-slate-900'}`}
          >
            {t === 'all' ? 'All' : TYPE_LABEL[t]}
          </button>
        ))}
      </div>

      <ul className="grid gap-2 md:grid-cols-2">
        {visible.map((ex) => {
          const on = inTarget.has(ex.id)
          const elsewhere = !on && inDraft.has(ex.id)
          return (
            <li key={ex.id} className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-900">
              <Link to={`/exercise/${ex.id}`} className="flex-1 min-w-0 flex flex-col gap-1.5">
                <span className="font-semibold">{ex.name}</span>
                <span className="flex flex-wrap gap-1">
                  {ex.primary_muscles.map((m) => (
                    <span key={m} className="px-2 py-0.5 rounded-full bg-orange-500 text-orange-950 text-xs font-bold">
                      {MUSCLE_LABELS[m]}
                    </span>
                  ))}
                  {ex.secondary_muscles.map((m) => (
                    <span key={m} className="px-2 py-0.5 rounded-full border border-orange-800 text-orange-300 text-xs">
                      {MUSCLE_LABELS[m]}
                    </span>
                  ))}
                </span>
                <span className="text-xs text-slate-400">
                  {TYPE_LABEL[ex.equipment_type]}
                  {elsewhere ? ' · already in another block' : ''}
                </span>
              </Link>
              <button
                onClick={() => toggle(ex)}
                aria-label={`${on ? 'Remove' : 'Add'} ${ex.name} ${on ? 'from' : 'to'} playlist`}
                className={`w-14 h-14 shrink-0 rounded-2xl text-2xl font-bold ${on ? 'bg-orange-500 text-orange-950' : 'border border-slate-700 bg-slate-950'}`}
              >
                {on ? '✓' : '+'}
              </button>
            </li>
          )
        })}
        {visible.length === 0 && <li className="text-slate-400">No exercises match for the {profile} kit.</li>}
      </ul>

      <div className="fixed left-3 right-3 bottom-20 max-w-3xl mx-auto">
        <button onClick={() => nav('/playlist')} className="w-full min-h-16 flex justify-between items-center px-5 rounded-2xl bg-orange-500 text-orange-950 font-bold text-lg">
          <span className="text-left leading-tight">
            Playlist · {total} exercises
            {draft.def.blocks.length > 1 && <span className="block text-xs font-semibold">Adding to {targetBlock?.name || `block ${target + 1}`}</span>}
          </span>
          <span>Review ›</span>
        </button>
      </div>
    </Screen>
  )
}
