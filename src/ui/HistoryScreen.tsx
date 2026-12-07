import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { db } from '../data/db'
import { save, softDelete } from '../data/repo'
import { formatDate, formatDateTime } from '../domain/dates'
import { setVolume } from '../domain/performance'
import type { Exercise, Feel, Session, SetLog } from '../domain/types'
import { Screen } from './common'

const minutes = (s: Session) => (s.ended_at ? Math.max(1, Math.round((new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()) / 60000)) : null)

/** All workouts, newest first. */
export function HistoryScreen() {
  const data = useLiveQuery(async () => {
    const sessions = (await db.sessions.toArray()).filter((s) => !s.deleted).sort((a, b) => b.started_at.localeCompare(a.started_at))
    const sets = await db.sets.toArray()
    const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e]))
    return sessions.map((s) => {
      const ss = sets.filter((x) => x.session_id === s.id && !x.deleted)
      return { s, count: ss.length, volume: ss.reduce((v, x) => v + setVolume(x, ex.get(x.exercise_id)?.implements ?? 1), 0) }
    })
  }, [])

  return (
    <Screen title="History" back="/">
      {data && data.length === 0 && <p className="text-stone-600">No workouts yet. Finish one and it shows up here.</p>}
      <ul className="flex flex-col gap-2">
        {data?.map(({ s, count, volume }) => (
          <li key={s.id}>
            <Link to={`/history/${s.id}`} className="flex justify-between items-center gap-3 min-h-16 p-4 rounded-2xl bg-white">
              <span className="flex flex-col">
                <span className="font-semibold">{s.routine_name}</span>
                <span className="text-xs text-stone-600">
                  {formatDateTime(s.started_at)}
                  {minutes(s) ? ` · ${minutes(s)} min` : ' · not finished'} · {s.device}
                </span>
              </span>
              <span className="text-right text-sm">
                <span className="block font-bold">{count} sets</span>
                <span className="block text-stone-600 tabular-nums">{Math.round(volume).toLocaleString('en-GB')} kg</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Screen>
  )
}

/** One workout: every set, editable (weight, reps, feel) or removable. */
export function SessionDetailScreen() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const session = useLiveQuery(() => db.sessions.get(id), [id])
  const sets = useLiveQuery(async () => (await db.sets.where('session_id').equals(id).toArray()).filter((s) => !s.deleted).sort((a, b) => a.date.localeCompare(b.date)), [id])
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id, e])), [])
  if (!session || !sets || !exercises) return <Screen title="Workout" back="/history"><p className="text-stone-600">Loading…</p></Screen>

  // Group by exercise in the order first done.
  const groups: { exId: string; name: string; sets: SetLog[] }[] = []
  for (const s of sets) {
    const g = groups.find((x) => x.exId === s.exercise_id)
    if (g) g.sets.push(s)
    else groups.push({ exId: s.exercise_id, name: exercises.get(s.exercise_id)?.name ?? s.exercise_name, sets: [s] })
  }

  return (
    <Screen title={session.routine_name} back="/history">
      <p className="text-sm text-stone-600">
        {formatDateTime(session.started_at)}
        {minutes(session) ? ` · ${minutes(session)} min` : ''} · {session.profile} · {session.device}
      </p>
      <SessionNotes session={session} />
      {groups.map((g) => (
        <section key={g.exId} className="flex flex-col gap-2 p-3 rounded-2xl bg-white">
          <Link to={`/exercise/${g.exId}`} className="font-semibold text-coral-deep">
            {g.name}
          </Link>
          <ol className="flex flex-col gap-2">
            {g.sets.map((s, i) => (
              <SetRow key={s.id} set={s} index={i} exercise={exercises.get(s.exercise_id)} />
            ))}
          </ol>
        </section>
      ))}
      {groups.length === 0 && <p className="text-stone-600">No sets were logged in this workout.</p>}
      <button
        onClick={async () => {
          if (!confirm(`Delete this workout from ${formatDate(session.started_at)} and its ${sets.length} sets?`)) return
          for (const s of sets) await softDelete('sets', s.id)
          await softDelete('sessions', session.id)
          nav('/history', { replace: true })
        }}
        className="min-h-14 rounded-2xl bg-white text-red-700 font-semibold"
      >
        Delete workout
      </button>
    </Screen>
  )
}

