import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db } from '../data/db'
import { filterExercises } from '../domain/library'
import { MUSCLE_LABELS } from '../domain/muscles'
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

export function defaultSlot(ex: Exercise) {
  if (ex.default_mode === 'TIME') return { exerciseId: ex.id, mode: 'TIME' as const, workS: 40 }
  return { exerciseId: ex.id, mode: ex.default_mode, repMin: 8, repMax: 12 }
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
  const inDraft = new Set(draft.slots.map((s) => s.exerciseId))

  const toggle = (ex: Exercise) =>
    setDraft({
      ...draft,
      slots: inDraft.has(ex.id) ? draft.slots.filter((s) => s.exerciseId !== ex.id) : [...draft.slots, defaultSlot(ex)],
    })

  return (
    <Screen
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
          const on = inDraft.has(ex.id)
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
                <span className="text-xs text-slate-400">{TYPE_LABEL[ex.equipment_type]}</span>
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
          <span>Playlist · {draft.slots.length} exercises</span>
          <span>Review ›</span>
        </button>
      </div>
    </Screen>
  )
}
