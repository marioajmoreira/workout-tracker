import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { db } from '../data/db'
import { ownedWeights } from '../domain/library'
import type { Equipment, Exercise, Feel, Routine, SetLog } from '../domain/types'
import { applySettings, countdownCues, dueCues, startCue, type CueContext, type CueSettings } from '../player/cues'
import { addSeconds, advance, displaySeconds, done, elapsedMs, pause, resume, skip, startEngine, type EngineState, type PhaseEnd } from '../player/engine'
import { beep, keepAwake, play, say, unlockAudio } from '../player/output'
import {
  buildSet, clearActive, endSession, lastTimes, loadActive, loadCueSettings, saveActive, saveSet, sessionVolume, startSession,
  type ActiveWorkout, type LastTime,
} from '../player/session'
import { compileTimeline, type Phase } from '../player/timeline'
import { syncNow } from '../sync/controller'
import { syncGate } from '../sync/engine'
import { useProfile } from './common'
import { defaultDeviceName } from './SettingsScreen'
import { exerciseSets, hintFor } from './Performance'
import type { Hint } from '../domain/performance'

const pad = (n: number) => String(n).padStart(2, '0')
const fmt = (sec: number) =>
  sec >= 3600 ? `${Math.floor(sec / 3600)}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}` : sec >= 60 ? `${Math.floor(sec / 60)}:${pad(sec % 60)}` : String(sec)

interface Loaded {
  routine: Routine
  exercises: Map<string, Exercise>
  equipment: Equipment[]
  last: Map<string, LastTime>
  cues: CueSettings
  device: string
  /** Progression suggestion per exercise, from sessions before this one. */
  hints: Map<string, Hint>
}

