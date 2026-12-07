import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { db } from '../data/db'
import { save, softDelete } from '../data/repo'
import { blankForm, cycleMuscle, formFromExercise, formToRecord, validate, type ExerciseForm } from '../domain/exerciseForm'
import { newId } from '../domain/ids'
import { MUSCLE_LABELS } from '../domain/muscles'
import { MUSCLES, type EquipmentType, type Exercise, type SlotMode } from '../domain/types'
import { BodyMap, exerciseFill } from './BodyMap'
import { Screen, Segmented } from './common'

const TYPES: { value: EquipmentType; label: string }[] = [
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'barbell', label: 'Bar' },
  { value: 'bodyweight', label: 'Bodyweight' },
  { value: 'machine', label: 'Machine' },
  { value: 'cable', label: 'Cable' },
]

/** /exercise/new, /exercise/new?from=<id> (duplicate as a variation), /exercise/<id>/edit */
export function ExerciseEditScreen() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const fromId = params.get('from')
  const editing = Boolean(id)
  const all = useLiveQuery(() => db.exercises.toArray(), [])
  const nav = useNavigate()
  const location = useLocation()
  const prefilled = (location.state as { form?: ExerciseForm } | null)?.form
  const [form, setForm] = useState<ExerciseForm | null>(null)
  const [errors, setErrors] = useState<string[]>([])

  useEffect(() => {
    if (!all || form) return
    if (prefilled && !editing) return setForm(prefilled)
    const source = all.find((e) => e.id === (id ?? fromId))
    setForm(source ? formFromExercise(source, !editing) : blankForm())
  }, [all, form, id, fromId, editing, prefilled])

  if (!all || !form) return <Screen title="Exercise"><p className="text-neutral-400">Loading…</p></Screen>
  const set = (patch: Partial<ExerciseForm>) => setForm({ ...form, ...patch })
  const back = editing ? `/exercise/${id}` : '/library'

  const onSave = async () => {
    const errs = validate(form, all, id)
    setErrors(errs)
    if (errs.length) return
    const recId = id ?? newId()
    await save<Exercise>('exercises', formToRecord(form, recId) as Exercise)
    nav(`/exercise/${recId}`, { replace: true })
  }

  const muscleState = (m: (typeof MUSCLES)[number]) => (form.primary.includes(m) ? 'primary' : form.secondary.includes(m) ? 'secondary' : 'none')

  return (
    <Screen title={editing ? 'Edit exercise' : 'New exercise'} back={back}>
      <label className="flex flex-col gap-1 text-xs text-neutral-400">
        Name
        <input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Kettlebell halo with twist" className="min-h-12 rounded-xl border border-neutral-700 bg-neutral-900 px-3 text-lg font-semibold text-white" />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-xs text-neutral-400 mb-1">Equipment</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {TYPES.map((t) => (
            <button key={t.value} aria-pressed={form.equipment_type === t.value} onClick={() => set({ equipment_type: t.value, implements: t.value === 'bodyweight' ? 1 : form.implements })} className={`min-h-12 rounded-xl text-sm font-semibold ${form.equipment_type === t.value ? 'bg-neutral-200 text-neutral-950' : 'border border-neutral-700 bg-neutral-900'}`}>
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>

      <section className="flex flex-col gap-2">
        <h2 className="text-xs text-neutral-400">Muscles · tap once for primary, twice for secondary, three times to clear</h2>
        <div className="p-3 rounded-3xl bg-neutral-900/60">
          <BodyMap fill={exerciseFill(form.primary, form.secondary)} label="Tap a muscle to set it" onPick={(m) => set(cycleMuscle(form, m))} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {MUSCLES.map((m) => {
            const st = muscleState(m)
            return (
              <button
                key={m}
                onClick={() => set(cycleMuscle(form, m))}
                aria-label={`${MUSCLE_LABELS[m]}: ${st === 'none' ? 'not worked' : st}`}
                className={`min-h-11 px-3 rounded-full text-sm ${st === 'primary' ? 'bg-red-600 text-white font-bold' : st === 'secondary' ? 'border border-red-800 text-red-400' : 'border border-neutral-700 text-neutral-300'}`}
              >
                {MUSCLE_LABELS[m]}
              </button>
            )
          })}
        </div>
      </section>

      <div className="flex flex-col gap-2">
        <span className="text-xs text-neutral-400">Default mode</span>
        <Segmented<SlotMode>
          label="Default mode"
          value={form.default_mode}
          options={[
            { value: 'REPS', label: 'Reps' },
            { value: 'TIME', label: 'Time' },
            { value: 'REPS_IN_TIME', label: 'Reps in time' },
          ]}
          onChange={(default_mode) => set({ default_mode })}
        />
      </div>

      {form.equipment_type !== 'bodyweight' && (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-neutral-400">Uses</span>
          <Segmented<'1' | '2'>
            label="Implements"
            value={String(form.implements) as '1' | '2'}
            options={[
              { value: '1', label: 'One bell / dumbbell' },
              { value: '2', label: 'Two (pair)' },
            ]}
            onChange={(v) => set({ implements: v === '2' ? 2 : 1 })}
          />
        </div>
      )}

      <label className="flex justify-between items-center gap-3 min-h-14 px-4 rounded-2xl bg-neutral-900">
        <span className="flex flex-col">
          <span className="font-semibold">Track estimated 1RM</span>
          <span className="text-xs text-neutral-400">Turn off for swings, halos, get-ups and mobility work</span>
        </span>
        <input type="checkbox" checked={form.track_1rm} onChange={(e) => set({ track_1rm: e.target.checked })} className="w-7 h-7 accent-red-600" />
      </label>

      <label className="flex flex-col gap-1 text-xs text-neutral-400">
        Form cues
        <textarea value={form.form_cues} onChange={(e) => set({ form_cues: e.target.value })} rows={form.components.length ? 5 : 3} placeholder="Short reminders you want to see mid-workout" className="rounded-xl border border-neutral-700 bg-neutral-900 p-3 text-base text-white" />
      </label>

      {form.components.length > 0 && (
        <p className="text-sm text-neutral-400">
          Combined from: {form.components.map((c) => all.find((e) => e.id === c)?.name ?? 'removed exercise').join(' → ')}
        </p>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="p-3 rounded-xl bg-red-950/60 border border-red-900 text-sm text-red-200">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <button onClick={onSave} className="min-h-16 rounded-2xl bg-red-600 text-white font-bold text-lg">
        {editing ? 'Save changes' : 'Add to library'}
      </button>
      {editing && (
        <button
          onClick={async () => {
            if (!confirm(`Remove "${form.name}" from the library? Past workouts keep their history.`)) return
            await softDelete('exercises', id!)
            nav('/library', { replace: true })
          }}
          className="min-h-14 rounded-2xl bg-neutral-900 text-red-300 font-semibold"
        >
          Remove from library
        </button>
      )}
    </Screen>
  )
}
