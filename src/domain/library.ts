import { MUSCLE_LABELS } from './muscles'
import type { Equipment, EquipmentType, Exercise, Profile, Routine } from './types'

/** Equipment types available in a profile. Bodyweight is always available. */
export function availableTypes(equipment: Equipment[], profile: Profile): Set<EquipmentType> {
  const types = new Set<EquipmentType>(['bodyweight'])
  for (const e of equipment) if (e.profile === profile && !e.deleted) types.add(e.type)
  return types
}

/**
 * Whether an exercise can be done with a profile's kit. An exercise that needs two implements
 * (dumbbell pair, double kettlebell) needs at least two of that type at home: either one row with
 * quantity >= 2, or two rows (e.g. two different bells for an offset carry).
 */
export function isAvailable(ex: Exercise, equipment: Equipment[], profile: Profile): boolean {
  if (ex.equipment_type === 'bodyweight') return true
  const mine = equipment.filter((e) => e.profile === profile && !e.deleted && e.type === ex.equipment_type)
  if (mine.length === 0) return false
  if (ex.implements === 2 && profile === 'Home') {
    return mine.reduce((n, e) => n + e.quantity, 0) >= 2
  }
  return true
}

export function filterExercises(
  exercises: Exercise[],
  opts: { equipment: Equipment[]; profile: Profile; type?: EquipmentType | 'all'; query?: string },
): Exercise[] {
  const q = (opts.query ?? '').trim().toLowerCase()
  return exercises
    .filter((e) => !e.deleted && isAvailable(e, opts.equipment, opts.profile))
    .filter((e) => !opts.type || opts.type === 'all' || e.equipment_type === opts.type)
    .filter((e) => {
      if (!q) return true
      const hay = [e.name, ...e.primary_muscles.map((m) => MUSCLE_LABELS[m]), ...e.secondary_muscles.map((m) => MUSCLE_LABELS[m])]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
}

/** Weights the picker snaps to in a profile, sorted ascending and de-duplicated. */
export function ownedWeights(equipment: Equipment[], profile: Profile, type: EquipmentType): number[] {
  return [...new Set(equipment.filter((e) => e.profile === profile && !e.deleted && e.type === type).map((e) => e.weight_kg))].sort((a, b) => a - b)
}

/** Primary muscles covered by a routine, in first-seen order. */
export function routineCoverage(routine: Pick<Routine, 'definition'>, byId: Map<string, Exercise>): string[] {
  const out: string[] = []
  for (const b of routine.definition.blocks)
    for (const s of b.slots)
      for (const m of byId.get(s.exerciseId)?.primary_muscles ?? []) if (!out.includes(m)) out.push(m)
  return out
}

/** Move an item one place up (-1) or down (+1). Returns a new array; out-of-range moves are no-ops. */
export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const j = index + delta
  if (j < 0 || j >= list.length) return list
  const copy = [...list]
  ;[copy[index], copy[j]] = [copy[j], copy[index]]
  return copy
}
