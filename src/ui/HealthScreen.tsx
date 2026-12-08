import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../data/db'
import { setSetting, softDelete } from '../data/repo'
import { formatDateTime } from '../domain/dates'
import type { HealthType } from '../domain/types'
import { DEFAULT_PATTERN, DEFAULT_TARGET_S, HEALTH_LABEL, PATTERNS, startClock, weekTotals, type HealthClock } from '../health/health'
import { HealthTabs } from './BodyScreen'
import { Screen, Stepper } from './common'

export interface ActiveHealth {
  type: HealthType
  clock: HealthClock
  targetS: number | null
  temperatureC: number | null
  pattern: string
  breathing: boolean
  voiceGuide: boolean
  /** When the current breathing pattern started (ms), so the guide always restarts at "Breathe in". */
  breathStart: number
}

interface Prefs {
  targetS: number
  temperatureC: number | null
  pattern: string
}
type AllPrefs = Record<HealthType, Prefs>

const DEFAULT_PREFS: AllPrefs = {
  SAUNA: { targetS: DEFAULT_TARGET_S.SAUNA, temperatureC: null, pattern: DEFAULT_PATTERN.SAUNA },
  COLD_PLUNGE: { targetS: DEFAULT_TARGET_S.COLD_PLUNGE, temperatureC: null, pattern: DEFAULT_PATTERN.COLD_PLUNGE },
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

export function HealthScreen() {
  const nav = useNavigate()
  const prefsRow = useLiveQuery(() => db.settings.get('health'), [])
  let prefs = DEFAULT_PREFS
  try {
    if (prefsRow) prefs = { ...DEFAULT_PREFS, ...JSON.parse(prefsRow.value) }
  } catch {
    /* defaults */
  }
  const sessions = useLiveQuery(() => db.health.orderBy('started_at').reverse().toArray(), []) ?? []
  const active = useLiveQuery(() => db.kv.get('activeHealth'), [])?.value as ActiveHealth | undefined
  const week = weekTotals(sessions, new Date())

  const setPrefs = (type: HealthType, p: Partial<Prefs>) => void setSetting('health', JSON.stringify({ ...prefs, [type]: { ...prefs[type], ...p } }))

  const start = async (type: HealthType) => {
    const p = prefs[type]
    const now = Date.now()
    const a: ActiveHealth = { type, clock: startClock(now), targetS: p.targetS || null, temperatureC: p.temperatureC, pattern: p.pattern, breathing: true, voiceGuide: false, breathStart: now }
    await db.kv.put({ key: 'activeHealth', value: a })
    nav('/health/session')
  }

  return (
    <Screen title="Health">
      <HealthTabs />
      {active && (
        <button onClick={() => nav('/health/session')} className="flex justify-between items-center min-h-16 px-4 rounded-2xl bg-stone-950 text-white font-bold">
          <span>{HEALTH_LABEL[active.type]} in progress</span>
          <span>Resume ›</span>
        </button>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {(['SAUNA', 'COLD_PLUNGE'] as HealthType[]).map((type) => (
          <TypeCard key={type} type={type} prefs={prefs[type]} onChange={(p) => setPrefs(type, p)} onStart={() => void start(type)} disabled={!!active} />
        ))}
      </div>

      <section aria-label="This week" className="grid grid-cols-2 gap-2">
        <Total label="Sauna this week" count={week.sauna.count} seconds={week.sauna.seconds} />
        <Total label="Cold this week" count={week.cold.count} seconds={week.cold.seconds} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Recent</h2>
        {sessions.filter((s) => !s.deleted).length === 0 && <p className="text-sm text-stone-600">No sessions yet.</p>}
        <ul className="flex flex-col gap-2">
          {sessions
            .filter((s) => !s.deleted)
            .slice(0, 12)
            .map((s) => (
              <li key={s.id} className="flex items-center gap-3 p-3 rounded-2xl bg-white">
                <span className={`w-2 self-stretch rounded-full ${s.type === 'SAUNA' ? 'bg-coral' : 'bg-white'}`} />
                <span className="flex-1 flex flex-col">
                  <span className="font-semibold">
                    {HEALTH_LABEL[s.type]} · {mmss(s.duration_s)}
                    {s.temperature_c !== null ? ` · ${s.temperature_c}°C` : ''}
                  </span>
                  <span className="text-xs text-stone-600">
                    {formatDateTime(s.started_at)}
                    {s.feel ? ` · ${s.feel === 'EASY' ? 'Easy' : s.feel === 'HARD' ? 'Hard' : 'OK'}` : ''}
                    {s.notes ? ` · ${s.notes}` : ''}
                  </span>
                </span>
                <button
                  aria-label={`Delete ${HEALTH_LABEL[s.type]} session from ${formatDateTime(s.started_at)}`}
                  onClick={() => {
                    if (confirm('Delete this session?')) void softDelete('health', s.id)
                  }}
                  className="w-12 h-12 rounded-xl bg-stone-200 text-red-700 text-xl font-bold"
                >
                  ×
                </button>
              </li>
            ))}
        </ul>
      </section>

      <section className="p-4 rounded-2xl border border-stone-200 text-sm text-stone-600 leading-relaxed">
        <strong className="text-stone-800">Stay safe.</strong> Get out of the sauna or the cold if you feel dizzy, faint or unwell, and drink water after the sauna.
        In cold water, breathe slowly and steadily: never do breath holds or fast, forced breathing in the water. Avoid plunging alone where you can. If you have a heart
        condition or high blood pressure, check with your doctor before starting.
      </section>
    </Screen>
  )
}

function Total({ label, count, seconds }: { label: string; count: number; seconds: number }) {
  return (
    <div className="flex flex-col p-3 rounded-2xl bg-white">
      <span className="font-display text-2xl font-bold">{Math.round(seconds / 60)} min</span>
      <span className="text-xs text-stone-600">
        {label} · {count} session{count === 1 ? '' : 's'}
      </span>
    </div>
  )
}

function TypeCard({ type, prefs, onChange, onStart, disabled }: { type: HealthType; prefs: Prefs; onChange: (p: Partial<Prefs>) => void; onStart: () => void; disabled: boolean }) {
  const [tempText, setTempText] = useState(prefs.temperatureC?.toString() ?? '')
  const sauna = type === 'SAUNA'
  return (
    <section aria-label={HEALTH_LABEL[type]} className={`flex flex-col gap-3 p-4 rounded-3xl border ${sauna ? 'border-coral-soft bg-coral-soft/50' : 'border-stone-300 bg-white'}`}>
      <h2 className="font-display text-2xl font-bold">{HEALTH_LABEL[type]}</h2>
      <div className="flex justify-between items-center gap-3 text-sm">
        <span>Target</span>
        <Stepper
          label={`${HEALTH_LABEL[type]} target`}
          value={Math.round(prefs.targetS / (sauna ? 60 : 30)) * (sauna ? 1 : 0.5)}
          min={sauna ? 1 : 0.5}
          max={sauna ? 90 : 15}
          step={sauna ? 1 : 0.5}
          unit=" min"
          onChange={(v) => onChange({ targetS: Math.round(v * 60) })}
        />
      </div>
      <label className="flex justify-between items-center gap-3 text-sm">
        <span>Temperature (optional)</span>
        <span className="flex items-center gap-2">
          <input
            inputMode="decimal"
            value={tempText}
            placeholder="—"
            onChange={(e) => {
              setTempText(e.target.value)
              const n = Number(e.target.value.replace(',', '.'))
              onChange({ temperatureC: e.target.value.trim() && Number.isFinite(n) ? n : null })
            }}
            className="w-20 min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-lg font-bold text-stone-950 text-center"
          />
          °C
        </span>
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm">Breathing</span>
        <div className="flex flex-wrap gap-1.5">
          {PATTERNS.map((p) => (
            <button key={p.id} aria-pressed={prefs.pattern === p.id} onClick={() => onChange({ pattern: p.id })} className={`min-h-11 px-3 rounded-full text-sm font-semibold ${prefs.pattern === p.id ? 'bg-stone-900 text-white' : 'border border-stone-300'}`}>
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <button disabled={disabled} onClick={onStart} className={`min-h-16 rounded-2xl text-xl font-bold disabled:opacity-40 ${sauna ? 'bg-coral text-coral-ink' : 'bg-stone-950 text-white'}`}>
        Start {HEALTH_LABEL[type].toLowerCase()}
      </button>
    </section>
  )
}
