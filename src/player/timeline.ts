import { DEFAULT_TABATA, tabataExerciseForRound } from '../domain/routine'
import type { RoutineDefinition, SlotMode, TimerMethod } from '../domain/types'

export type PhaseKind = 'PREP' | 'WORK' | 'REST'

export interface Phase {
  kind: PhaseKind
  /** Seconds, or null for open-ended work (REPS mode: ends when DONE is tapped). */
  durationS: number | null
  /** Work that can be ended early with DONE (REPS, REPS_IN_TIME). */
  canFinishEarly: boolean
  blockIndex: number
  blockName: string
  method: TimerMethod
  round: number
  roundsTotal: number
  /** Tabata number within the block (1-based) when the block has several. */
  tabata: number
  tabatasTotal: number
  /** Exercise this phase is about: WORK = the one being done, PREP/REST = the next one. */
  exerciseId: string
  slotIndex: number
  mode: SlotMode
  repMin: number | null
  repMax: number | null
  targetWeightKg: number | null
  /** Set number of this exercise within the block (1-based). */
  setNumber: number
  /** After this WORK phase, ask to log the set (Interval). */
  logAfter: boolean
  /** After this phase, ask to log the whole Tabata block. */
  tabataLogAfter: boolean
  /** Rest label: between exercises, rounds, Tabatas or blocks. */
  restReason?: 'exercise' | 'round' | 'tabata' | 'block'
}

export const PREP_SECONDS = 5
export const BETWEEN_BLOCKS_SECONDS = 60

/** Turns a routine into the flat list of phases the player steps through. */
export function compileTimeline(def: RoutineDefinition, prepS = PREP_SECONDS): Phase[] {
  const out: Phase[] = []
  const blocks = def.blocks.filter((b) => b.slots.length > 0)

  blocks.forEach((b, bi) => {
    const blockName = b.name?.trim() || `Block ${bi + 1}`
    const base = { blockIndex: def.blocks.indexOf(b), blockName, method: b.method, tabata: 1, tabatasTotal: 1, logAfter: false, tabataLogAfter: false }
    const setCount = new Map<number, number>()

    if (b.method === 'INTERVAL') {
      for (let r = 1; r <= b.rounds; r++) {
        b.slots.forEach((s, k) => {
          const n = (setCount.get(k) ?? 0) + 1
          setCount.set(k, n)
          const slotInfo = {
            exerciseId: s.exerciseId,
            slotIndex: k,
            mode: s.mode,
            repMin: s.mode === 'REPS' ? (s.repMin ?? null) : null,
            repMax: s.mode === 'TIME' ? null : (s.repMax ?? null),
            targetWeightKg: s.targetWeightKg ?? null,
            setNumber: n,
          }
          const durationS = s.mode === 'REPS' ? null : s.mode === 'TIME' ? (s.workS ?? b.workS ?? 40) : (s.timeCapS ?? 60)
          out.push({ ...base, ...slotInfo, kind: 'WORK', durationS, canFinishEarly: s.mode !== 'TIME', round: r, roundsTotal: b.rounds, logAfter: true })

          const lastSlot = k === b.slots.length - 1
          const lastRound = r === b.rounds
          if (lastSlot && lastRound) return
          const next = lastSlot ? b.slots[0] : b.slots[k + 1]
          const restS = lastSlot ? b.restBetweenRoundsS : (s.restAfterS ?? b.restBetweenExercisesS)
          if (restS > 0)
            out.push({
              ...base,
              kind: 'REST',
              durationS: restS,
              canFinishEarly: false,
              round: lastSlot ? r + 1 : r,
              roundsTotal: b.rounds,
              exerciseId: next.exerciseId,
              slotIndex: lastSlot ? 0 : k + 1,
              mode: next.mode,
              repMin: next.repMin ?? null,
              repMax: next.repMax ?? null,
              targetWeightKg: next.targetWeightKg ?? null,
              setNumber: (setCount.get(lastSlot ? 0 : k + 1) ?? 0) + 1,
              restReason: lastSlot ? 'round' : 'exercise',
            })
        })
      }
    } else {
      const t = { ...DEFAULT_TABATA, ...b.tabata }
      for (let tb = 1; tb <= t.count; tb++) {
        for (let r = 1; r <= t.rounds; r++) {
          const exId = tabataExerciseForRound(b, r)!
          const k = b.slots.findIndex((s) => s.exerciseId === exId)
          const n = (setCount.get(k) ?? 0) + 1
          setCount.set(k, n)
          const common = { ...base, tabata: tb, tabatasTotal: t.count, roundsTotal: t.rounds, mode: 'TIME' as const, repMin: null, repMax: null, canFinishEarly: false }
          const lastRound = r === t.rounds
          const lastTabata = tb === t.count
          out.push({
            ...common,
            kind: 'WORK',
            durationS: t.workS,
            round: r,
            exerciseId: exId,
            slotIndex: k,
            targetWeightKg: b.slots[k]?.targetWeightKg ?? null,
            setNumber: n,
            tabataLogAfter: lastRound && lastTabata,
          })
          if (lastRound && lastTabata) continue
          const nextId = lastRound ? tabataExerciseForRound(b, 1)! : tabataExerciseForRound(b, r + 1)!
          const nk = b.slots.findIndex((s) => s.exerciseId === nextId)
          const restS = lastRound ? t.restBetweenTabatasS : t.restS
          if (restS > 0)
            out.push({
              ...common,
              kind: 'REST',
              durationS: restS,
              round: lastRound ? 1 : r + 1,
              tabata: lastRound ? tb + 1 : tb,
              exerciseId: nextId,
              slotIndex: nk,
              targetWeightKg: b.slots[nk]?.targetWeightKg ?? null,
              setNumber: (setCount.get(nk) ?? 0) + 1,
              restReason: lastRound ? 'tabata' : 'exercise',
            })
        }
      }
    }

    // Short breather before the next block.
    const nextBlock = blocks[bi + 1]
    if (nextBlock) {
      const first = nextBlock.method === 'TABATA' ? tabataExerciseForRound(nextBlock, 1)! : nextBlock.slots[0].exerciseId
      const fs = nextBlock.slots.find((s) => s.exerciseId === first)!
      out.push({
        kind: 'REST',
        durationS: BETWEEN_BLOCKS_SECONDS,
        canFinishEarly: false,
        blockIndex: def.blocks.indexOf(nextBlock),
        blockName: nextBlock.name?.trim() || `Block ${bi + 2}`,
        method: nextBlock.method,
        round: 1,
        roundsTotal: nextBlock.method === 'TABATA' ? ({ ...DEFAULT_TABATA, ...nextBlock.tabata }).rounds : nextBlock.rounds,
        tabata: 1,
        tabatasTotal: nextBlock.method === 'TABATA' ? ({ ...DEFAULT_TABATA, ...nextBlock.tabata }).count : 1,
        exerciseId: first,
        slotIndex: nextBlock.slots.indexOf(fs),
        mode: nextBlock.method === 'TABATA' ? 'TIME' : fs.mode,
        repMin: fs.repMin ?? null,
        repMax: fs.repMax ?? null,
        targetWeightKg: fs.targetWeightKg ?? null,
        setNumber: 1,
        logAfter: false,
        tabataLogAfter: false,
        restReason: 'block',
      })
    }
  })

  if (out.length && prepS > 0) {
    const first = out[0]
    out.unshift({ ...first, kind: 'PREP', durationS: prepS, canFinishEarly: false, logAfter: false, tabataLogAfter: false, restReason: undefined })
  }
  return out
}