function SessionNotes({ session }: { session: Session }) {
  const [text, setText] = useState(session.notes)
  return (
    <label className="flex flex-col gap-1 text-xs text-stone-600">
      Notes
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== session.notes && void save<Session>('sessions', { ...session, notes: text.trim() })}
        placeholder="How did it go?"
        className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-950"
      />
    </label>
  )
}

const FEEL_LABEL: Record<Feel, string> = { EASY: 'Easy', OK: 'OK', HARD: 'Hard' }

function SetRow({ set, index, exercise }: { set: SetLog; index: number; exercise?: Exercise }) {
  const [editing, setEditing] = useState(false)
  const [weight, setWeight] = useState(set.weight_kg?.toString() ?? '')
  const [reps, setReps] = useState(set.actual_reps ?? 0)
  const [feel, setFeel] = useState<Feel | null>(set.feel || null)
  const bodyweight = exercise?.equipment_type === 'bodyweight'

  if (!editing)
    return (
      <li className="flex items-center gap-2">
        <span className="w-14 text-xs text-stone-600">
          Set {index + 1}
          {set.method === 'TABATA' ? ` R${set.round}` : ''}
        </span>
        <span className="flex-1 font-semibold tabular-nums">
          {set.weight_kg !== null ? `${set.weight_kg} kg` : bodyweight ? 'Bodyweight' : '—'} × {set.actual_reps ?? '—'}
          <span className="ml-2 text-xs font-normal text-stone-600">
            {set.feel ? FEEL_LABEL[set.feel] : ''}
            {set.planned_reps ? ` · target ${set.planned_reps_min ?? ''}${set.planned_reps_min ? '–' : ''}${set.planned_reps}` : ''}
          </span>
        </span>
        <button onClick={() => setEditing(true)} className="min-h-11 px-3 rounded-xl bg-stone-200 text-sm font-semibold">
          Edit
        </button>
      </li>
    )

  const kg = weight.trim() === '' ? null : Number(weight.replace(',', '.'))
  const valid = kg === null || (Number.isFinite(kg) && kg >= 0 && kg <= 500)
  return (
    <li className="flex flex-col gap-2 p-3 rounded-xl bg-stone-100">
      <div className="flex flex-wrap items-center gap-3">
        {!bodyweight && (
          <label className="flex items-center gap-2 text-sm">
            kg
            <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} className="w-24 min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-lg font-bold text-stone-950" />
          </label>
        )}
        <span className="flex items-center gap-1.5 text-sm">
          reps
          <button aria-label="Fewer reps" onClick={() => setReps(Math.max(0, reps - 1))} className="w-12 h-12 rounded-xl bg-white text-xl font-bold">
            −
          </button>
          <span className="w-8 text-center font-bold tabular-nums">{reps}</span>
          <button aria-label="More reps" onClick={() => setReps(reps + 1)} className="w-12 h-12 rounded-xl bg-white text-xl font-bold">
            +
          </button>
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {(['EASY', 'OK', 'HARD'] as Feel[]).map((f) => (
          <button key={f} aria-pressed={feel === f} onClick={() => setFeel(f)} className={`min-h-11 rounded-xl text-sm font-bold ${feel === f ? 'bg-stone-950 text-white' : 'bg-white'}`}>
            {FEEL_LABEL[f]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <button
          onClick={() => {
            if (confirm('Delete this set?')) void softDelete('sets', set.id)
          }}
          className="min-h-12 rounded-xl bg-white text-red-700 font-semibold"
        >
          Delete
        </button>
        <button onClick={() => setEditing(false)} className="min-h-12 rounded-xl bg-white font-semibold">
          Cancel
        </button>
        <button
          disabled={!valid}
          onClick={async () => {
            await save<SetLog>('sets', { ...set, weight_kg: kg, actual_reps: reps > 0 ? reps : null, feel })
            setEditing(false)
          }}
          className="min-h-12 rounded-xl bg-coral text-coral-ink font-bold disabled:opacity-40"
        >
          Save
        </button>
      </div>
    </li>
  )
}
