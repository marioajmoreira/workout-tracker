import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../data/db'
import { formatDateTime } from '../domain/dates'
import { Screen } from './common'

async function exportJson() {
  const data = {
    exported_at: new Date().toISOString(),
    equipment: await db.equipment.toArray(),
    exercises: await db.exercises.toArray(),
    routines: await db.routines.toArray(),
    sessions: await db.sessions.toArray(),
    sets: await db.sets.toArray(),
    settings: await db.settings.toArray(),
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `workout-backup-${data.exported_at.slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(a.href)
}

export function SettingsScreen() {
  const counts = useLiveQuery(async () => ({
    exercises: await db.exercises.filter((e) => !e.deleted).count(),
    equipment: await db.equipment.filter((e) => !e.deleted).count(),
    routines: await db.routines.filter((e) => !e.deleted).count(),
    pending: await db.outbox.count(),
  }), [])
  const seeded = useLiveQuery(() => db.kv.get('seeded'), [])

  return (
    <Screen title="Settings">
      <section className="flex flex-col gap-2 p-4 rounded-2xl bg-slate-900">
        <div className="flex justify-between items-center">
          <span className="font-semibold">Google Drive</span>
          <span className="text-sm font-semibold text-slate-400">Not connected</span>
        </div>
        <p className="text-sm text-slate-400">Sign-in and Sheet sync arrive in milestone 2. Until then everything stays on this device.</p>
        {counts && <p className="text-sm text-slate-400">{counts.pending} changes waiting to sync.</p>}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <Link to="/equipment" className="min-h-14 grid place-items-center rounded-2xl bg-slate-900 font-semibold">
          Equipment
        </Link>
        <button onClick={exportJson} className="min-h-14 rounded-2xl bg-slate-900 font-semibold">
          Export backup (JSON)
        </button>
      </div>

      <section className="p-4 rounded-2xl border border-dashed border-slate-700 text-sm text-slate-400">
        Voice, beeps, vibration and cue timings arrive with the workout player in milestone 4.
      </section>

      {counts && (
        <p className="text-xs text-slate-500">
          {counts.exercises} exercises · {counts.equipment} pieces of kit · {counts.routines} playlists
          {seeded ? ` · set up ${formatDateTime(String(seeded.value))}` : ''}
        </p>
      )}
    </Screen>
  )
}
