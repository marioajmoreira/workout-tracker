import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../data/db'
import { save } from '../data/repo'
import type { Feel, HealthSession } from '../domain/types'
import { breathAt, clockElapsedMs, dueTimeCues, HEALTH_LABEL, patternById, PATTERNS, pauseClock, resumeClock, timeCues } from '../health/health'
import { DEFAULT_CUES, type CueSettings } from '../player/cues'
import { beep, keepAwake, say, unlockAudio, vibrate } from '../player/output'
import { loadCueSettings } from '../player/session'
import { syncNow } from '../sync/controller'
import { syncGate } from '../sync/engine'
import { mmss, type ActiveHealth } from './HealthScreen'
import { FeelPicker, Sheet } from './PlayerScreen'
import { defaultDeviceName } from './SettingsScreen'

export function HealthSessionScreen() {
  const nav = useNavigate()
  const [a, setA] = useState<ActiveHealth | null>(null)
  const [cues, setCues] = useState<CueSettings>(DEFAULT_CUES)
  const [now, setNow] = useState(Date.now())
  const [finishing, setFinishing] = useState(false)
  const fired = useRef(new Set<string>())
  const lastStep = useRef('')
  const lastAnnouncement = useRef(0)

  useEffect(() => {
    void (async () => {
      const saved = (await db.kv.get('activeHealth'))?.value as ActiveHealth | undefined
      if (!saved) return nav('/health', { replace: true })
      setCues(await loadCueSettings(db))
      // Coming back to a running session: don't replay announcements that are already past.
      const el = clockElapsedMs(saved.clock, Date.now()) / 1000
      timeCues(saved.type, saved.targetS).forEach((c) => c.at <= el && fired.current.add(c.id))
      setA(saved)
    })()
  }, [nav])

  const update = (next: ActiveHealth) => {
    setA(next)
    void db.kv.put({ key: 'activeHealth', value: next })
  }

  // Keep the screen on, keep sync quiet, tick for display and cues.
  useEffect(() => {
    if (!a) return
    keepAwake(true)
    syncGate.timerActive = true
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => {
      clearInterval(id)
      keepAwake(false)
      syncGate.timerActive = false
    }
  }, [!!a]) // eslint-disable-line react-hooks/exhaustive-deps

  const paused = a?.clock.pausedAt !== null && a?.clock.pausedAt !== undefined
  const elapsedS = a ? clockElapsedMs(a.clock, now) / 1000 : 0
  const pattern = patternById(a?.pattern ?? 'box')
  const breath = a ? breathAt(pattern, Math.max(0, (paused ? a.clock.pausedAt! : now) - a.breathStart)) : null

  // Time cues and breathing cues.
  useEffect(() => {
    if (!a || paused) return
    const { play, drop } = dueTimeCues(timeCues(a.type, a.targetS), elapsedS, fired.current)
    drop.forEach((c) => fired.current.add(c.id))
    for (const c of play) {
      fired.current.add(c.id)
      if (cues.beeps && c.beep) beep(c.beep)
      if (cues.voice) say(c.say)
      lastAnnouncement.current = Date.now()
      if (cues.haptics) vibrate(c.beep ? 400 : 150)
    }
    if (a.breathing && breath && !play.length) {
      const key = `${breath.cycle}:${breath.stepIndex}`
      if (key !== lastStep.current) {
        lastStep.current = key
        // Don't talk over a time announcement: use a soft tick for a few seconds after one.
        const talking = Date.now() - lastAnnouncement.current < 3500
        if (a.voiceGuide && cues.voice && !talking) say(breath.step.label)
        else if (cues.beeps) beep('tick', 0.12)
        if (cues.haptics) vibrate(breath.step.kind === 'hold' ? 20 : 50)
      }
    }
  }, [now]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!a || !breath) return <div className="p-6 text-stone-600">Loading…</div>

  const sauna = a.type === 'SAUNA'
  const look = sauna ? 'bg-coral text-coral-ink' : 'bg-stone-950 text-white'
  const soft = sauna ? 'bg-black/10' : 'bg-white/10'
  const over = a.targetS ? elapsedS - a.targetS : null
  const progress = a.targetS ? Math.min(100, (elapsedS / a.targetS) * 100) : 0

  // Adjust the target mid-session (sauna ±5 min, cold ±30 s); its warnings re-arm for the new time.
  const changeTarget = (dir: 1 | -1) => {
    const step = sauna ? 300 : 30
    const next = Math.max(step, Math.min(sauna ? 7200 : 1800, (a.targetS ?? 0) + dir * step))
    fired.current.delete('warn')
    fired.current.delete('target')
    update({ ...a, targetS: next })
  }

  const togglePause = () => {
    unlockAudio()
    const t = Date.now()
    if (paused) {
      const c = resumeClock(a.clock, t)
      // Breathing resumes where it was.
      update({ ...a, clock: c, breathStart: a.breathStart + (t - a.clock.pausedAt!) })
    } else update({ ...a, clock: pauseClock(a.clock, t) })
  }

  return (
    <div className={`min-h-dvh flex flex-col gap-3 p-4 pb-6 ${look}`}>
      <div className="flex justify-between items-center text-sm font-semibold">
        <span>
          {HEALTH_LABEL[a.type]}
          {a.temperatureC !== null ? ` · ${a.temperatureC}°C` : ''}
        </span>
        <span className={`px-2.5 py-1 rounded-full ${soft}`}>{paused ? 'PAUSED' : 'In progress'}</span>
      </div>

      <div className="flex flex-col items-center gap-1 pt-2">
        <span className="font-display font-bold leading-none tabular-nums text-[5.5rem] md:text-[10rem]" aria-live="off">
          {mmss(Math.floor(elapsedS))}
        </span>
        {over !== null && <span className="text-lg font-semibold">{over < 0 ? `${mmss(Math.ceil(-over))} to go` : over < 1 ? 'Target reached' : `+${mmss(Math.floor(over))} over target`}</span>}
        <div className="flex items-center gap-2 mt-1">
          <button aria-label={`Shorten target by ${sauna ? '5 minutes' : '30 seconds'}`} onClick={() => changeTarget(-1)} className={`min-h-12 px-4 rounded-xl font-bold ${soft}`}>
            −{sauna ? '5 min' : '30s'}
          </button>
          <span className="min-w-28 text-center font-semibold">{a.targetS ? `Target ${mmss(a.targetS)}` : 'No target'}</span>
          <button aria-label={`Extend target by ${sauna ? '5 minutes' : '30 seconds'}`} onClick={() => changeTarget(1)} className={`min-h-12 px-4 rounded-xl font-bold ${soft}`}>
            +{sauna ? '5 min' : '30s'}
          </button>
        </div>
        {a.targetS && (
          <div className={`w-full h-2.5 mt-2 rounded-full overflow-hidden ${soft}`}>
            <div className={`h-full ${sauna ? 'bg-coral-ink' : 'bg-white'}`} style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      {a.breathing ? (
        <section aria-label="Guided breathing" className="flex-1 flex flex-col items-center justify-center gap-2 py-1">
          <div className="relative w-56 h-56 md:w-80 md:h-80 grid place-items-center">
            <div className={`absolute inset-0 rounded-full ${sauna ? 'bg-coral-ink/10' : 'bg-white/10'}`} />
            <div
              className={`absolute inset-0 rounded-full ${sauna ? 'bg-coral-ink' : 'bg-white'}`}
              style={{ transform: `scale(${breath.scale})`, transition: 'transform 120ms linear' }}
            />
            <div className={`relative flex flex-col items-center ${sauna ? 'text-white' : 'text-black'}`}>
              <span className="text-lg font-bold">{breath.step.label}</span>
              <span className="font-display text-4xl font-bold tabular-nums">{breath.stepRemaining}</span>
            </div>
          </div>
          <span className="text-sm opacity-80">
            {pattern.name} · breath {breath.cycle}
          </span>
          <div className="flex gap-1.5 overflow-x-auto max-w-full">
            {PATTERNS.map((p) => (
              <button
                key={p.id}
                aria-pressed={p.id === a.pattern}
                onClick={() => {
                  lastStep.current = ''
                  update({ ...a, pattern: p.id, breathStart: paused ? a.clock.pausedAt! : Date.now() })
                }}
                className={`shrink-0 min-h-11 px-3 rounded-full text-sm font-semibold ${p.id === a.pattern ? (sauna ? 'bg-stone-950 text-white' : 'bg-white text-black') : soft}`}
              >
                {p.name}
              </button>
            ))}
          </div>
          <p className="text-xs text-center opacity-80 max-w-sm">{pattern.hint}</p>
        </section>
      ) : (
        <div className="flex-1" />
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => {
            unlockAudio()
            lastStep.current = ''
            update({ ...a, breathing: !a.breathing, breathStart: Date.now() })
          }}
          className={`min-h-14 rounded-2xl font-bold ${soft}`}
        >
          {a.breathing ? 'Hide breathing' : 'Guided breathing'}
        </button>
        <button
          disabled={!a.breathing}
          onClick={() => {
            unlockAudio()
            update({ ...a, voiceGuide: !a.voiceGuide })
          }}
          className={`min-h-14 rounded-2xl font-bold disabled:opacity-30 ${soft}`}
        >
          {a.voiceGuide ? 'Voice guide: on' : 'Voice guide: off'}
        </button>
        <button onClick={togglePause} className={`min-h-16 rounded-2xl font-bold ${soft}`}>
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button onClick={() => setFinishing(true)} className={`min-h-16 rounded-2xl font-bold ${sauna ? 'bg-stone-950 text-white' : 'bg-white text-black'}`}>
          Finish
        </button>
      </div>

      {finishing && (
        <FinishSheet
          active={a}
          seconds={Math.floor(elapsedS)}
          onBack={() => setFinishing(false)}
          onDiscard={async () => {
            if (!confirm('Discard this session without saving?')) return
            await db.kv.delete('activeHealth')
            nav('/health', { replace: true })
          }}
          onSave={async (v) => {
            const endedAt = Date.now()
            await save<HealthSession>(
              'health',
              {
                id: '',
                type: a.type,
                started_at: new Date(a.clock.startedAt).toISOString(),
                ended_at: new Date(endedAt).toISOString(),
                duration_s: Math.floor(elapsedS),
                target_s: a.targetS,
                temperature_c: v.temperatureC,
                breathing_pattern: a.breathing ? a.pattern : '',
                feel: v.feel,
                notes: v.notes,
                device: ((await db.kv.get('device'))?.value as string) ?? defaultDeviceName(),
              } as unknown as HealthSession,
            )
            await db.kv.delete('activeHealth')
            keepAwake(false)
            syncGate.timerActive = false
            void syncNow(false)
            nav('/health', { replace: true })
          }}
        />
      )}
    </div>
  )
}

function FinishSheet(props: {
  active: ActiveHealth
  seconds: number
  onBack: () => void
  onDiscard: () => void
  onSave: (v: { temperatureC: number | null; feel: Feel | null; notes: string }) => Promise<void>
}) {
  const [temp, setTemp] = useState(props.active.temperatureC?.toString() ?? '')
  const [feel, setFeel] = useState<Feel | null>('OK')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const t = Number(temp.replace(',', '.'))
  return (
    <Sheet>
      <h2 className="font-display text-2xl font-bold">
        {HEALTH_LABEL[props.active.type]} · {mmss(props.seconds)}
      </h2>
      <label className="flex justify-between items-center gap-3">
        <span>Temperature</span>
        <span className="flex items-center gap-2">
          <input inputMode="decimal" value={temp} placeholder="—" onChange={(e) => setTemp(e.target.value)} className="w-24 min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-xl font-bold text-stone-950 text-center" />
          °C
        </span>
      </label>
      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-stone-600">How did it feel?</span>
        <FeelPicker value={feel} onChange={setFeel} />
      </section>
      <label className="flex flex-col gap-1 text-xs text-stone-600">
        Notes (optional)
        <input value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-950" />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <button onClick={props.onDiscard} className="min-h-16 rounded-2xl bg-stone-200 font-bold text-red-700">
          Discard
        </button>
        <button onClick={props.onBack} className="min-h-16 rounded-2xl bg-stone-200 font-bold">
          Back
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await props.onSave({ temperatureC: temp.trim() && Number.isFinite(t) ? t : null, feel, notes: notes.trim() })
          }}
          className="min-h-16 rounded-2xl bg-coral text-coral-ink text-lg font-bold disabled:opacity-60"
        >
          Save
        </button>
      </div>
    </Sheet>
  )
}
