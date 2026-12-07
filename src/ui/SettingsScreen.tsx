import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../data/db'
import { formatDateTime } from '../domain/dates'
import { useState } from 'react'
import { CLIENT_ID } from '../sync/auth'
import { connectGoogle, disconnectGoogle, syncNow, useSyncState } from '../sync/controller'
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
      <GoogleSection pending={counts?.pending ?? 0} />
      <DeviceName />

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

function GoogleSection({ pending }: { pending: number }) {
  const { phase, error, lastReport } = useSyncState()
  const connected = useLiveQuery(() => db.kv.get('googleConnected'), [])?.value === true
  const sheetId = useLiveQuery(() => db.kv.get('spreadsheetId'), [])?.value as string | undefined
  const last = useLiveQuery(() => db.kv.get('lastSync'), [])?.value as string | undefined

  return (
    <section aria-label="Google Drive" className="flex flex-col gap-3 p-4 rounded-2xl bg-slate-900">
      <div className="flex justify-between items-center gap-3">
        <span className="flex flex-col">
          <span className="font-semibold">Google Drive</span>
          <span className="text-xs text-slate-400">Sheet "Workout Tracker" · this app can only see files it created</span>
        </span>
        <span className={`text-sm font-semibold ${connected ? 'text-green-300' : 'text-slate-400'}`}>{connected ? 'Connected' : 'Not connected'}</span>
      </div>

      {!CLIENT_ID && <p className="text-sm text-amber-200">This build has no Google client ID yet. Add the VITE_GOOGLE_CLIENT_ID repository variable and redeploy.</p>}

      {connected ? (
        <>
          <p className="text-sm text-slate-400">
            {last ? `Last sync ${formatDateTime(last)}` : 'Not synced yet'} · {pending} pending
          </p>
          {lastReport && (
            <p className="text-xs text-slate-500">
              Last run: {lastReport.pulled} updated here, {lastReport.pushed} sent
              {lastReport.handEdits ? `, ${lastReport.handEdits} Sheet edits picked up` : ''}
              {lastReport.created ? ' · Sheet created' : ''}
            </p>
          )}
          {lastReport && lastReport.skipped.length > 0 && (
            <p className="text-xs text-amber-200">
              Skipped unreadable rows: {lastReport.skipped.map((s) => `${s.tab} row ${s.row} (${s.reason})`).join('; ')}
            </p>
          )}
          {phase === 'error' && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => void syncNow(true)} disabled={phase === 'syncing'} className="min-h-12 rounded-xl bg-orange-500 text-orange-950 font-bold disabled:opacity-50">
              {phase === 'syncing' ? 'Syncing…' : phase === 'needs-auth' ? 'Reconnect & sync' : 'Sync now'}
            </button>
            <button
              onClick={() => {
                if (confirm('Disconnect Google? Your data stays on this device and in the Sheet; syncing stops until you reconnect.')) void disconnectGoogle()
              }}
              className="min-h-12 rounded-xl border border-slate-700 font-semibold"
            >
              Disconnect
            </button>
          </div>
          {sheetId && (
            <a href={`https://docs.google.com/spreadsheets/d/${sheetId}`} target="_blank" rel="noopener noreferrer" className="min-h-12 grid place-items-center rounded-xl bg-slate-800 font-semibold">
              Open the Sheet
            </a>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-slate-400">Connect once on each device. The first device creates the Sheet; the second finds it.</p>
          {phase === 'error' && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <button disabled={!CLIENT_ID} onClick={() => void connectGoogle()} className="min-h-14 rounded-xl bg-orange-500 text-orange-950 font-bold disabled:opacity-40">
            Connect Google Drive
          </button>
        </>
      )}
    </section>
  )
}

function DeviceName() {
  const saved = useLiveQuery(() => db.kv.get('device'), [])?.value as string | undefined
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? saved ?? defaultDeviceName()
  return (
    <label className="flex flex-col gap-1 text-xs text-slate-400">
      This device's name (recorded on each set)
      <input
        value={value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void db.kv.put({ key: 'device', value: value.trim() || defaultDeviceName() })}
        className="min-h-12 rounded-xl border border-slate-700 bg-slate-900 px-3 text-base text-white"
      />
    </label>
  )
}

export function defaultDeviceName() {
  return /Mobile/i.test(navigator.userAgent) ? 'Phone' : 'Tablet'
}
