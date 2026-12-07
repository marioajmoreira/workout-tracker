import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../data/db'
import { save } from '../data/repo'
import { ownedWeights } from '../domain/library'
import { MUSCLE_LABELS } from '../domain/muscles'
import {
  addBlock, blockSeconds, duplicateBlock, formatDuration, moveBlock, moveSlot, moveSlotToBlock, removeBlock, removeSlot,
  routineSeconds, setMethod, slotWorkSeconds, updateBlock, updateSlot, updateTabata, validateRoutine, DEFAULT_TABATA,
} from '../domain/routine'
import type { Block, Equipment, Exercise, Muscle, Routine, Slot, SlotMode } from '../domain/types'
import { Screen, Segmented, Stepper, useDraft, useProfile, type Draft } from './common'

export function draftToRoutine(d: Pick<Draft, 'routineId' | 'name' | 'def'>): Omit<Routine, 'updated_at' | 'id' | 'deleted'> & { id?: string } {
  return { ...(d.routineId ? { id: d.routineId } : {}), name: d.name.trim() || 'Untitled playlist', definition: d.def }
}

function slotSummary(s: Slot, b: Block) {
  const w = s.targetWeightKg ? ` · ${s.targetWeightKg} kg` : ''
  if (b.method === 'TABATA') return `${b.tabata?.workS ?? 20}s work${w}`
  const rest = s.restAfterS !== undefined ? ` · rest ${s.restAfterS}s` : ''
  if (s.mode === 'TIME') return `${slotWorkSeconds(s, b)}s work${w}${rest}`
  if (s.mode === 'REPS_IN_TIME') return `${s.repMax} reps in ${s.timeCapS}s${w}${rest}`
  return `${s.repMin}–${s.repMax} reps${w}${rest}`
}

const iconBtn = 'w-11 h-11 shrink-0 rounded-xl bg-neutral-800 font-bold disabled:opacity-30'

export function PlaylistScreen() {
  const { draft, setDraft, reset } = useDraft()
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? []
  const equipment = useLiveQuery(() => db.equipment.toArray(), []) ?? []
  const [profile] = useProfile()
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const nav = useNavigate()
  const [errors, setErrors] = useState<string[]>([])
  const [open, setOpen] = useState<string | null>(null) // "block:slot" being edited

  const def = draft.def
  const setDef = (d: typeof def) => setDraft({ ...draft, def: d })
  const covered = [...new Set(def.blocks.flatMap((b) => b.slots.flatMap((s) => byId.get(s.exerciseId)?.primary_muscles ?? [])))] as Muscle[]

  const onSave = async () => {
    const errs = validateRoutine(draft.name, def)
    setErrors(errs)
    if (errs.length) return
    await save<Routine>('routines', draftToRoutine(draft) as Routine)
    reset()
    nav('/')
  }

  return (
    <Screen title={draft.routineId ? 'Edit playlist' : 'New playlist'} back="/library" actionBar>
      <label className="flex flex-col gap-1 text-xs text-neutral-400">
        Name
        <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="min-h-12 rounded-xl border border-neutral-700 bg-neutral-900 px-3 text-lg font-bold text-white" />
      </label>
      <p className="text-sm text-neutral-400">
        {formatDuration(routineSeconds(def))} · Covers: {covered.length ? covered.map((m) => MUSCLE_LABELS[m]).join(', ') : 'nothing yet'}
      </p>

      {def.blocks.map((b, i) => (
        <BlockCard
          key={i}
          block={b}
          index={i}
          count={def.blocks.length}
          byId={byId}
          equipment={equipment}
          profile={profile}
          open={open}
          setOpen={setOpen}
          onChange={setDef}
          def={def}
          onAddExercises={() => {
            setDraft({ ...draft, target: i })
            nav('/library')
          }}
        />
      ))}

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setDef(addBlock(def, 'INTERVAL'))} className="min-h-14 rounded-2xl border border-dashed border-neutral-600 font-semibold">
          + Interval block
        </button>
        <button onClick={() => setDef(addBlock(def, 'TABATA'))} className="min-h-14 rounded-2xl border border-dashed border-neutral-600 font-semibold">
          + Tabata block
        </button>
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="p-3 rounded-xl bg-red-950/60 border border-red-900 text-sm text-red-200">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="fixed left-3 right-3 bottom-20 max-w-3xl mx-auto grid grid-cols-[1fr_2fr] gap-2">
        <button
          onClick={() => {
            if (confirm('Discard changes to this playlist?')) {
              reset()
              nav('/')
            }
          }}
          className="min-h-16 rounded-2xl bg-neutral-800 font-bold"
        >
          Discard
        </button>
        <button onClick={onSave} className="min-h-16 rounded-2xl bg-red-600 text-white font-bold text-lg">
          Save playlist
        </button>
      </div>
    </Screen>
  )
}

