import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../data/db'
import { save, softDelete } from '../data/repo'
import type { Equipment, EquipmentType } from '../domain/types'
import { Screen, Segmented, Stepper, useProfile } from './common'

const TYPES: { value: EquipmentType; label: string }[] = [
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'barbell', label: 'Bar' },
  { value: 'machine', label: 'Machine' },
  { value: 'cable', label: 'Cable' },
  { value: 'other', label: 'Other' },
]
const LABEL = Object.fromEntries(TYPES.map((t) => [t.value, t.label])) as Record<EquipmentType, string>

export function parseKg(text: string): number | null {
  const n = Number(text.replace(',', '.').trim())
  return Number.isFinite(n) && n >= 0 && n <= 500 ? Math.round(n * 100) / 100 : null
}

export function EquipmentScreen() {
  const [profile] = useProfile()
  const [shown, setShown] = useState(profile)
  const items = useLiveQuery(() => db.equipment.filter((e) => !e.deleted && e.profile === shown).toArray(), [shown]) ?? []
  const [type, setType] = useState<EquipmentType>('kettlebell')
  const [kgText, setKgText] = useState('16')
  const [qty, setQty] = useState(1)
  const kg = parseKg(kgText)

  const sorted = [...items].sort((a, b) => a.type.localeCompare(b.type) || a.weight_kg - b.weight_kg)

  const add = async () => {
    if (kg === null) return
    const name = type === 'dumbbell' && qty === 2 ? `Dumbbells ${kg} kg (pair)` : `${LABEL[type]} ${kg} kg`
    await save<Equipment>('equipment', { id: '', profile: shown, type, name, weight_kg: kg, quantity: qty } as Equipment)
  }

  return (
    <Screen title="Equipment" back="/settings">
      <Segmented label="Profile" value={shown} options={[{ value: 'Home', label: 'Home' }, { value: 'Gym', label: 'Gym' }]} onChange={setShown} />
      <p className="text-sm text-neutral-400">The weight picker snaps to these. Changes save on this device now and sync to your Sheet from milestone 2.</p>

      <ul className="grid grid-cols-2 md:grid-cols-3 gap-2">
        {sorted.map((e) => (
          <li key={e.id} className="flex justify-between items-center min-h-14 pl-3.5 pr-1.5 py-1.5 rounded-2xl bg-neutral-900">
            <span className="flex flex-col">
              <span className="font-display text-xl font-bold">{e.weight_kg > 0 ? `${e.weight_kg} kg` : LABEL[e.type]}</span>
              <span className="text-xs text-neutral-400">
                {LABEL[e.type]}
                {e.quantity > 1 ? ` × ${e.quantity}` : ''}
              </span>
            </span>
            <button
              aria-label={`Remove ${e.name}`}
              onClick={() => {
                if (confirm(`Remove ${e.name}?`)) void softDelete('equipment', e.id)
              }}
              className="w-12 h-12 rounded-xl bg-neutral-800 text-red-300 text-xl font-bold"
            >
              ×
            </button>
          </li>
        ))}
      </ul>

      <section aria-label="Add equipment" className="flex flex-col gap-3 p-4 rounded-2xl border border-neutral-800 bg-neutral-900/60">
        <h2 className="font-semibold">Add to {shown}</h2>
        <div className="grid grid-cols-3 gap-1.5">
          {TYPES.map((t) => (
            <button key={t.value} aria-pressed={type === t.value} onClick={() => setType(t.value)} className={`min-h-12 rounded-xl text-sm font-semibold ${type === t.value ? 'bg-neutral-200 text-neutral-950' : 'border border-neutral-700 bg-neutral-900'}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 items-end">
          <label className="flex flex-col gap-1 text-xs text-neutral-400">
            Weight of one (kg)
            <input inputMode="decimal" value={kgText} onChange={(e) => setKgText(e.target.value)} className="w-32 min-h-13 rounded-xl border border-neutral-700 bg-neutral-950 px-3 text-xl font-bold text-white" />
          </label>
          <span className="flex flex-col gap-1 text-xs text-neutral-400">
            How many
            <Stepper label="quantity" value={qty} min={1} max={10} onChange={setQty} />
          </span>
        </div>
        {kg === null && <p className="text-sm text-red-300">Enter a weight between 0 and 500 kg.</p>}
        <button disabled={kg === null} onClick={add} className="min-h-14 rounded-xl bg-red-600 text-white font-bold disabled:opacity-40">
          Add
        </button>
      </section>
    </Screen>
  )
}
