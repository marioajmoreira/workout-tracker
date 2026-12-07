import { describe, expect, it } from 'vitest'
import { SEED_ROUTINES } from '../data/seed'
import {
  addBlock, addSlots, blockSeconds, duplicateBlock, exerciseIds, formatDuration, moveBlock, moveSlot, moveSlotToBlock,
  newBlock, normaliseSlot, removeBlock, removeSlot, routineSeconds, setMethod, tabataExerciseForRound, updateSlot,
  updateTabata, validateRoutine,
} from '../domain/routine'
import type { RoutineDefinition } from '../domain/types'

const slot = (id: string) => ({ exerciseId: id, mode: 'REPS' as const, repMin: 8, repMax: 12 })
const twoBlocks = (): RoutineDefinition => ({
  blocks: [
    { ...newBlock('INTERVAL', 'Strength'), slots: [slot('a'), slot('b'), slot('c')] },
    { ...newBlock('TABATA', 'Finisher'), slots: [{ exerciseId: 'd', mode: 'TIME' }, { exerciseId: 'e', mode: 'TIME' }] },
  ],
})

describe('routine builder', () => {
  it('adds, duplicates, moves and removes blocks without mutating the input', () => {
    const def = twoBlocks()
    const before = JSON.stringify(def)
    const added = addBlock(def, 'TABATA')
    expect(added.blocks).toHaveLength(3)
    expect(added.blocks[2]).toMatchObject({ method: 'TABATA', tabata: { workS: 20, restS: 10, rounds: 8 } })
    const dup = duplicateBlock(def, 0)
    expect(dup.blocks.map((b) => b.name)).toEqual(['Strength', 'Strength (copy)', 'Finisher'])
    dup.blocks[1].slots[0].exerciseId = 'changed'
    expect(dup.blocks[0].slots[0].exerciseId).toBe('a') // deep copy
    expect(moveBlock(def, 1, -1).blocks.map((b) => b.name)).toEqual(['Finisher', 'Strength'])
    expect(moveBlock(def, 0, -1)).toBe(def)
    expect(removeBlock(def, 0).blocks.map((b) => b.name)).toEqual(['Finisher'])
    expect(JSON.stringify(def)).toBe(before)
  })

  it('reorders slots inside a block and moves them between blocks', () => {
    const def = twoBlocks()
    expect(moveSlot(def, 0, 2, -1).blocks[0].slots.map((s) => s.exerciseId)).toEqual(['a', 'c', 'b'])
    const down = moveSlotToBlock(def, 0, 2, 1)
    expect(down.blocks[0].slots.map((s) => s.exerciseId)).toEqual(['a', 'b'])
    expect(down.blocks[1].slots.map((s) => s.exerciseId)).toEqual(['c', 'd', 'e'])
    const up = moveSlotToBlock(def, 1, 0, -1)
    expect(up.blocks[0].slots.map((s) => s.exerciseId)).toEqual(['a', 'b', 'c', 'd'])
    expect(moveSlotToBlock(def, 0, 0, -1)).toBe(def)
    expect(removeSlot(def, 0, 1).blocks[0].slots.map((s) => s.exerciseId)).toEqual(['a', 'c'])
    expect(addSlots(def, 1, [slot('f')]).blocks[1].slots).toHaveLength(3)
  })

  it('switching a block to Tabata keeps its exercises and uses Tabata defaults', () => {
    const t = setMethod(twoBlocks(), 0, 'TABATA')
    expect(t.blocks[0]).toMatchObject({ method: 'TABATA', name: 'Strength', tabata: { workS: 20, restS: 10, rounds: 8 } })
    expect(t.blocks[0].slots.map((s) => s.exerciseId)).toEqual(['a', 'b', 'c'])
    const back = setMethod(t, 0, 'INTERVAL')
    expect(back.blocks[0]).toMatchObject({ method: 'INTERVAL', rounds: 3, restBetweenExercisesS: 30, restBetweenRoundsS: 90 })
  })

  it('edits slots per mode and keeps rep ranges the right way round', () => {
    let def = updateSlot(twoBlocks(), 0, 0, { mode: 'TIME' })
    expect(def.blocks[0].slots[0]).toMatchObject({ mode: 'TIME', workS: 40 })
    def = updateSlot(def, 0, 1, { repMin: 15 })
    expect(def.blocks[0].slots[1]).toMatchObject({ repMin: 15, repMax: 15 })
    def = updateSlot(def, 0, 2, { mode: 'REPS_IN_TIME' })
    expect(def.blocks[0].slots[2]).toMatchObject({ mode: 'REPS_IN_TIME', timeCapS: 60 })
    expect(normaliseSlot({ exerciseId: 'x', mode: 'REPS' })).toMatchObject({ repMin: 8, repMax: 12 })
  })

  it('Tabata settings: rounds follow the Tabata config; rotate or repeat exercises', () => {
    const def = updateTabata(twoBlocks(), 1, { rounds: 6, cycle: 'ROTATE' })
    const b = def.blocks[1]
    expect(b.rounds).toBe(6)
    expect([1, 2, 3, 4].map((r) => tabataExerciseForRound(b, r))).toEqual(['d', 'e', 'd', 'e'])
    const rep = updateTabata(def, 1, { cycle: 'REPEAT' }).blocks[1]
    expect([1, 2, 3].map((r) => tabataExerciseForRound(rep, r))).toEqual(['d', 'd', 'd'])
  })

  it('estimates durations', () => {
    // Classic Tabata: 8 x (20 + 10) minus the final rest = 230s.
    expect(blockSeconds({ ...newBlock('TABATA'), slots: [slot('a')] })).toBe(230)
    // Two Tabatas with 60s between: 2 x 230 + 60.
    expect(blockSeconds({ ...newBlock('TABATA'), slots: [slot('a')], tabata: { workS: 20, restS: 10, rounds: 8, count: 2, restBetweenTabatasS: 60, cycle: 'ROTATE' } })).toBe(520)
    // Interval, 3 slots of up to 12 reps (36s each), 30s between, 3 rounds, 90s between rounds.
    const strength = twoBlocks().blocks[0]
    expect(blockSeconds(strength)).toBe(3 * (36 * 3 + 30 * 2) + 2 * 90)
    // A per-slot rest override replaces the block rest after that slot.
    const custom = { ...strength, slots: [{ ...slot('a'), restAfterS: 60 }, slot('b')] }
    expect(blockSeconds(custom)).toBe(3 * (36 + 60 + 36) + 2 * 90)
    expect(blockSeconds(newBlock())).toBe(0)
    expect(routineSeconds(twoBlocks())).toBe(blockSeconds(twoBlocks().blocks[0]) + 230)
    expect(formatDuration(45)).toBe('45s')
    expect(formatDuration(1320)).toBe('about 22 min')
  })

  it('validates before saving', () => {
    expect(validateRoutine('', { blocks: [] })).toEqual(['Give the playlist a name.', 'Add at least one block.'])
    expect(validateRoutine('X', { blocks: [newBlock()] })).toEqual(['Block has no exercises.'])
    const bad = { blocks: [{ ...newBlock(), slots: [{ exerciseId: 'a', mode: 'REPS' as const, repMin: 12, repMax: 8 }] }] }
    expect(validateRoutine('X', bad)[0]).toContain('rep range')
    expect(validateRoutine('X', twoBlocks())).toEqual([])
    for (const r of SEED_ROUTINES) expect(validateRoutine(r.name, r.definition)).toEqual([])
  })

  it('lists every exercise used', () => {
    expect([...exerciseIds(twoBlocks())]).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})
