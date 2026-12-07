import type { EquipmentType, Exercise, Muscle, SlotMode } from './types'

export interface ExerciseForm {
  name: string
  equipment_type: EquipmentType
  primary: Muscle[]
  secondary: Muscle[]
  default_mode: SlotMode
  implements: 1 | 2
  track_1rm: boolean
  form_cues: string
  substitutes: string[]
  components: string[]
}

export const blankForm = (): ExerciseForm => ({
  name: '',
  equipment_type: 'kettlebell',
  primary: [],
  secondary: [],
  default_mode: 'REPS',
  implements: 1,
  track_1rm: true,
  form_cues: '',
  substitutes: [],
  components: [],
})

export function formFromExercise(e: Exercise, copy = false): ExerciseForm {
  return {
    name: copy ? `${e.name} (variation)` : e.name,
    equipment_type: e.equipment_type,
    primary: [...e.primary_muscles],
    secondary: [...e.secondary_muscles],
    default_mode: e.default_mode,
    implements: e.implements,
    track_1rm: e.track_1rm,
    form_cues: e.form_cues,
    // A variation's natural substitute is the exercise it came from.
    substitutes: copy ? [e.id, ...e.substitutes.filter((s) => s !== e.id)] : [...e.substitutes],
    components: [...(e.components ?? [])],
  }
}

/** Tapping a muscle cycles: not worked → primary → secondary → not worked. */
export function cycleMuscle(f: ExerciseForm, m: Muscle): ExerciseForm {
  if (f.primary.includes(m)) return { ...f, primary: f.primary.filter((x) => x !== m), secondary: [...f.secondary, m] }
  if (f.secondary.includes(m)) return { ...f, secondary: f.secondary.filter((x) => x !== m) }
  return { ...f, primary: [...f.primary, m] }
}

export function validate(f: ExerciseForm, others: Pick<Exercise, 'id' | 'name' | 'deleted'>[], selfId?: string): string[] {
  const errors: string[] = []
  const name = f.name.trim()
  if (!name) errors.push('Give the exercise a name.')
  else if (others.some((o) => !o.deleted && o.id !== selfId && o.name.trim().toLowerCase() === name.toLowerCase()))
    errors.push('An exercise with this name already exists.')
  if (f.primary.length === 0) errors.push('Pick at least one primary muscle.')
  return errors
}

export function formToRecord(f: ExerciseForm, id: string): Omit<Exercise, 'updated_at' | 'deleted'> {
  return {
    id,
    name: f.name.trim(),
    equipment_type: f.equipment_type,
    primary_muscles: f.primary,
    secondary_muscles: f.secondary.filter((m) => !f.primary.includes(m)),
    default_mode: f.default_mode,
    implements: f.implements,
    track_1rm: f.track_1rm,
    form_cues: f.form_cues.trim(),
    substitutes: f.substitutes.filter((s) => s !== id),
    components: f.components.filter((s) => s !== id),
  }
}

const unique = <T,>(xs: T[]) => [...new Set(xs)]

/** Shortens "Kettlebell goblet squat" + "Kettlebell press" to "Kettlebell goblet squat to press". */
export function combinedName(a: string, b: string): string {
  const [fa, ...ra] = a.split(' ')
  const [fb, ...rb] = b.split(' ')
  if (fa && fa === fb && ra.length && rb.length) return `${fa} ${ra.join(' ')} to ${rb.join(' ')}`
  return `${a} to ${b}`
}

/**
 * Merges two exercises into one compound movement, e.g. goblet squat + press, halo + Russian twist.
 * Muscles are the union (a muscle that is primary in either stays primary). It never tracks 1RM:
 * the weight in a combo is limited by its weakest part, so an estimated max means nothing.
 */
export function combine(a: Exercise, b: Exercise): ExerciseForm {
  const primary = unique([...a.primary_muscles, ...b.primary_muscles])
  const secondary = unique([...a.secondary_muscles, ...b.secondary_muscles]).filter((m) => !primary.includes(m))
  const equipment_type: EquipmentType = a.equipment_type === 'bodyweight' ? b.equipment_type : a.equipment_type
  return {
    name: combinedName(a.name, b.name),
    equipment_type,
    primary,
    secondary,
    default_mode: a.default_mode === 'TIME' && b.default_mode === 'TIME' ? 'TIME' : 'REPS',
    implements: Math.max(a.implements, b.implements) as 1 | 2,
    track_1rm: false,
    form_cues: [a.form_cues && `${a.name}: ${a.form_cues}`, b.form_cues && `Then ${b.name.toLowerCase()}: ${b.form_cues}`].filter(Boolean).join('\n'),
    substitutes: [],
    components: [a.id, b.id],
  }
}