export function PlayerScreen() {
  const { routineId = '' } = useParams()
  const nav = useNavigate()
  const [profile] = useProfile()
  const [data, setData] = useState<Loaded | null>(null)
  const [active, setActive] = useState<ActiveWorkout | null>(null)
  const [now, setNow] = useState(Date.now())
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [summary, setSummary] = useState<{ sets: number; volume: number; minutes: number } | null>(null)
  const fired = useRef(new Set<string>())
  const lastIndex = useRef(-1)
  const finishing = useRef(false)

  // ---------- Load everything, and pick up a workout already in progress ----------
  useEffect(() => {
    void (async () => {
      const routine = await db.routines.get(routineId)
      if (!routine) return nav('/', { replace: true })
      const ex = await db.exercises.toArray()
      const ids = routine.definition.blocks.flatMap((b) => b.slots.map((s) => s.exerciseId))
      const equipment = await db.equipment.toArray()
      const byId = new Map(ex.map((e) => [e.id, e]))
      const hints = new Map<string, Hint>()
      for (const id of new Set(ids)) {
        const e = byId.get(id)
        if (e) hints.set(id, hintFor(await exerciseSets(id), equipment, profile, e))
      }
      setData({
        hints,
        routine,
        exercises: new Map(ex.map((e) => [e.id, e])),
        equipment: await db.equipment.toArray(),
        last: await lastTimes(db, ids),
        cues: await loadCueSettings(db),
        device: ((await db.kv.get('device'))?.value as string) ?? defaultDeviceName(),
      })
      const saved = await loadActive(db)
      if (saved && saved.routineId === routineId) {
        setActive(saved)
        lastIndex.current = saved.engine.index // don't replay the start cue of the current phase
      }
    })()
  }, [routineId, nav]) // eslint-disable-line react-hooks/exhaustive-deps

  const def = active?.definition ?? data?.routine.definition
  const phases = useMemo(() => (def ? compileTimeline(def) : []), [def])

  // Persist the workout whenever its state changes (not on every tick).
  useEffect(() => {
    if (active) void saveActive(db, active)
  }, [active])

  // ---------- Tick: only redraws and fires cues; time always comes from timestamps ----------
  const running = !!active && !active.engine.finished
  useEffect(() => {
    if (!running) return
    syncGate.timerActive = true
    keepAwake(true)
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => {
      clearInterval(id)
    }
  }, [running])

  const ctx: CueContext | null = data
    ? {
        name: (id) => data.exercises.get(id)?.name ?? 'next exercise',
        weight: (id) => phases.find((p) => p.exerciseId === id && p.targetWeightKg)?.targetWeightKg ?? data.hints.get(id)?.weight ?? data.last.get(id)?.weight ?? null,
      }
    : null

  const onEnded = (a: ActiveWorkout, ended: PhaseEnd[], st: EngineState, t: number): ActiveWorkout => {
    let next = { ...a, engine: st }
    for (const e of ended) {
      const p = phases[e.index]
      if (p.kind === 'WORK' && p.logAfter && e.endedBy !== 'skip') next = { ...next, pendingLogs: [...next.pendingLogs, { index: e.index, endedAt: e.endedAt, elapsedMs: e.elapsedMs }] }
      if (p.tabataLogAfter && !next.pendingTabata.includes(p.blockIndex)) next = { ...next, pendingTabata: [...next.pendingTabata, p.blockIndex] }
    }
    // Logging happens during the rest. With no rest to log in, hold the clock until the sheet is closed.
    const cur = phases[next.engine.index]
    if ((next.pendingLogs.length || next.pendingTabata.length) && cur && cur.kind !== 'REST' && next.engine.pausedAt === null && !next.engine.finished) {
      next = { ...next, engine: pause(next.engine, t), heldForLog: true }
    }
    return next
  }

  // Advance through phases + cues on each tick.
  useEffect(() => {
    if (!active || !data || !ctx || active.engine.finished) return
    const r = advance(phases, active.engine, now)
    let a = active
    if (r.ended.length) a = onEnded(active, r.ended, r.state, now)
    else if (r.state !== active.engine) a = { ...active, engine: r.state }
    if (a !== active) setActive(a)

    const st = a.engine
    if (st.finished) return
    const p = phases[st.index]
    const cues = data.cues
    if (st.index !== lastIndex.current) {
      lastIndex.current = st.index
      fired.current = new Set()
      if (now - st.phaseStart < 1500 && st.pausedAt === null) play(applySettings(startCue(p, phases[st.index - 1], ctx), cues))
    }
    if (st.pausedAt !== null || p.durationS === null) return
    const remaining = (p.durationS * 1000 + st.extraMs - elapsedMs(st, now)) / 1000
    const { play: toPlay, drop } = dueCues(countdownCues(p, cues), remaining, fired.current)
    drop.forEach((c) => fired.current.add(c.id))
    toPlay.forEach((c) => {
      fired.current.add(c.id)
      play(applySettings(c, cues))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now])

  const act = (f: (st: EngineState, t: number) => { state: EngineState; ended: PhaseEnd[] } | EngineState) => {
    if (!active) return
    unlockAudio()
    const t = Date.now()
    const res = f(active.engine, t)
    const next = 'ended' in res ? onEnded(active, res.ended, res.state, t) : { ...active, engine: res }
    setActive(next)
    setNow(t)
  }

  const begin = async () => {
    if (!data) return
    unlockAudio()
    const session = await startSession(db, data.routine, profile, data.device)
    const t = Date.now()
    lastIndex.current = -1
    setActive({ routineId, routineName: data.routine.name, sessionId: session.id, definition: data.routine.definition, engine: startEngine(t), pendingLogs: [], pendingTabata: [] })
    setNow(t)
  }

  const closeLog = (a: ActiveWorkout, patch: Partial<ActiveWorkout>) => {
    let next = { ...a, ...patch }
    if (next.heldForLog && !next.pendingLogs.length && !next.pendingTabata.length) {
      next = { ...next, heldForLog: false, engine: resume(next.engine, Date.now()) }
      lastIndex.current = -1 // announce the phase we were holding at
    }
    setActive(next)
  }

  // Finish once the last phase is over and nothing is left to log.
  useEffect(() => {
    if (active?.engine.finished && !active.pendingLogs.length && !active.pendingTabata.length) void finish(active)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  async function finish(a: ActiveWorkout) {
    if (finishing.current) return
    finishing.current = true
    keepAwake(false)
    syncGate.timerActive = false
    if (data?.cues.beeps) beep('finish')
    if (data?.cues.voice) say('Workout complete')
    await endSession(db, a.sessionId, [...new Set(a.definition.blocks.map((b) => b.method))])
    const sets = await db.sets.where('session_id').equals(a.sessionId).toArray()
    setSummary({ sets: sets.filter((s) => !s.deleted).length, volume: Math.round(sessionVolume(sets, data!.exercises)), minutes: Math.round((Date.now() - a.engine.startedAt) / 60000) })
    await clearActive(db)
    void syncNow(false) // session end: push the outbox
  }

  const endNow = async () => {
    if (!active) return
    setConfirmEnd(false)
    // Anything still waiting to be logged is offered first; then the summary.
    setActive({ ...active, heldForLog: false, engine: { ...active.engine, finished: true } })
  }

  // Leaving the screen never leaves the wake lock or sync gate on.
  useEffect(
    () => () => {
      keepAwake(false)
      syncGate.timerActive = false
    },
    [],
  )

  if (!data) return <div className="p-6 text-stone-600">Loading…</div>

  if (summary)
    return (
      <div className="min-h-dvh flex flex-col justify-center gap-6 p-6 max-w-xl mx-auto">
        <h1 className="font-display text-4xl font-bold">Done.</h1>
        <div className="grid grid-cols-3 gap-2">
          <Stat value={String(summary.sets)} label="sets logged" />
          <Stat value={summary.volume.toLocaleString('en-GB')} label="kg volume" />
          <Stat value={String(summary.minutes)} label="minutes" />
        </div>
        <button onClick={() => nav('/', { replace: true })} className="min-h-16 rounded-2xl bg-coral text-coral-ink text-xl font-bold">
          Finish
        </button>
      </div>
    )

  if (!active)
    return (
      <div className="min-h-dvh flex flex-col justify-center gap-6 p-6 max-w-xl mx-auto">
        <p className="text-sm text-stone-600">Ready</p>
        <h1 className="font-display text-3xl font-bold">{data.routine.name}</h1>
        <p className="text-stone-700">
          First: {data.exercises.get(phases[0]?.exerciseId)?.name}. Turn your volume up; cues play over your music.
        </p>
        <button onClick={() => void begin()} className="min-h-24 rounded-3xl bg-coral text-coral-ink font-display text-4xl font-bold">
          START
        </button>
        <button onClick={() => nav(-1)} className="min-h-14 rounded-2xl bg-white font-semibold">
          Back
        </button>
      </div>
    )

  const st = active.engine
  const p: Phase | undefined = phases[Math.min(st.index, phases.length - 1)]
  if (!p) return null
  const shown = displaySeconds(phases, st, now)
  const upFor = Math.floor(elapsedMs(st, now) / 1000)
  const ex = data.exercises.get(p.exerciseId)
  const last = data.last.get(p.exerciseId)
  const nextWork = phases.slice(st.index + 1).find((x) => x.kind === 'WORK')
  const paused = st.pausedAt !== null
  const progress = p.durationS ? Math.min(100, (elapsedMs(st, now) / (p.durationS * 1000 + st.extraMs)) * 100) : 0
  const look = p.kind === 'WORK' ? 'bg-coral text-coral-ink' : p.kind === 'REST' ? 'bg-stone-950 text-white' : 'bg-stone-200 text-stone-950'
  const subtle = p.kind === 'PREP' ? 'bg-black/[0.06]' : p.kind === 'REST' ? 'bg-white/10' : 'bg-black/10'
  const label = p.kind === 'WORK' ? 'WORK' : p.kind === 'REST' ? (p.restReason === 'block' ? 'NEXT BLOCK' : 'REST') : 'GET READY'
  const weightOf = (id: string, ph: Phase) => ph.targetWeightKg ?? data.hints.get(id)?.weight ?? data.last.get(id)?.weight ?? null
  const target = [weightOf(p.exerciseId, p) ? `${weightOf(p.exerciseId, p)} kg` : null, p.mode === 'REPS' && p.repMin ? `${p.repMin}–${p.repMax} reps` : p.mode === 'REPS_IN_TIME' && p.repMax ? `${p.repMax} reps` : null]
    .filter(Boolean)
    .join(' · ')

  const logPhase = active.pendingLogs[0]
  const tabataBlock = !logPhase ? active.pendingTabata[0] : undefined

  return (
    <div className={`min-h-dvh flex flex-col gap-3 p-4 pb-6 ${look}`}>
      <div className="flex justify-between items-center text-sm font-semibold">
        <span>
          {p.blockName} · {p.method === 'TABATA' && p.tabatasTotal > 1 ? `Tabata ${p.tabata}/${p.tabatasTotal} · ` : ''}Round {p.round}/{p.roundsTotal}
        </span>
        <span className={`px-2.5 py-1 rounded-full ${subtle}`}>{p.method}</span>
      </div>

      <div className="flex-1 grid gap-3 md:landscape:grid-cols-2 md:landscape:items-center">
        <div className="flex flex-col items-center justify-center gap-1 py-2">
          <span className="text-lg font-bold tracking-[0.2em]">{paused ? 'PAUSED' : label}</span>
          <span className={`font-display font-bold leading-none tabular-nums ${(shown ?? upFor) >= 600 ? 'text-[5.5rem] md:text-[8rem]' : 'text-[9rem] md:text-[12rem]'}`} aria-live="off">
            {shown === null ? fmt(upFor) : fmt(shown)}
          </span>
          <span className="text-base font-semibold">{shown === null ? 'Tap DONE when the set is finished' : p.canFinishEarly ? 'Tap DONE if you hit the target early' : ' '}</span>
          {p.durationS !== null && (
            <div className={`w-full h-2.5 mt-2 rounded-full overflow-hidden ${subtle}`}>
              <div className="h-full bg-current opacity-80" style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className={`flex flex-col gap-1 p-4 rounded-3xl ${subtle}`}>
            {p.kind !== 'WORK' && <span className="text-xs font-bold tracking-widest">NEXT</span>}
            <span className="font-display text-3xl font-bold leading-tight">{ex?.name ?? '—'}</span>
            {target && <span className="text-xl font-semibold">{target}</span>}
            {last && (last.weight || last.reps) && <span className="text-sm">Last time: {last.weight ? `${last.weight} kg` : ''}{last.weight && last.reps ? ' × ' : ''}{last.reps ? `${last.reps}` : ''} · {new Date(last.date).toLocaleDateString('en-GB')}</span>}
            {p.kind !== 'WORK' && ex?.form_cues && <span className="text-sm">{ex.form_cues.split('\n')[0]}</span>}
          </div>
          {p.kind === 'WORK' && nextWork && (
            <div className="flex justify-between items-center px-4 py-3 rounded-2xl bg-black/80 text-white text-sm">
              <span>
                Next: <strong>{data.exercises.get(nextWork.exerciseId)?.name}</strong>
              </span>
              <strong>{weightOf(nextWork.exerciseId, nextWork) ? `${weightOf(nextWork.exerciseId, nextWork)} kg` : ''}</strong>
            </div>
          )}
        </div>
      </div>

      {(p.durationS === null || p.canFinishEarly) && p.kind === 'WORK' && (
        <button onClick={() => act((s, t) => done(phases, s, t))} disabled={paused} className="min-h-28 rounded-3xl bg-black/85 text-white font-display text-5xl font-bold tracking-wider disabled:opacity-50">
          DONE
        </button>
      )}

      <div className="grid grid-cols-4 gap-2">
        <button onClick={() => act((s, t) => (s.pausedAt === null ? pause(s, t) : resume(s, t)))} className={`min-h-16 rounded-2xl font-bold ${subtle}`}>
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button onClick={() => act((s, t) => skip(phases, s, t))} className={`min-h-16 rounded-2xl font-bold ${subtle}`}>
          Skip
        </button>
        <button onClick={() => act((s) => addSeconds(s, 10))} disabled={p.kind !== 'REST'} className={`min-h-16 rounded-2xl font-bold disabled:opacity-30 ${subtle}`}>
          +10s
        </button>
        <button onClick={() => setConfirmEnd(true)} className={`min-h-16 rounded-2xl font-bold ${subtle}`}>
          End
        </button>
      </div>

      {confirmEnd && (
        <Sheet>
          <h2 className="font-display text-2xl font-bold">End workout?</h2>
          <p className="text-stone-700">Sets you've logged are saved.</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setConfirmEnd(false)} className="min-h-16 rounded-2xl bg-stone-200 font-bold">
              Keep going
            </button>
            <button onClick={() => void endNow()} className="min-h-16 rounded-2xl bg-coral text-coral-ink font-bold">
              End & save
            </button>
          </div>
        </Sheet>
      )}

      {logPhase && (
        <LogSetSheet
          key={logPhase.index}
          phase={phases[logPhase.index]}
          exercise={data.exercises.get(phases[logPhase.index].exerciseId)}
          last={data.last.get(phases[logPhase.index].exerciseId)}
          hint={data.hints.get(phases[logPhase.index].exerciseId)}
          weights={ownedFor(data, profile, phases[logPhase.index].exerciseId)}
          restLeft={p.kind === 'REST' ? shown : null}
          onSave={async (v) => {
            const ph = phases[logPhase.index]
            const e = data.exercises.get(ph.exerciseId)!
            await saveSet(db, buildSet({ phase: ph, exercise: e, sessionId: active.sessionId, device: data.device, endedAt: logPhase.endedAt, elapsedMs: logPhase.elapsedMs, ...v }))
            if (v.weightKg !== null || v.reps !== null) data.last.set(e.id, { weight: v.weightKg, reps: v.reps, date: new Date(logPhase.endedAt).toISOString() })
            closeLog(active, { pendingLogs: active.pendingLogs.slice(1) })
          }}
          onSkip={() => closeLog(active, { pendingLogs: active.pendingLogs.slice(1) })}
        />
      )}

      {tabataBlock !== undefined && (
        <TabataLogSheet
          phases={phases.filter((x) => x.kind === 'WORK' && x.blockIndex === tabataBlock)}
          exercises={data.exercises}
          last={data.last}
          weightsFor={(id) => ownedFor(data, profile, id)}
          onSave={async (rows) => {
            const workPhases = phases.map((x, i) => ({ x, i })).filter(({ x }) => x.kind === 'WORK' && x.blockIndex === tabataBlock)
            for (const [k, { x }] of workPhases.entries()) {
              const e = data.exercises.get(x.exerciseId)!
              const row = rows[k]
              await saveSet(db, buildSet({ phase: x, exercise: e, sessionId: active.sessionId, device: data.device, endedAt: Date.now(), elapsedMs: (x.durationS ?? 0) * 1000, weightKg: row.weightKg, reps: row.reps, feel: row.feel, rpe: null }))
              if (row.weightKg !== null || row.reps !== null) data.last.set(e.id, { weight: row.weightKg, reps: row.reps, date: new Date().toISOString() })
            }
            closeLog(active, { pendingTabata: active.pendingTabata.slice(1) })
          }}
          onSkip={() => closeLog(active, { pendingTabata: active.pendingTabata.slice(1) })}
        />
      )}
    </div>
  )
}

function ownedFor(data: Loaded, profile: 'Home' | 'Gym', exerciseId: string): number[] | null {
  const ex = data.exercises.get(exerciseId)
  if (!ex || ex.equipment_type === 'bodyweight') return null
  const w = ownedWeights(data.equipment, profile, ex.equipment_type)
  return w.length ? w : []
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col p-3 rounded-2xl bg-white">
      <span className="font-display text-3xl font-bold">{value}</span>
      <span className="text-xs text-stone-600">{label}</span>
    </div>
  )
}

export function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end bg-black/50">
      <div role="dialog" aria-modal="true" className="max-h-[92dvh] overflow-y-auto flex flex-col gap-4 p-5 pb-8 rounded-t-3xl bg-stone-50 text-stone-950 max-w-2xl w-full mx-auto">
        {children}
      </div>
    </div>
  )
}

/** Weight picker: snaps to owned bells at home, free entry with ±2.5 kg at the gym. null list = bodyweight. */
function WeightPicker({ weights, value, onChange }: { weights: number[] | null; value: number | null; onChange: (v: number | null) => void }) {
  if (weights === null) return null
  if (weights.length)
    return (
      <div className="grid grid-cols-6 gap-1.5">
        {weights.map((w) => (
          <button key={w} aria-pressed={value === w} onClick={() => onChange(w)} className={`min-h-14 rounded-2xl text-lg font-bold ${value === w ? 'bg-coral text-coral-ink' : 'border border-stone-300 bg-white'}`}>
            {w}
          </button>
        ))}
      </div>
    )
  return <BigStepper label="weight" value={value ?? 0} step={2.5} unit=" kg" onChange={(v) => onChange(v || null)} />
}

function BigStepper({ label, value, onChange, step = 1, unit = '' }: { label: string; value: number; onChange: (v: number) => void; step?: number; unit?: string }) {
  return (
    <div className="grid grid-cols-[80px_1fr_80px] gap-2.5 items-center">
      <button aria-label={`Less ${label}`} onClick={() => onChange(Math.max(0, Math.round((value - step) * 100) / 100))} className="min-h-18 rounded-2xl bg-stone-200 text-4xl font-bold">
        −
      </button>
      <span className="text-center font-display text-5xl font-bold tabular-nums">
        {value}
        <span className="text-xl">{unit}</span>
      </span>
      <button aria-label={`More ${label}`} onClick={() => onChange(Math.round((value + step) * 100) / 100)} className="min-h-18 rounded-2xl bg-stone-200 text-4xl font-bold">
        +
      </button>
    </div>
  )
}

const FEELS: { v: Feel; label: string; on: string }[] = [
  { v: 'EASY', label: 'Easy', on: 'bg-stone-300 text-stone-950' },
  { v: 'OK', label: 'OK', on: 'bg-stone-950 text-white' },
  { v: 'HARD', label: 'Hard', on: 'bg-coral text-coral-ink' },
]

export function FeelPicker({ value, onChange }: { value: Feel | null; onChange: (f: Feel) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {FEELS.map((f) => (
        <button key={f.v} aria-pressed={value === f.v} onClick={() => onChange(f.v)} className={`min-h-16 rounded-2xl text-lg font-bold ${value === f.v ? f.on : 'border border-stone-300 bg-white'}`}>
          {f.label}
        </button>
      ))}
    </div>
  )
}

function LogSetSheet(props: {
  phase: Phase
  exercise?: Exercise
  last?: LastTime
  hint?: Hint
  weights: number[] | null
  restLeft: number | null
  onSave: (v: { weightKg: number | null; reps: number | null; feel: Feel | null; rpe: number | null }) => Promise<void>
  onSkip: () => void
}) {
  const { phase: p, last } = props
  const suggested = props.hint && props.hint.kind !== 'none' ? props.hint.weight : null
  const startWeight = props.weights === null ? null : (p.targetWeightKg ?? suggested ?? last?.weight ?? props.weights[0] ?? null)
  const startReps = last?.reps ?? (p.mode === 'TIME' ? 0 : (p.repMax ?? 10))
  const [weight, setWeight] = useState<number | null>(startWeight)
  const [reps, setReps] = useState(startReps)
  const [feel, setFeel] = useState<Feel | null>('OK')
  const [rpe, setRpe] = useState<number | null>(null)
  const [showRpe, setShowRpe] = useState(false)
  const [busy, setBusy] = useState(false)

  return (
    <Sheet>
      <div className="flex justify-between items-start gap-3">
        <div className="flex flex-col">
          <h2 className="font-display text-2xl font-bold">{props.exercise?.name}</h2>
          <span className="text-sm text-stone-600">
            {last ? `Last time: ${last.weight ?? '—'} kg × ${last.reps ?? '—'} · ${new Date(last.date).toLocaleDateString('en-GB')}` : 'First time logging this'}
            {p.repMin ? ` · target ${p.repMin}–${p.repMax}` : ''}
          </span>
        </div>
        {props.restLeft !== null && <span className="px-3 py-1.5 rounded-full bg-stone-950 text-white font-bold tabular-nums">Rest {props.restLeft}s</span>}
      </div>

      {props.hint && props.hint.kind !== 'none' && <p className="p-3 rounded-xl bg-coral-soft text-sm leading-snug">{props.hint.message}</p>}
      {props.weights !== null && (
        <section className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-widest text-stone-600">Weight{props.weights.length ? ' · your kit' : ''}</span>
          <WeightPicker weights={props.weights} value={weight} onChange={setWeight} />
        </section>
      )}
      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-stone-600">Reps{p.mode === 'TIME' ? ' (optional)' : ''}</span>
        <BigStepper label="reps" value={reps} onChange={setReps} />
      </section>
      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-stone-600">How did it feel?</span>
        <FeelPicker value={feel} onChange={setFeel} />
        {!showRpe ? (
          <button onClick={() => setShowRpe(true)} className="self-start min-h-11 text-sm text-stone-600 underline">
            Add RPE (1–10)
          </button>
        ) : (
          <div className="grid grid-cols-5 gap-1.5">
            {[6, 7, 8, 9, 10].map((n) => (
              <button key={n} aria-pressed={rpe === n} onClick={() => setRpe(rpe === n ? null : n)} className={`min-h-12 rounded-xl font-bold ${rpe === n ? 'bg-stone-900 text-white' : 'border border-stone-300'}`}>
                {n}
              </button>
            ))}
          </div>
        )}
      </section>
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button onClick={props.onSkip} className="min-h-16 rounded-2xl bg-stone-200 font-bold">
          Skip
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await props.onSave({ weightKg: weight, reps: reps > 0 ? reps : null, feel, rpe })
          }}
          className="min-h-16 rounded-2xl bg-coral text-coral-ink text-xl font-bold disabled:opacity-60"
        >
          Save
        </button>
      </div>
    </Sheet>
  )
}

function TabataLogSheet(props: {
  phases: Phase[]
  exercises: Map<string, Exercise>
  last: Map<string, LastTime>
  weightsFor: (exerciseId: string) => number[] | null
  onSave: (rows: { weightKg: number | null; reps: number | null; feel: Feel | null }[]) => Promise<void>
  onSkip: () => void
}) {
  const ids = [...new Set(props.phases.map((p) => p.exerciseId))]
  const [weights, setWeights] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(ids.map((id) => [id, props.weightsFor(id) === null ? null : (props.phases.find((p) => p.exerciseId === id)?.targetWeightKg ?? props.last.get(id)?.weight ?? props.weightsFor(id)?.[0] ?? null)])),
  )
  const [reps, setReps] = useState<number[]>(() => props.phases.map((p) => props.last.get(p.exerciseId)?.reps ?? 0))
  const [feel, setFeel] = useState<Feel | null>('OK')
  const [busy, setBusy] = useState(false)

  return (
    <Sheet>
      <h2 className="font-display text-2xl font-bold">Log the Tabata</h2>
      <p className="text-sm text-stone-600">Optional and quick: weight per exercise, reps per round.</p>
      {ids.map((id) => (
        <section key={id} className="flex flex-col gap-2">
          <span className="font-semibold">{props.exercises.get(id)?.name}</span>
          <WeightPicker weights={props.weightsFor(id)} value={weights[id]} onChange={(v) => setWeights({ ...weights, [id]: v })} />
        </section>
      ))}
      <ol className="flex flex-col gap-1.5">
        {props.phases.map((p, k) => (
          <li key={k} className="flex items-center gap-2">
            <span className="w-16 text-sm text-stone-600">
              {p.tabatasTotal > 1 ? `T${p.tabata} ` : ''}R{p.round}
            </span>
            <span className="flex-1 min-w-0 truncate text-sm">{props.exercises.get(p.exerciseId)?.name}</span>
            <button aria-label={`Fewer reps round ${k + 1}`} onClick={() => setReps(reps.map((r, j) => (j === k ? Math.max(0, r - 1) : r)))} className="w-12 h-12 rounded-xl bg-stone-200 text-2xl font-bold">
              −
            </button>
            <span className="w-10 text-center font-bold tabular-nums">{reps[k]}</span>
            <button aria-label={`More reps round ${k + 1}`} onClick={() => setReps(reps.map((r, j) => (j === k ? r + 1 : r)))} className="w-12 h-12 rounded-xl bg-stone-200 text-2xl font-bold">
              +
            </button>
          </li>
        ))}
      </ol>
      <FeelPicker value={feel} onChange={setFeel} />
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button onClick={props.onSkip} className="min-h-16 rounded-2xl bg-stone-200 font-bold">
          Skip
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await props.onSave(props.phases.map((p, k) => ({ weightKg: weights[p.exerciseId] ?? null, reps: reps[k] > 0 ? reps[k] : null, feel })))
          }}
          className="min-h-16 rounded-2xl bg-coral text-coral-ink text-xl font-bold disabled:opacity-60"
        >
          Save
        </button>
      </div>
    </Sheet>
  )
}

export type { SetLog }
