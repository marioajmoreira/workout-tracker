import type { Block, Exercise, RoutineDefinition, Slot, SlotMode, TabataConfig, TimerMethod } from './types'

// Pure helpers for building routines: Routine -> Blocks -> Exercise slots.
// Every function returns a new definition; nothing mutates its input.

export const DEFAULT_TABATA: TabataConfig = { workS: 20, restS: 10, rounds: 8, count: 1, restBetweenTabatasS: 60, cycle: 'ROTATE' }
/** Seconds assumed per rep when estimating how long a REPS set takes. */
export const SECONDS_PER_REP = 3

export function newBlock(method: TimerMethod = 'INTERVAL', name?: string): Block {
  return method === 'TABATA'
    ? { name: name ?? 'Tabata', method, slots: [], rounds: DEFAULT_TABATA.rounds, restBetweenExercisesS: 0, restBetweenRoundsS: 0, tabata: { ...DEFAULT_TABATA } }
    : { name: name ?? 'Block', method, slots: [], rounds: 3, restBetweenExercisesS: 30, restBetweenRoundsS: 90, workS: 40 }
}

export function defaultSlot(ex: Pick<Exercise, 'id' | 'default_mode'>): Slot {
  if (ex.default_mode === 'TIME') return { exerciseId: ex.id, mode: 'TIME', workS: 40 }
  if (ex.default_mode === 'REPS_IN_TIME') return { exerciseId: ex.id, mode: 'REPS_IN_TIME', repMax: 15, timeCapS: 60 }
  return { exerciseId: ex.id, mode: 'REPS', repMin: 8, repMax: 12 }
}

const mapBlock = (def: RoutineDefinition, i: number, f: (b: Block) => Block): RoutineDefinition => ({
  ...def,
  blocks: def.blocks.map((b, j) => (j === i ? f(b) : b)),
})

