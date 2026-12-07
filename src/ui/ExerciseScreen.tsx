import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useParams } from 'react-router-dom'
import { db } from '../data/db'
import { MUSCLE_LABELS } from '../domain/muscles'
import { BodyMap, exerciseFill, PRIMARY, SECONDARY } from './BodyMap'
import { Screen } from './common'

export function ExerciseScreen() {
  const { id = '' } = useParams()
  const ex = useLiveQuery(() => db.exercises.get(id), [id])
  const subs = useLiveQuery(async () => (ex ? (await db.exercises.bulkGet(ex.substitutes)).filter(Boolean) : []), [ex]) ?? []
  if (!ex) return <Screen title="Exercise" back="/library"><p className="text-neutral-400">Loading…</p></Screen>

  const primary = ex.primary_muscles.map((m) => MUSCLE_LABELS[m]).join(', ')
  const secondary = ex.secondary_muscles.map((m) => MUSCLE_LABELS[m]).join(', ')

  return (
    <Screen title={ex.name} back="/library">
      <section aria-label="Muscles worked" className="flex flex-col gap-2.5 p-4 rounded-3xl bg-neutral-900/60">
        <BodyMap fill={exerciseFill(ex.primary_muscles, ex.secondary_muscles)} label={`${ex.name}: primary ${primary}${secondary ? `; secondary ${secondary}` : ''}`} />
        <p className="flex items-center gap-2 text-sm text-neutral-300">
          <span className="w-3 h-3 rounded-sm" style={{ background: PRIMARY }} /> Primary: {primary}
        </p>
        {secondary && (
          <p className="flex items-center gap-2 text-sm text-neutral-300">
            <span className="w-3 h-3 rounded-sm" style={{ background: SECONDARY }} /> Secondary: {secondary}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-1.5">
        <h2 className="font-semibold">Form cues</h2>
        <p className="text-neutral-300 leading-relaxed whitespace-pre-line">{ex.form_cues}</p>
      </section>

      {subs.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h2 className="font-semibold">Substitutes</h2>
          <div className="flex flex-wrap gap-2">
            {subs.map((s) => (
              <Link key={s!.id} to={`/exercise/${s!.id}`} className="min-h-11 px-3.5 flex items-center rounded-full bg-neutral-900 text-sm">
                {s!.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {ex.components?.length > 0 && <Components ids={ex.components} />}

      <div className="grid grid-cols-3 gap-2">
        <Link to={`/exercise/${ex.id}/edit`} className="min-h-14 grid place-items-center rounded-2xl bg-neutral-900 font-semibold">
          Edit
        </Link>
        <Link to={`/exercise/new?from=${ex.id}`} className="min-h-14 grid place-items-center rounded-2xl bg-neutral-900 font-semibold">
          Variation
        </Link>
        <Link to={`/exercise/combine?a=${ex.id}`} className="min-h-14 grid place-items-center rounded-2xl bg-neutral-900 font-semibold">
          Combine
        </Link>
      </div>

      <section className="p-4 rounded-2xl border border-dashed border-neutral-700 text-sm text-neutral-400">
        History, PRs and the progress chart arrive in milestone 5.
        {!ex.track_1rm && ' Estimated 1RM is not tracked for this exercise.'}
      </section>
    </Screen>
  )
}

function Components({ ids }: { ids: string[] }) {
  const parts = useLiveQuery(() => db.exercises.bulkGet(ids), [ids.join()]) ?? []
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="font-semibold">Combined from</h2>
      <div className="flex flex-wrap items-center gap-2">
        {parts.map((p, i) => (
          <span key={ids[i]} className="flex items-center gap-2">
            {i > 0 && <span className="text-neutral-500">→</span>}
            {p ? (
              <Link to={`/exercise/${p.id}`} className="min-h-11 px-3.5 flex items-center rounded-full bg-neutral-900 text-sm">
                {p.name}
              </Link>
            ) : (
              <span className="text-sm text-neutral-500">removed exercise</span>
            )}
          </span>
        ))}
      </div>
    </section>
  )
}