function BlockCard(props: {
  block: Block
  index: number
  count: number
  def: Draft['def']
  byId: Map<string, Exercise>
  equipment: Equipment[]
  profile: 'Home' | 'Gym'
  open: string | null
  setOpen: (k: string | null) => void
  onChange: (d: Draft['def']) => void
  onAddExercises: () => void
}) {
  const { block: b, index: i, count, def, byId, onChange } = props
  const [showSettings, setShowSettings] = useState(false)
  const t = { ...DEFAULT_TABATA, ...b.tabata }
  const settingsSummary =
    b.method === 'TABATA'
      ? `${t.workS}s / ${t.restS}s × ${t.rounds}${t.count > 1 ? ` × ${t.count} Tabatas` : ''} · ${t.cycle === 'ROTATE' ? 'rotate exercises' : 'repeat one'}`
      : `${b.rounds} rounds · ${b.restBetweenExercisesS}s between exercises · ${b.restBetweenRoundsS}s between rounds`

  return (
    <section aria-label={b.name || `Block ${i + 1}`} className="flex flex-col gap-3 p-3 rounded-3xl bg-neutral-900 border border-neutral-800">
      <div className="flex items-center gap-1.5">
        <input
          aria-label="Block name"
          value={b.name ?? ''}
          placeholder={`Block ${i + 1}`}
          onChange={(e) => onChange(updateBlock(def, i, { name: e.target.value }))}
          className="flex-1 min-w-0 min-h-11 rounded-xl bg-neutral-950 border border-neutral-800 px-3 font-bold"
        />
        <button aria-label="Move block up" disabled={i === 0} onClick={() => onChange(moveBlock(def, i, -1))} className={iconBtn}>↑</button>
        <button aria-label="Move block down" disabled={i === count - 1} onClick={() => onChange(moveBlock(def, i, 1))} className={iconBtn}>↓</button>
        <button aria-label="Duplicate block" onClick={() => onChange(duplicateBlock(def, i))} className={iconBtn}>⧉</button>
        <button
          aria-label="Delete block"
          disabled={count === 1}
          onClick={() => {
            if (!b.slots.length || confirm(`Delete ${b.name || 'this block'} and its ${b.slots.length} exercises?`)) onChange(removeBlock(def, i))
          }}
          className={`${iconBtn} text-red-300`}
        >
          ×
        </button>
      </div>

      <Segmented
        label="Timer method"
        value={b.method}
        options={[
          { value: 'INTERVAL', label: 'Interval' },
          { value: 'TABATA', label: 'Tabata' },
        ]}
        onChange={(m) => onChange(setMethod(def, i, m))}
      />

      <button onClick={() => setShowSettings(!showSettings)} aria-expanded={showSettings} className="flex justify-between items-center gap-2 min-h-11 text-left text-sm text-neutral-300">
        <span>
          {settingsSummary} · {formatDuration(blockSeconds(b))}
        </span>
        <span className="text-red-400 font-semibold shrink-0">{showSettings ? 'Done' : 'Settings'}</span>
      </button>

      {showSettings && (
        <div className="flex flex-col gap-2 p-3 rounded-2xl bg-neutral-950/60">
          {b.method === 'INTERVAL' ? (
            <>
              <Row label="Rounds"><Stepper label="rounds" value={b.rounds} min={1} max={30} onChange={(v) => onChange(updateBlock(def, i, { rounds: v }))} /></Row>
              <Row label="Rest between exercises"><Stepper label="rest between exercises" value={b.restBetweenExercisesS} min={0} max={600} step={5} unit="s" onChange={(v) => onChange(updateBlock(def, i, { restBetweenExercisesS: v }))} /></Row>
              <Row label="Rest between rounds"><Stepper label="rest between rounds" value={b.restBetweenRoundsS} min={0} max={900} step={15} unit="s" onChange={(v) => onChange(updateBlock(def, i, { restBetweenRoundsS: v }))} /></Row>
              <Row label="Default work (timed exercises)"><Stepper label="default work time" value={b.workS ?? 40} min={5} max={600} step={5} unit="s" onChange={(v) => onChange(updateBlock(def, i, { workS: v }))} /></Row>
            </>
          ) : (
            <>
              <Row label="Work"><Stepper label="work" value={t.workS} min={5} max={120} step={5} unit="s" onChange={(v) => onChange(updateTabata(def, i, { workS: v }))} /></Row>
              <Row label="Rest"><Stepper label="rest" value={t.restS} min={0} max={120} step={5} unit="s" onChange={(v) => onChange(updateTabata(def, i, { restS: v }))} /></Row>
              <Row label="Rounds"><Stepper label="rounds" value={t.rounds} min={1} max={30} onChange={(v) => onChange(updateTabata(def, i, { rounds: v }))} /></Row>
              <Row label="Number of Tabatas"><Stepper label="number of Tabatas" value={t.count} min={1} max={10} onChange={(v) => onChange(updateTabata(def, i, { count: v }))} /></Row>
              {t.count > 1 && (
                <Row label="Rest between Tabatas"><Stepper label="rest between Tabatas" value={t.restBetweenTabatasS} min={0} max={600} step={15} unit="s" onChange={(v) => onChange(updateTabata(def, i, { restBetweenTabatasS: v }))} /></Row>
              )}
              <Segmented
                label="Exercise order"
                value={t.cycle}
                options={[
                  { value: 'ROTATE', label: 'Rotate A, B, C…' },
                  { value: 'REPEAT', label: 'Repeat the first' },
                ]}
                onChange={(cycle) => onChange(updateTabata(def, i, { cycle }))}
              />
            </>
          )}
        </div>
      )}

      <ol className="flex flex-col gap-2">
        {b.slots.length === 0 && <li className="text-sm text-neutral-400">No exercises yet.</li>}
        {b.slots.map((s, k) => {
          const ex = byId.get(s.exerciseId)
          const key = `${i}:${k}`
          const isOpen = props.open === key
          return (
            <li key={`${s.exerciseId}-${k}`} className="flex flex-col gap-2 p-2.5 rounded-2xl bg-neutral-950/70">
              <div className="flex items-center gap-1.5">
                <span className="w-6 font-display text-lg font-bold text-red-400">{k + 1}</span>
                <button onClick={() => props.setOpen(isOpen ? null : key)} aria-expanded={isOpen} className="flex-1 min-w-0 min-h-11 flex flex-col text-left">
                  <span className="font-semibold truncate">{ex?.name ?? 'Removed exercise'}</span>
                  <span className="text-xs text-neutral-400">{slotSummary(s, b)}</span>
                </button>
                <button aria-label={`Move ${ex?.name} up`} disabled={k === 0} onClick={() => onChange(moveSlot(def, i, k, -1))} className={iconBtn}>↑</button>
                <button aria-label={`Move ${ex?.name} down`} disabled={k === b.slots.length - 1} onClick={() => onChange(moveSlot(def, i, k, 1))} className={iconBtn}>↓</button>
                <button aria-label={`Remove ${ex?.name}`} onClick={() => onChange(removeSlot(def, i, k))} className={`${iconBtn} text-red-300 text-xl`}>×</button>
              </div>
              {isOpen && (
                <SlotEditor
                  slot={s}
                  block={b}
                  exercise={ex}
                  weights={ex ? ownedWeights(props.equipment, props.profile, ex.equipment_type) : []}
                  onChange={(patch) => onChange(updateSlot(def, i, k, patch))}
                  canMoveUp={i > 0}
                  canMoveDown={i < count - 1}
                  onMoveBlock={(d) => {
                    onChange(moveSlotToBlock(def, i, k, d))
                    props.setOpen(null)
                  }}
                />
              )}
            </li>
          )
        })}
      </ol>
      <button onClick={props.onAddExercises} className="min-h-12 rounded-xl bg-neutral-800 font-semibold text-red-400">
        + Add exercises to this block
      </button>
    </section>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between items-center gap-3 text-sm text-neutral-300">
      <span>{label}</span>
      {children}
    </div>
  )
}

