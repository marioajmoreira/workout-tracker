import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db } from '../data/db'
import { AuthError, googleSheetsApi, OfflineError } from './api'
import { currentToken, forgetToken, getAccessToken, hasValidToken, NeedsSignIn, signOut } from './auth'
import { SyncDeferred, syncOnce, type SyncReport } from './engine'

export type Phase = 'disconnected' | 'idle' | 'syncing' | 'needs-auth' | 'offline' | 'error'

export interface SyncState {
  phase: Phase
  error?: string
  lastReport?: SyncReport
}

let state: SyncState = { phase: 'disconnected' }
const listeners = new Set<() => void>()
const set = (s: Partial<SyncState>) => {
  state = { ...state, ...s }
  listeners.forEach((l) => l())
}
export const useSyncState = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )

const api = googleSheetsApi(currentToken)
const isConnected = async () => (await db.kv.get('googleConnected'))?.value === true

let running: Promise<void> | null = null

/** Runs one sync. `interactive` = called from a tap, so a Google popup is allowed if needed. */
export function syncNow(interactive = false): Promise<void> {
  running ??= (async () => {
    try {
      if (!(await isConnected())) return set({ phase: 'disconnected', error: undefined })
      if (!navigator.onLine) return set({ phase: 'offline' })
      await getAccessToken(interactive)
      set({ phase: 'syncing', error: undefined })
      const report = await syncOnce({ db, api })
      set({ phase: 'idle', lastReport: report })
    } catch (e) {
      if (e instanceof NeedsSignIn) set({ phase: 'needs-auth' })
      else if (e instanceof AuthError) {
        forgetToken()
        set({ phase: 'needs-auth' })
      } else if (e instanceof OfflineError) set({ phase: 'offline' })
      else if (e instanceof SyncDeferred) set({ phase: 'idle' })
      else set({ phase: 'error', error: e instanceof Error ? e.message : String(e) })
    } finally {
      running = null
    }
  })()
  return running
}

/** First-time connect, from the Settings button. */
export async function connectGoogle() {
  try {
    await getAccessToken(true, true)
    await db.kv.put({ key: 'googleConnected', value: true })
    await syncNow(true)
  } catch (e) {
    set({ phase: 'error', error: e instanceof Error ? e.message : String(e) })
  }
}

/** Stops syncing and revokes the token. Data on this device and in the Sheet is kept. */
export async function disconnectGoogle() {
  await signOut()
  await db.kv.bulkDelete(['googleConnected', 'spreadsheetId'])
  await db.rowMeta.clear()
  set({ phase: 'disconnected', error: undefined, lastReport: undefined })
}

let started = false
/** Sync on app open, when the connection comes back, when the app returns to the foreground, and shortly after local changes. */
export function startSyncTriggers() {
  if (started) return
  started = true
  void syncNow(false)
  window.addEventListener('online', () => void syncNow(false))
  window.addEventListener('offline', () => set({ phase: 'offline' }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow(false)
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = -1
  liveQuery(() => db.outbox.count()).subscribe((n) => {
    if (n > last && last !== -1 && hasValidToken()) {
      clearTimeout(timer)
      timer = setTimeout(() => void syncNow(false), 4000)
    }
    last = n
  })
}