function move<T>(xs: T[], i: number, delta: -1 | 1): T[] {
  const j = i + delta
  if (i < 0 || j < 0 || j >= xs.length) return xs
  const out = [...xs]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

// ---------- Blocks ----------
export const addBlock = (def: RoutineDefinition, method: TimerMethod = 'INTERVAL'): RoutineDefinition => ({
  ...def,
  blocks: [...def.blocks, newBlock(method, method === 'TABATA' ? 'Tabata' : `Block ${def.blocks.length + 1}`)],
})
export const removeBlock = (def: RoutineDefinition, i: number): RoutineDefinition => ({ ...def, blocks: def.blocks.filter((_, j) => j !== i) })
export const moveBlock = (def: RoutineDefinition, i: number, delta: -1 | 1): RoutineDefinition => {
  const blocks = move(def.blocks, i, delta)
  return blocks === def.blocks ? def : { ...def, blocks }
}
export const duplicateBlock = (def: RoutineDefinition, i: number): RoutineDefinition => {
  const copy: Block = structuredClone(def.blocks[i])
  copy.name = `${copy.name ?? 'Block'} (copy)`
  return { ...def, blocks: [...def.blocks.slice(0, i + 1), copy, ...def.blocks.slice(i + 1)] }
}
export const updateBlock = (def: RoutineDefinition, i: number, patch: Partial<Block>): RoutineDefinition => mapBlock(def, i, (b) => ({ ...b, ...patch }))

/** Switching timer method keeps the exercises and swaps in sensible defaults for the new method. */
export function setMethod(def: RoutineDefinition, i: number, method: TimerMethod): RoutineDefinition {
  return mapBlock(def, i, (b) => {
    if (b.method === method) return b
    const fresh = newBlock(method, b.name)
    return { ...fresh, name: b.name, slots: b.slots }
  })
}

export const updateTabata = (def: RoutineDefinition, i: number, patch: Partial<TabataConfig>): RoutineDefinition =>
  mapBlock(def, i, (b) => {
    const tabata = { ...DEFAULT_TABATA, ...b.tabata, ...patch }
    return { ...b, tabata, rounds: tabata.rounds }
  })

// ---------- Slots ----------
export const addSlots = (def: RoutineDefinition, i: number, slots: Slot[]): RoutineDefinition =>
  mapBlock(def, i, (b) => ({ ...b, slots: [...b.slots, ...slots] }))
export const removeSlot = (def: RoutineDefinition, i: number, s: number): RoutineDefinition => mapBlock(def, i, (b) => ({ ...b, slots: b.slots.filter((_, j) => j !== s) }))
export const moveSlot = (def: RoutineDefinition, i: number, s: number, delta: -1 | 1): RoutineDefinition => mapBlock(def, i, (b) => ({ ...b, slots: move(b.slots, s, delta) }))

/** Move a slot to the neighbouring block (end of the block above / start of the block below). */
export function moveSlotToBlock(def: RoutineDefinition, i: number, s: number, delta: -1 | 1): RoutineDefinition {
  const target = i + delta
  if (target < 0 || target >= def.blocks.length) return def
  const slot = def.blocks[i].slots[s]
  const blocks = def.blocks.map((b, j) => {
    if (j === i) return { ...b, slots: b.slots.filter((_, k) => k !== s) }
    if (j === target) return { ...b, slots: delta < 0 ? [...b.slots, slot] : [slot, ...b.slots] }
    return b
  })
  return { ...def, blocks }
}

export function updateSlot(def: RoutineDefinition, i: number, s: number, patch: Partial<Slot>): RoutineDefinition {
  return mapBlock(def, i, (b) => ({ ...b, slots: b.slots.map((x, k) => (k === s ? normaliseSlot({ ...x, ...patch }) : x)) }))
}

/** Fill in the fields a mode needs and keep rep ranges the right way round. */
export function normaliseSlot(s: Slot): Slot {
  const out: Slot = { ...s }
  const mode: SlotMode = s.mode
  if (mode === 'REPS') {
    out.repMin ??= 8
    out.repMax ??= Math.max(out.repMin, 12)
    if (out.repMin > out.repMax) out.repMax = out.repMin
  } else if (mode === 'TIME') {
    out.workS ??= 40
  } else {
    out.repMax ??= 15
    out.timeCapS ??= 60
  }
  return out
}

// ---------- Summary ----------
export function slotWorkSeconds(s: Slot, b: Block): number {
  if (s.mode === 'TIME') return s.workS ?? b.workS ?? 40
  if (s.mode === 'REPS_IN_TIME') return s.timeCapS ?? 60
  return (s.repMax ?? s.repMin ?? 10) * SECONDS_PER_REP
}

/** Rough length of a block in seconds (REPS sets estimated at SECONDS_PER_REP per rep). */
export function blockSeconds(b: Block): number {
  if (!b.slots.length) return 0
  if (b.method === 'TABATA') {
    const t = { ...DEFAULT_TABATA, ...b.tabata }
    return t.count * t.rounds * (t.workS + t.restS) - t.restS * t.count + (t.count - 1) * t.restBetweenTabatasS
  }
  const oneRound = b.slots.reduce((sum, s, k) => {
    const isLast = k === b.slots.length - 1
    return sum + slotWorkSeconds(s, b) + (isLast ? 0 : (s.restAfterS ?? b.restBetweenExercisesS))
  }, 0)
  return b.rounds * oneRound + (b.rounds - 1) * b.restBetweenRoundsS
}

export const routineSeconds = (def: RoutineDefinition) => def.blocks.reduce((n, b) => n + blockSeconds(b), 0)

export function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`
  const m = Math.round(sec / 60)
  return m < 60 ? `about ${m} min` : `about ${Math.floor(m / 60)} h ${m % 60} min`
}

/** Which exercise each Tabata round uses: rotate through the list, or repeat the first. */
export function tabataExerciseForRound(b: Block, round: number): string | undefined {
  if (!b.slots.length) return undefined
  const cycle = b.tabata?.cycle ?? 'ROTATE'
  return cycle === 'REPEAT' ? b.slots[0].exerciseId : b.slots[(round - 1) % b.slots.length].exerciseId
}

export function validateRoutine(name: string, def: RoutineDefinition): string[] {
  const errors: string[] = []
  if (!name.trim()) errors.push('Give the playlist a name.')
  if (!def.blocks.length) errors.push('Add at least one block.')
  def.blocks.forEach((b, i) => {
    const label = b.name?.trim() || `Block ${i + 1}`
    if (!b.slots.length) errors.push(`${label} has no exercises.`)
    if (b.method === 'INTERVAL' && b.rounds < 1) errors.push(`${label} needs at least 1 round.`)
    if (b.method === 'TABATA') {
      const t = { ...DEFAULT_TABATA, ...b.tabata }
      if (t.workS < 5 || t.restS < 0 || t.rounds < 1 || t.count < 1) errors.push(`${label} has an invalid Tabata setting.`)
    }
    b.slots.forEach((s, k) => {
      if (s.mode === 'REPS' && (s.repMin ?? 0) > (s.repMax ?? 0)) errors.push(`${label}, exercise ${k + 1}: rep range is upside down.`)
      if (b.method === 'INTERVAL' && s.mode === 'TIME' && (s.workS ?? b.workS ?? 0) < 5) errors.push(`${label}, exercise ${k + 1}: work time is too short.`)
    })
  })
  return errors
}

/** All exercise ids used anywhere in a routine. */
export const exerciseIds = (def: RoutineDefinition) => new Set(def.blocks.flatMap((b) => b.slots.map((s) => s.exerciseId)))
