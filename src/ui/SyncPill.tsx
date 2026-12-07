import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../data/db'
import { formatDateTime } from '../domain/dates'
import { syncNow, useSyncState } from '../sync/controller'

/** Header status: synced / X pending / offline / error / tap to reconnect. */
export function SyncPill() {
  const { phase } = useSyncState()
  const pending = useLiveQuery(() => db.outbox.count(), []) ?? 0
  const last = useLiveQuery(() => db.kv.get('lastSync'), [])?.value as string | undefined
  const time = last ? formatDateTime(last).slice(11) : ''

  const look: Record<string, { dot: string; text: string; label: string }> = {
    disconnected: { dot: 'bg-slate-500', text: 'text-slate-300', label: 'Local only' },
    syncing: { dot: 'bg-sky-400 animate-pulse', text: 'text-sky-200', label: 'Syncing…' },
    'needs-auth': { dot: 'bg-amber-400', text: 'text-amber-200', label: pending ? `${pending} pending · tap to sync` : 'Tap to sync' },
    offline: { dot: 'bg-slate-400', text: 'text-slate-300', label: pending ? `Offline · ${pending} pending` : 'Offline' },
    error: { dot: 'bg-red-400', text: 'text-red-200', label: 'Sync error · tap' },
    idle: pending
      ? { dot: 'bg-amber-400', text: 'text-amber-200', label: `${pending} pending` }
      : { dot: 'bg-green-500', text: 'text-green-300', label: time ? `Synced · ${time}` : 'Synced' },
  }
  const l = look[phase]

  if (phase === 'disconnected' || phase === 'error')
    return (
      <Link to="/settings" className={`flex items-center gap-2 min-h-9 px-3 rounded-full bg-slate-900 text-xs font-semibold ${l.text}`}>
        <span className={`w-2 h-2 rounded-full ${l.dot}`} />
        {l.label}
      </Link>
    )
  return (
    <button onClick={() => void syncNow(true)} aria-label={`Sync status: ${l.label}. Tap to sync now.`} className={`flex items-center gap-2 min-h-9 px-3 rounded-full bg-slate-900 text-xs font-semibold ${l.text}`}>
      <span className={`w-2 h-2 rounded-full ${l.dot}`} />
      {l.label}
    </button>
  )
}
