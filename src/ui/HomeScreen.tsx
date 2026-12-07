import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { db } from '../data/db'
import { softDelete } from '../data/repo'
import { formatDate } from '../domain/dates'
import { formatDuration, routineSeconds } from '../domain/routine'
import type { Routine } from '../domain/types'
import { Screen, Segmented, useDraft, useProfile } from './common'

function describe(r: Routine) {
  const blocks = r.definition.blocks
  if (!blocks.length) return 'Empty'
  const n = blocks.reduce((k, x) => k + x.slots.length, 0)
  const parts = blocks.map((b) =>
    b.method === 'TABATA' ? `Tabata ${b.tabata?.workS ?? 20}/${b.tabata?.restS ?? 10} × ${b.tabata?.rounds ?? b.rounds}` : `Interval × ${b.rounds}`,
  )
  return `${parts.join(' + ')} · ${n} exercises · ${formatDuration(routineSeconds(r.definition))}`
}

export function HomeScreen() {
  const [profile, setProfile] = useProfile()
  const routines = useLiveQuery(() => db.routines.filter((r) => !r.deleted).sortBy('name'), []) ?? []
  const { setDraft, reset } = useDraft()
  const nav = useNavigate()
  const activeWorkout = useLiveQuery(() => db.kv.get('activeWorkout'), [])?.value as { routineId: string; routineName: string } | undefined

  const edit = (r: Routine) => {
    setDraft({ routineId: r.id, name: r.name, def: structuredClone(r.definition), target: Math.max(0, r.definition.blocks.length - 1) })
    nav('/playlist')
  }

  return (
    <Screen title="Hi Mario">
      {activeWorkout && (
        <button onClick={() => nav(`/play/${activeWorkout.routineId}`)} className="flex justify-between items-center min-h-16 px-4 rounded-2xl bg-stone-950 text-white font-bold">
          <span>Workout in progress · {activeWorkout.routineName}</span>
          <span>Resume ›</span>
        </button>
      )}
      <Segmented
        label="Equipment profile"
        value={profile}
        options={[
          { value: 'Home', label: 'Home' },
          { value: 'Gym', label: 'Gym' },
        ]}
        onChange={setProfile}
      />

      <div className="flex justify-between items-baseline">
        <span className="flex items-baseline gap-4">
          <h2 className="font-semibold">Playlists</h2>
          <button onClick={() => nav('/history')} className="min-h-11 text-sm font-semibold text-coral-deep">
            History
          </button>
        </span>
        <button
          onClick={() => {
            reset()
            nav('/library')
          }}
          className="min-h-11 text-sm font-semibold text-coral-deep"
        >
          + New playlist
        </button>
      </div>

      <ul className="flex flex-col gap-2">
        {routines.map((r) => (
          <li key={r.id} className="flex flex-col gap-3 p-4 rounded-2xl bg-white">
            <div className="flex flex-col gap-1">
              <span className="font-semibold text-lg">{r.name}</span>
              <span className="text-sm text-stone-600">{describe(r)}</span>
              {!r.updated_at.startsWith('2000') && <span className="text-xs text-stone-600">Edited {formatDate(r.updated_at)}</span>}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => nav(`/play/${r.id}`)} className="min-h-14 rounded-xl bg-coral text-coral-ink font-bold">
                Start
              </button>
              <button onClick={() => edit(r)} className="min-h-14 rounded-xl bg-stone-200 font-semibold">
                Edit
              </button>
              <button
                onClick={() => {
                  if (confirm(`Delete "${r.name}"?`)) void softDelete('routines', r.id)
                }}
                className="min-h-14 rounded-xl bg-stone-200 font-semibold text-red-700"
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Screen>
  )
}
