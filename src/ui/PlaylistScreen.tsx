import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { db } from '../data/db'
import { save } from '../data/repo'
import { moveItem } from '../domain/library'
import { MUSCLE_LABELS } from '../domain/muscles'
import type { Block, Muscle, Routine, Slot } from '../domain/types'
import { Screen, Segmented, Stepper, useDraft } from './common'

export function draftToRoutine(d: ReturnType<typeof useDraft>['draft']): Omit<Routine, 'updated_at' | 'id' | 'deleted'> & { id?: string } {
  const block: Block =
    d.method === 'TABATA'
      ? {
          name: 'Tabata',
          method: 'TABATA',
          rounds: d.rounds,
          restBetweenExercisesS: 0,
          restBetweenRoundsS: 0,
          slots: d.slots.map((s) => ({ exerciseId: s.exerciseId, mode: 'TIME' })),
          tabata: { workS: 20, restS: 10, rounds: d.rounds, count: 1, restBetweenTabatasS: 60, cycle: d.slots.length > 1 ? 'ROTATE' : 'REPEAT' },
        }
      : { name: 'Main', method: 'INTERVAL', rounds: d.rounds, restBetweenExercisesS: 30, restBetweenRoundsS: 90, slots: d.slots }
  return { ...(d.routineId ? { id: d.routineId } : {}), name: d.name.trim() || 'Untitled playlist', definition: { blocks: [block] } }
}

function slotSummary(s: Slot) {
  if (s.mode === 'TIME') return `${s.workS ?? 40}s work`
  if (s.mode === 'REPS_IN_TIME') return `${s.repMax ?? '?'} reps in ${s.timeCapS ?? 60}s`
  return `${s.repMin ?? '?'}–${s.repMax ?? '?'} reps`
}

export function PlaylistScreen() {
  const { draft, setDraft, reset } = useDraft()
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? []
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const nav = useNavigate()

  const covered = [...new Set(draft.slots.flatMap((s) => byId.get(s.exerciseId)?.primary_muscles ?? []))] as Muscle[]
  const updateSlot = (i: number, patch: Partial<Slot>) => setDraft({ ...draft, slots: draft.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) })

  const onSave = async () => {
    await save<Routine>('routines', draftToRoutine(draft) as Routine)
    reset()
    nav('/')
  }

  return (
    <Screen title="Playlist" back="/library">
      <label className="flex flex-col gap-1 text-xs text-slate-400">
        Name
        <input
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          className="min-h-12 rounded-xl border border-slate-700 bg-slate-900 px-3 text-lg font-bold text-white"
        />
      </label>
      <Segmented
        label="Timer method"
        value={draft.method}
        options={[
          { value: 'INTERVAL', label: 'Interval' },
          { value: 'TABATA', label: 'Tabata' },
        ]}
        onChange={(method) => setDraft({ ...draft, method, rounds: method === 'TABATA' ? 8 : 3 })}
      />
      <div className="flex justify-between items-center">
        <span className="text-sm text-slate-300">{draft.method === 'TABATA' ? '20s work / 10s rest' : '30s rest · 90s between rounds'}</span>
        <Stepper label="rounds" value={draft.rounds} min={1} max={30} onChange={(rounds) => setDraft({ ...draft, rounds })} unit=" rds" />
      </div>
      <p className="text-sm text-slate-400">Covers: {covered.length ? covered.map((m) => MUSCLE_LABELS[m]).join(', ') : 'nothing yet'}</p>

      <ol className="flex flex-col gap-2">
        {draft.slots.length === 0 && <li className="text-slate-400">No exercises yet. Go back and tap + on the ones you want.</li>}
        {draft.slots.map((s, i) => {
          const ex = byId.get(s.exerciseId)
          return (
            <li key={`${s.exerciseId}-${i}`} className="flex flex-col gap-2 p-3 rounded-2xl bg-slate-900">
              <div className="flex items-center gap-2">
                <span className="w-7 font-display text-xl font-bold text-orange-300">{i + 1}</span>
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="font-semibold">{ex?.name ?? 'Unknown exercise'}</span>
                  <span className="text-xs text-slate-400">{draft.method === 'TABATA' ? 'Tabata slot' : slotSummary(s)}</span>
                </span>
                <button aria-label={`Move ${ex?.name} up`} onClick={() => setDraft({ ...draft, slots: moveItem(draft.slots, i, -1) })} className="w-11 h-11 rounded-xl bg-slate-800 font-bold">↑</button>
                <button aria-label={`Move ${ex?.name} down`} onClick={() => setDraft({ ...draft, slots: moveItem(draft.slots, i, 1) })} className="w-11 h-11 rounded-xl bg-slate-800 font-bold">↓</button>
                <button aria-label={`Remove ${ex?.name}`} onClick={() => setDraft({ ...draft, slots: draft.slots.filter((_, j) => j !== i) })} className="w-11 h-11 rounded-xl bg-slate-800 text-red-300 text-xl font-bold">×</button>
              </div>
              {draft.method === 'INTERVAL' && s.mode === 'REPS' && (
                <div className="flex flex-wrap gap-3 items-center text-sm text-slate-300">
                  <span>Reps from</span>
                  <Stepper label="minimum reps" value={s.repMin ?? 8} min={1} max={s.repMax ?? 50} onChange={(v) => updateSlot(i, { repMin: v })} />
                  <span>to</span>
                  <Stepper label="maximum reps" value={s.repMax ?? 12} min={s.repMin ?? 1} max={100} onChange={(v) => updateSlot(i, { repMax: v })} />
                </div>
              )}
              {draft.method === 'INTERVAL' && s.mode === 'TIME' && (
                <div className="flex gap-3 items-center text-sm text-slate-300">
                  <span>Work</span>
                  <Stepper label="work seconds" value={s.workS ?? 40} min={5} max={600} step={5} unit="s" onChange={(v) => updateSlot(i, { workS: v })} />
                </div>
              )}
            </li>
          )
        })}
      </ol>

      <div className="fixed left-3 right-3 bottom-20 max-w-3xl mx-auto">
        <button disabled={draft.slots.length === 0} onClick={onSave} className="w-full min-h-16 rounded-2xl bg-orange-500 text-orange-950 font-bold text-lg disabled:opacity-40">
          Save playlist
        </button>
      </div>
    </Screen>
  )
}
