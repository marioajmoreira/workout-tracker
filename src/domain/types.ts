// Persisted records use snake_case so they map 1:1 onto Google Sheet columns.

export type Profile = 'Home' | 'Gym'

export type EquipmentType =
  | 'kettlebell'
  | 'dumbbell'
  | 'barbell'
  | 'machine'
  | 'cable'
  | 'bodyweight'
  | 'other'

export const MUSCLES = [
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'traps',
  'lats',
  'upper_back',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'calves',
] as const
export type Muscle = (typeof MUSCLES)[number]

export type SlotMode = 'REPS' | 'TIME' | 'REPS_IN_TIME'
export type TimerMethod = 'INTERVAL' | 'TABATA'
export type Feel = 'EASY' | 'OK' | 'HARD'

/** Common sync columns on every synced record. */
export interface SyncFields {
  id: string
  updated_at: string // ISO 8601
  deleted: boolean
}

export interface Equipment extends SyncFields {
  profile: Profile
  type: EquipmentType
  name: string
  /** Weight of ONE implement (one bell / one dumbbell). 0 for machines with a stack. */
  weight_kg: number
  /** How many you own at this weight (2 = a dumbbell pair). */
  quantity: number
}

export interface Exercise extends SyncFields {
  name: string
  equipment_type: EquipmentType
  primary_muscles: Muscle[]
  secondary_muscles: Muscle[]
  default_mode: SlotMode
  /** 1 = one implement, 2 = two implements (double KB, DB pair). Volume = weight x implements x reps. */
  implements: 1 | 2
  /** Whether an Epley 1RM estimate is meaningful (false for ballistic / skill lifts). */
  track_1rm: boolean
  form_cues: string
  /** Exercise ids. */
  substitutes: string[]
  /** For a combined exercise (e.g. goblet squat + press): the ids it was built from, in order. Empty otherwise. */
  components: string[]
}

export interface Slot {
  exerciseId: string
  mode: SlotMode
  repMin?: number
  repMax?: number
  workS?: number
  timeCapS?: number
  targetWeightKg?: number
  /** Overrides the block's rest between exercises after this slot. */
  restAfterS?: number
}

export interface TabataConfig {
  workS: number
  restS: number
  rounds: number
  count: number
  restBetweenTabatasS: number
  cycle: 'ROTATE' | 'REPEAT'
}

export interface Block {
  name?: string
  method: TimerMethod
  slots: Slot[]
  rounds: number
  restBetweenExercisesS: number
  restBetweenRoundsS: number
  /** INTERVAL: default work duration for TIME slots without their own workS. */
  workS?: number
  tabata?: TabataConfig
}

export interface RoutineDefinition {
  blocks: Block[]
}

export interface Routine extends SyncFields {
  name: string
  definition: RoutineDefinition
}

export interface Session extends SyncFields {
  routine_id: string
  routine_name: string
  profile: Profile
  started_at: string
  ended_at: string | null
  timer_methods_used: TimerMethod[]
  device: string
  notes: string
}

export interface SetLog extends SyncFields {
  session_id: string
  /** ISO timestamp of when the set was completed. */
  date: string
  exercise_id: string
  exercise_name: string
  block_index: number
  method: TimerMethod
  round: number
  set_number: number
  mode: SlotMode
  planned_reps_min: number | null
  planned_reps: number | null
  actual_reps: number | null
  weight_kg: number | null
  duration_s: number | null
  rpe: number | null
  feel: Feel | null
  notes: string
  device: string
}

export interface SettingRow {
  key: string
  value: string
  updated_at: string
}

export type HealthType = 'SAUNA' | 'COLD_PLUNGE'

export interface HealthSession extends SyncFields {
  type: HealthType
  started_at: string
  ended_at: string | null
  /** Time actually spent in, excluding pauses. */
  duration_s: number
  target_s: number | null
  temperature_c: number | null
  breathing_pattern: string
  feel: Feel | null
  notes: string
  device: string
}

export const BODY_SITES = [
  'neck_cm', 'shoulders_cm', 'chest_cm', 'waist_cm', 'belly_cm', 'hips_cm',
  'arm_l_cm', 'arm_r_cm', 'forearm_l_cm', 'forearm_r_cm', 'thigh_l_cm', 'thigh_r_cm', 'calf_l_cm', 'calf_r_cm',
] as const
export type BodySite = (typeof BODY_SITES)[number]

/** One weigh-in / measuring session. Every measurement is optional. */
export interface BodyEntry extends SyncFields, Partial<Record<BodySite, number | null>> {
  date: string
  weight_kg: number | null
  /** Height at the time, so BMI history stays right if height is changed later. */
  height_cm: number | null
  /** Derived from weight and height when saved; written to the Sheet for analysis. The app always recomputes it. */
  bmi?: number | null
  notes: string
  device: string
}

export type TableName = 'equipment' | 'exercises' | 'routines' | 'sessions' | 'sets' | 'settings' | 'health' | 'body'

export interface OutboxEntry {
  seq?: number
  table: TableName
  /** Record id (or settings key). */
  id: string
  queued_at: string
}
