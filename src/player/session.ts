import type { WorkoutDB } from '../data/db'
import { save, setSetting } from '../data/repo'
import { nowIso } from '../domain/dates'
import type { Exercise, Feel, Profile, Routine, RoutineDefinition, Session, SetLog, TimerMethod } from '../domain/types'
import { DEFAULT_CUES, type CueSettings } from './cues'
import type { EngineState } from './engine'
import type { Phase } from './timeline'

// ---------- Cue settings (synced via the Settings tab, one JSON value) ----------
export async function loadCueSettings(d: WorkoutDB): Promise<CueSettings> {
  const row = await d.settings.get('cues')
  try {
    return { ...DEFAULT_CUES, ...(row ? JSON.parse(row.value) : {}) }
  } catch {
    return DEFAULT_CUES
  }
}
export const saveCueSettings = (s: CueSettings, d: WorkoutDB) => setSetting('cues', JSON.stringify(s), d)

// ---------- Last time ----------
export interface LastTime {
  weight: number | null
  reps: number | null
  date: string
}

/** Most recent logged set per exercise (from every device, once synced). */
export async function lastTimes(d: WorkoutDB, exerciseIds: string[]): Promise<Map<string, LastTime>> {
  const out = new Map<string, LastTime>()
  for (const id of new Set(exerciseIds)) {
    const sets = await d.sets.where('[exercise_id+date]').between([id, ''], [id, '￿']).reverse().toArray()
    const s = sets.find((x) => !x.deleted && (x.weight_kg !== null || x.actual_reps !== null))
    if (s) out.set(id, { weight: s.weight_kg, reps: s.actual_reps, date: s.date })
  }
  return out
}

// ---------- Sessions and sets ----------
export async function startSession(d: WorkoutDB, routine: Routine, profile: Profile, device: string, now = nowIso()): Promise<Session> {
  return save<Session>(
    'sessions',
    { id: '', routine_id: routine.id, routine_name: routine.name, profile, started_at: now, ended_at: null, timer_methods_used: [...new Set(routine.definition.blocks.map((b) => b.method))], device, notes: '' } as unknown as Session,
    d,
  )
}

export async function endSession(d: WorkoutDB, sessionId: string, methods: TimerMethod[], now = nowIso()) {
  const s = await d.sessions.get(sessionId)
  if (!s) return
  await save<Session>('sessions', { ...s, ended_at: now, timer_methods_used: methods.length ? methods : s.timer_methods_used }, d)
}

export interface SetInput {
  phase: Phase
  exercise: Pick<Exercise, 'id' | 'name'>
  sessionId: string
  device: string
  endedAt: number
  elapsedMs: number
  weightKg: number | null
  reps: number | null
  feel: Feel | null
  rpe: number | null
  notes?: string
}

export function buildSet(i: SetInput): SetLog {
  return {
    id: '',
    session_id: i.sessionId,
    date: new Date(i.endedAt).toISOString(),
    exercise_id: i.exercise.id,
    exercise_name: i.exercise.name,
    block_index: i.phase.blockIndex,
    method: i.phase.method,
    round: i.phase.round,
    set_number: i.phase.setNumber,
    mode: i.phase.mode,
    planned_reps_min: i.phase.repMin,
    planned_reps: i.phase.repMax,
    actual_reps: i.reps,
    weight_kg: i.weightKg,
    duration_s: Math.round(i.elapsedMs / 1000),
    rpe: i.rpe,
    feel: i.feel,
    notes: i.notes ?? '',
    device: i.device,
    updated_at: '',
    deleted: false,
  }
}

export const saveSet = (d: WorkoutDB, set: SetLog) => save<SetLog>('sets', set, d)

/** Volume = weight × implements × reps, summed over a session's sets. */
export function sessionVolume(sets: SetLog[], byId: Map<string, Pick<Exercise, 'implements'>>): number {
  return sets.reduce((v, s) => v + (s.deleted ? 0 : (s.weight_kg ?? 0) * (byId.get(s.exercise_id)?.implements ?? 1) * (s.actual_reps ?? 0)), 0)
}

// ---------- A workout in progress survives the app being closed or killed ----------
export interface ActiveWorkout {
  routineId: string
  routineName: string
  sessionId: string
  /** Snapshot of the routine as started, so later edits don't shift the running workout. */
  definition: RoutineDefinition
  engine: EngineState
  /** Phase indexes still waiting to be logged. */
  pendingLogs: { index: number; endedAt: number; elapsedMs: number }[]
  pendingTabata: number[] // block indexes
  /** The clock is held because a log sheet must be filled in and there was no rest to do it in. */
  heldForLog?: boolean
}

export const loadActive = async (d: WorkoutDB) => (await d.kv.get('activeWorkout'))?.value as ActiveWorkout | undefined
export const saveActive = (d: WorkoutDB, a: ActiveWorkout) => d.kv.put({ key: 'activeWorkout', value: a })
export const clearActive = (d: WorkoutDB) => d.kv.delete('activeWorkout')