function SlotEditor(props: {
  slot: Slot
  block: Block
  exercise?: Exercise
  weights: number[]
  onChange: (p: Partial<Slot>) => void
  canMoveUp: boolean
  canMoveDown: boolean
  onMoveBlock: (d: -1 | 1) => void
}) {
  const { slot: s, block: b, weights, onChange } = props
  const [kgText, setKgText] = useState(s.targetWeightKg?.toString() ?? '')
  const loaded = props.exercise && props.exercise.equipment_type !== 'bodyweight'

  return (
    <div className="flex flex-col gap-3 p-3 rounded-xl bg-neutral-900">
      {b.method === 'INTERVAL' ? (
        <>
          <Segmented<SlotMode>
            label="Mode"
            value={s.mode}
            options={[
              { value: 'REPS', label: 'Reps' },
              { value: 'TIME', label: 'Time' },
              { value: 'REPS_IN_TIME', label: 'Reps in time' },
            ]}
            onChange={(mode) => onChange({ mode })}
          />
          {s.mode === 'REPS' && (
            <>
              <Row label="Reps from"><Stepper label="minimum reps" value={s.repMin ?? 8} min={1} max={100} onChange={(v) => onChange({ repMin: v, repMax: Math.max(v, s.repMax ?? v) })} /></Row>
              <Row label="to"><Stepper label="maximum reps" value={s.repMax ?? 12} min={s.repMin ?? 1} max={100} onChange={(v) => onChange({ repMax: v })} /></Row>
              <p className="text-xs text-neutral-500">Work is open-ended: tap DONE when the set is finished.</p>
            </>
          )}
          {s.mode === 'TIME' && <Row label="Work"><Stepper label="work time" value={s.workS ?? b.workS ?? 40} min={5} max={600} step={5} unit="s" onChange={(v) => onChange({ workS: v })} /></Row>}
          {s.mode === 'REPS_IN_TIME' && (
            <>
              <Row label="Rep target"><Stepper label="rep target" value={s.repMax ?? 15} min={1} max={200} onChange={(v) => onChange({ repMax: v })} /></Row>
              <Row label="Time cap"><Stepper label="time cap" value={s.timeCapS ?? 60} min={10} max={900} step={5} unit="s" onChange={(v) => onChange({ timeCapS: v })} /></Row>
            </>
          )}
          <Row label={s.restAfterS === undefined ? `Rest after (block: ${b.restBetweenExercisesS}s)` : 'Rest after this one'}>
            {s.restAfterS === undefined ? (
              <button onClick={() => onChange({ restAfterS: b.restBetweenExercisesS })} className="min-h-11 px-3 rounded-xl bg-neutral-800 font-semibold">
                Customise
              </button>
            ) : (
              <span className="flex items-center gap-1">
                <Stepper label="rest after" value={s.restAfterS} min={0} max={600} step={5} unit="s" onChange={(v) => onChange({ restAfterS: v })} />
                <button aria-label="Use block rest" onClick={() => onChange({ restAfterS: undefined })} className="min-h-11 px-2 text-xs text-neutral-400">
                  Reset
                </button>
              </span>
            )}
          </Row>
        </>
      ) : (
        <p className="text-xs text-neutral-400">Tabata timing comes from the block settings.</p>
      )}

      {loaded && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-neutral-300">Target weight</span>
          {weights.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              <button aria-pressed={s.targetWeightKg === undefined} onClick={() => onChange({ targetWeightKg: undefined })} className={`min-h-11 px-3 rounded-xl text-sm font-semibold ${s.targetWeightKg === undefined ? 'bg-neutral-200 text-neutral-950' : 'border border-neutral-700'}`}>
                Last time
              </button>
              {weights.map((w) => (
                <button key={w} aria-pressed={s.targetWeightKg === w} onClick={() => onChange({ targetWeightKg: w })} className={`min-h-11 min-w-12 px-2 rounded-xl text-sm font-bold ${s.targetWeightKg === w ? 'bg-red-600 text-white' : 'border border-neutral-700'}`}>
                  {w}
                </button>
              ))}
            </div>
          ) : (
            <label className="flex items-center gap-2 text-sm text-neutral-400">
              <input
                inputMode="decimal"
                value={kgText}
                placeholder="Last time"
                onChange={(e) => {
                  setKgText(e.target.value)
                  const n = Number(e.target.value.replace(',', '.'))
                  onChange({ targetWeightKg: e.target.value.trim() && Number.isFinite(n) && n >= 0 ? n : undefined })
                }}
                className="w-28 min-h-11 rounded-xl border border-neutral-700 bg-neutral-950 px-3 text-base font-bold text-white"
              />
              kg
            </label>
          )}
        </div>
      )}

      {(props.canMoveUp || props.canMoveDown) && (
        <div className="grid grid-cols-2 gap-2">
          <button disabled={!props.canMoveUp} onClick={() => props.onMoveBlock(-1)} className="min-h-11 rounded-xl bg-neutral-800 text-sm font-semibold disabled:opacity-30">
            ↑ To block above
          </button>
          <button disabled={!props.canMoveDown} onClick={() => props.onMoveBlock(1)} className="min-h-11 rounded-xl bg-neutral-800 text-sm font-semibold disabled:opacity-30">
            ↓ To block below
          </button>
        </div>
      )}
    </div>
  )
}
