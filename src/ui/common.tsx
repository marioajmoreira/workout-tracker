import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../data/db'
import type { Profile, Slot, TimerMethod } from '../domain/types'

export function useProfile(): [Profile, (p: Profile) => void] {
  // Device-local on purpose: the phone can be on Gym while the tablet stays on Home.
  const row = useLiveQuery(() => db.kv.get('active_profile'), [])
  const profile: Profile = row?.value === 'Gym' ? 'Gym' : 'Home'
  return [profile, (p) => void db.kv.put({ key: 'active_profile', value: p })]
}

// ---------- Playlist draft shared by Library and the playlist editor ----------
export interface Draft {
  routineId: string | null
  name: string
  method: TimerMethod
  rounds: number
  slots: Slot[]
}
const emptyDraft = (): Draft => ({ routineId: null, name: 'New playlist', method: 'INTERVAL', rounds: 3, slots: [] })

const DraftCtx = createContext<{ draft: Draft; setDraft: (d: Draft) => void; reset: () => void } | null>(null)

export function DraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  return <DraftCtx.Provider value={{ draft, setDraft, reset: () => setDraft(emptyDraft()) }}>{children}</DraftCtx.Provider>
}
export function useDraft() {
  const ctx = useContext(DraftCtx)
  if (!ctx) throw new Error('useDraft outside DraftProvider')
  return ctx
}

// ---------- Small building blocks ----------
export function Screen({ title, back, children, right }: { title: string; back?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 px-5 pt-4 pb-28 max-w-3xl mx-auto w-full">
      <div className="flex items-center gap-3">
        {back && (
          <Link to={back} aria-label="Back" className="w-12 h-12 grid place-items-center rounded-2xl bg-slate-900 text-2xl">
            ‹
          </Link>
        )}
        <h1 className="flex-1 font-display text-2xl font-bold">{title}</h1>
        {right}
      </div>
      {children}
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="grid gap-1.5 p-1 bg-slate-900 rounded-2xl" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-12 rounded-xl font-semibold ${value === o.value ? 'bg-orange-500 text-orange-950' : 'text-slate-300'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Stepper({ value, onChange, min = 0, max = 999, step = 1, label, unit = '' }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; label: string; unit?: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <button aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(min, value - step))} className="w-12 h-12 rounded-xl bg-slate-800 text-xl font-bold">
        −
      </button>
      <span className="min-w-16 text-center font-bold">
        {value}
        {unit}
      </span>
      <button aria-label={`Increase ${label}`} onClick={() => onChange(Math.min(max, value + step))} className="w-12 h-12 rounded-xl bg-slate-800 text-xl font-bold">
        +
      </button>
    </span>
  )
}
