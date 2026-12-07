import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../data/db'
import { formatDateTime } from '../domain/dates'
import { useEffect, useState } from 'react'
import { canInstall, install, isInstalled, onInstallChange } from '../pwa'
import { CLIENT_ID } from '../sync/auth'
import { connectGoogle, disconnectGoogle, syncNow, useSyncState } from '../sync/controller'
import { DEFAULT_CUES, type CueSettings } from '../player/cues'
import { beep, keepAwake, say, unlockAudio, vibrate } from '../player/output'
import { saveCueSettings } from '../player/session'
import { Screen, Stepper } from './common'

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
      <InstallSection />
      <GoogleSection pending={counts?.pending ?? 0} />
      <DeviceName />

      <div className="grid grid-cols-2 gap-2">
        <Link to="/equipment" className="min-h-14 grid place-items-center rounded-2xl bg-white font-semibold">
          Equipment
        </Link>
        <button onClick={exportJson} className="min-h-14 rounded-2xl bg-white font-semibold">
          Export backup (JSON)
        </button>
      </div>

      <CueSettingsSection />
      <KeepAwakeSetting />

      {counts && (
        <p className="text-xs text-stone-600">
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
    <section aria-label="Google Drive" className="flex flex-col gap-3 p-4 rounded-2xl bg-white">
      <div className="flex justify-between items-center gap-3">
        <span className="flex flex-col">
          <span className="font-semibold">Google Drive</span>
          <span className="text-xs text-stone-600">Sheet "Workout Tracker" · this app can only see files it created</span>
        </span>
        <span className={`text-sm font-semibold ${connected ? 'text-green-700' : 'text-stone-600'}`}>{connected ? 'Connected' : 'Not connected'}</span>
      </div>

      {!CLIENT_ID && <p className="text-sm text-amber-800">This build has no Google client ID yet. Add the VITE_GOOGLE_CLIENT_ID repository variable and redeploy.</p>}

      {connected ? (
        <>
          <p className="text-sm text-stone-600">
            {last ? `Last sync ${formatDateTime(last)}` : 'Not synced yet'} · {pending} pending
          </p>
          {lastReport && (
            <p className="text-xs text-stone-600">
              Last run: {lastReport.pulled} updated here, {lastReport.pushed} sent
              {lastReport.handEdits ? `, ${lastReport.handEdits} Sheet edits picked up` : ''}
              {lastReport.created ? ' · Sheet created' : ''}
            </p>
          )}
          {lastReport && lastReport.skipped.length > 0 && (
            <p className="text-xs text-amber-800">
              Skipped unreadable rows: {lastReport.skipped.map((s) => `${s.tab} row ${s.row} (${s.reason})`).join('; ')}
            </p>
          )}
          {phase === 'error' && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => void syncNow(true)} disabled={phase === 'syncing'} className="min-h-12 rounded-xl bg-coral text-coral-ink font-bold disabled:opacity-50">
              {phase === 'syncing' ? 'Syncing…' : phase === 'needs-auth' ? 'Reconnect & sync' : 'Sync now'}
            </button>
            <button
              onClick={() => {
                if (confirm('Disconnect Google? Your data stays on this device and in the Sheet; syncing stops until you reconnect.')) void disconnectGoogle()
              }}
              className="min-h-12 rounded-xl border border-stone-300 font-semibold"
            >
              Disconnect
            </button>
          </div>
          {sheetId && (
            <a href={`https://docs.google.com/spreadsheets/d/${sheetId}`} target="_blank" rel="noopener noreferrer" className="min-h-12 grid place-items-center rounded-xl bg-stone-200 font-semibold">
              Open the Sheet
            </a>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-stone-600">Connect once on each device. The first device creates the Sheet; the second finds it.</p>
          {phase === 'error' && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button disabled={!CLIENT_ID} onClick={() => void connectGoogle()} className="min-h-14 rounded-xl bg-coral text-coral-ink font-bold disabled:opacity-40">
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
    <label className="flex flex-col gap-1 text-xs text-stone-600">
      This device's name (recorded on each set)
      <input
        value={value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void db.kv.put({ key: 'device', value: value.trim() || defaultDeviceName() })}
        className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-950"
      />
    </label>
  )
}

export function defaultDeviceName() {
  return /Mobile/i.test(navigator.userAgent) ? 'Phone' : 'Tablet'
}

function CueSettingsSection() {
  const row = useLiveQuery(() => db.settings.get('cues'), [])
  let s: CueSettings = DEFAULT_CUES
  try {
    s = { ...DEFAULT_CUES, ...(row ? JSON.parse(row.value) : {}) }
  } catch {
    /* keep defaults */
  }
  const set = (patch: Partial<CueSettings>) => void saveCueSettings({ ...s, ...patch }, db)
  const toggles: [keyof CueSettings, string][] = [
    ['voice', 'Voice cues'],
    ['beeps', 'Beeps'],
    ['haptics', 'Vibration'],
    ['halfway', 'Halfway cue (phases over 45s)'],
  ]
  return (
    <section aria-label="Workout cues" className="flex flex-col p-4 rounded-2xl bg-white">
      <h2 className="font-semibold mb-1">Workout cues</h2>
      {toggles.map(([k, label]) => (
        <label key={k} className="flex justify-between items-center min-h-14 border-b border-stone-200">
          <span>{label}</span>
          <input type="checkbox" checked={Boolean(s[k])} onChange={(e) => set({ [k]: e.target.checked })} className="w-7 h-7 accent-coral" />
        </label>
      ))}
      <div className="flex justify-between items-center gap-3 min-h-16 border-b border-stone-200">
        <span className="text-sm">Every 5 seconds from</span>
        <Stepper label="5-second cue threshold" value={s.fiveSecondFrom} min={10} max={60} step={5} unit="s" onChange={(v) => set({ fiveSecondFrom: v })} />
      </div>
      <div className="flex justify-between items-center gap-3 min-h-16 border-b border-stone-200">
        <span className="text-sm">Every second below</span>
        <Stepper label="per-second threshold" value={s.perSecondBelow} min={4} max={15} unit="s" onChange={(v) => set({ perSecondBelow: v })} />
      </div>
      <button
        onClick={() => {
          unlockAudio()
          if (s.beeps) beep('go')
          if (s.voice) setTimeout(() => say('Rest. Next, kettlebell swing, 12 kilos'), 450)
          if (s.haptics) vibrate(200)
        }}
        className="mt-3 min-h-12 rounded-xl bg-stone-200 font-semibold"
      >
        Test sound
      </button>
    </section>
  )
}

function KeepAwakeSetting() {
  const always = useLiveQuery(() => db.kv.get('keepAwakeAlways'), [])?.value === true
  return (
    <section aria-label="Screen" className="flex flex-col gap-2 p-4 rounded-2xl bg-white">
      <h2 className="font-semibold">Keep the screen on</h2>
      <div role="group" aria-label="Keep the screen on" className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-stone-100">
        {[
          { v: false, label: 'During sessions' },
          { v: true, label: 'Whenever open' },
        ].map((o) => (
          <button
            key={String(o.v)}
            aria-pressed={always === o.v}
            onClick={() => {
              void db.kv.put({ key: 'keepAwakeAlways', value: o.v })
              keepAwake(o.v, 'app')
            }}
            className={`min-h-12 rounded-xl font-semibold ${always === o.v ? 'bg-coral text-coral-ink' : 'text-stone-700'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-stone-600">Only while this app is in front. Android ignores it when battery saver is on.</p>
    </section>
  )
}

function InstallSection() {
  const [, force] = useState(0)
  useEffect(() => {
    const off = onInstallChange(() => force((n) => n + 1))
    return () => void off()
  }, [])
  if (isInstalled()) return null
  return (
    <section aria-label="Install" className="flex flex-col gap-2 p-4 rounded-2xl bg-white">
      <h2 className="font-semibold">Install the app</h2>
      {canInstall() ? (
        <button onClick={() => void install()} className="min-h-14 rounded-xl bg-coral text-coral-ink font-bold">
          Install Workout Tracker
        </button>
      ) : (
        <p className="text-sm text-stone-600">In Chrome, open the ⋮ menu and choose Add to Home screen (or Install app).</p>
      )}
      <p className="text-xs text-stone-600">Installed, it opens full screen, works offline and keeps your data on this device.</p>
    </section>
  )
}
