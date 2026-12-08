import { BODY_SITES, type BodyEntry, type BodySite } from './types'

// ---------- BMI and waist-to-height ----------
export function bmi(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!weightKg || !heightCm || heightCm < 50) return null
  const m = heightCm / 100
  return Math.round((weightKg / (m * m)) * 10) / 10
}

/** WHO adult BMI categories. BMI can't tell muscle from fat, so it reads high for muscular people. */
export function bmiCategory(b: number | null): { label: string; band: 'under' | 'healthy' | 'over' | 'obese' } | null {
  if (b === null) return null
  if (b < 18.5) return { label: 'Underweight', band: 'under' }
  if (b < 25) return { label: 'Healthy weight', band: 'healthy' }
  if (b < 30) return { label: 'Overweight', band: 'over' }
  return { label: 'Obese', band: 'obese' }
}

/** Waist ÷ height. UK NICE guidance: keep your waist to less than half your height (ratio under 0.5). */
export function waistToHeight(waistCm: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!waistCm || !heightCm) return null
  return Math.round((waistCm / heightCm) * 100) / 100
}

export function waistToHeightLabel(r: number | null): string | null {
  if (r === null) return null
  if (r < 0.4) return 'Below 0.4'
  if (r < 0.5) return 'Healthy (under 0.5)'
  if (r < 0.6) return 'Increased health risk (0.5–0.59)'
  return 'High health risk (0.6 or more)'
}

// ---------- History maths ----------
export type BodyMetric = 'weight_kg' | 'bmi' | BodySite

export const live = (xs: BodyEntry[]) => xs.filter((x) => !x.deleted).sort((a, b) => a.date.localeCompare(b.date))

export function metricValue(e: BodyEntry, m: BodyMetric): number | null {
  if (m === 'bmi') return bmi(e.weight_kg, e.height_cm)
  const v = e[m]
  return typeof v === 'number' ? v : null
}

/** Latest value of a metric and its change since the previous reading and since the first one. */
export function latestWithChange(entries: BodyEntry[], m: BodyMetric) {
  const pts = live(entries)
    .map((e) => ({ date: e.date, v: metricValue(e, m) }))
    .filter((p): p is { date: string; v: number } => p.v !== null)
  if (!pts.length) return null
  const last = pts[pts.length - 1]
  const prev = pts.length > 1 ? pts[pts.length - 2] : null
  const first = pts[0]
  const r = (n: number) => Math.round(n * 10) / 10
  return { value: last.v, date: last.date, sincePrevious: prev ? r(last.v - prev.v) : null, sinceFirst: pts.length > 1 ? r(last.v - first.v) : null, firstDate: first.date, count: pts.length }
}

export function series(entries: BodyEntry[], m: BodyMetric) {
  return live(entries)
    .map((e) => ({ date: e.date, v: metricValue(e, m) }))
    .filter((p) => p.v !== null)
}

/** The most recent value for every measurement, for placeholders on the form. */
export function lastValues(entries: BodyEntry[]): Partial<Record<BodyMetric, number>> {
  const out: Partial<Record<BodyMetric, number>> = {}
  for (const e of live(entries)) {
    if (e.weight_kg) out.weight_kg = e.weight_kg
    for (const s of BODY_SITES) if (typeof e[s] === 'number') out[s] = e[s] as number
  }
  return out
}

/** Accepts "82.4" or "82,4"; null for empty; undefined for nonsense or out of range. */
export function parseMeasure(text: string, min: number, max: number): number | null | undefined {
  const t = text.trim()
  if (!t) return null
  const n = Number(t.replace(',', '.'))
  if (!Number.isFinite(n) || n < min || n > max) return undefined
  return Math.round(n * 10) / 10
}

// ---------- Where and how to measure ----------
export interface SiteGuide {
  site: BodySite | 'weight'
  label: string
  where: string
  how: string
  /** Line drawn on the front body map: y, from x1 to x2 (150-wide figure). */
  line: { y: number; x1: number; x2: number }
}

// Front view: the person's LEFT side appears on the viewer's RIGHT, so left-side lines use x > 75.
export const GUIDES: SiteGuide[] = [
  { site: 'neck_cm', label: 'Neck', where: 'Just below the Adam’s apple (larynx).', how: 'Stand tall, look straight ahead, shoulders relaxed. Keep the tape level, sloping very slightly down at the front.', line: { y: 41, x1: 64, x2: 86 } },
  { site: 'shoulders_cm', label: 'Shoulders', where: 'All the way round the widest point of the shoulders (over the deltoids).', how: 'Arms relaxed by your sides; best done by someone else. Keep the tape level across the back.', line: { y: 61, x1: 26, x2: 124 } },
  { site: 'chest_cm', label: 'Chest', where: 'Around the fullest part of the chest, at nipple level, under the armpits and across the shoulder blades.', how: 'Arms down, stand relaxed. Measure at the end of a normal breath out; don’t puff up.', line: { y: 67, x1: 50, x2: 100 } },
  { site: 'waist_cm', label: 'Waist', where: 'Midway between your lowest rib and the top of your hip bone; usually just above the belly button.', how: 'Stand with feet together, stomach relaxed (don’t pull in). Measure at the end of a normal breath out. This is the measurement used for waist-to-height.', line: { y: 100, x1: 51, x2: 99 } },
  { site: 'belly_cm', label: 'Belly', where: 'Straight round at the level of the belly button.', how: 'Relaxed, after a normal breath out, tape level all the way round.', line: { y: 113, x1: 51, x2: 99 } },
  { site: 'hips_cm', label: 'Hips', where: 'Around the widest part of the buttocks.', how: 'Feet together, weight even. Check in a mirror that the tape is level from the side.', line: { y: 138, x1: 45, x2: 105 } },
  { site: 'arm_l_cm', label: 'Upper arm (left)', where: 'Around the peak of the biceps.', how: 'Flexed: raise the arm to shoulder height, bend the elbow, clench the fist and tense. Always measure the same way.', line: { y: 88, x1: 105, x2: 123 } },
  { site: 'arm_r_cm', label: 'Upper arm (right)', where: 'Around the peak of the biceps.', how: 'Flexed: raise the arm to shoulder height, bend the elbow, clench the fist and tense. Always measure the same way.', line: { y: 88, x1: 27, x2: 45 } },
  { site: 'forearm_l_cm', label: 'Forearm (left)', where: 'Around the widest part, just below the elbow.', how: 'Arm straight out in front, palm up, hand relaxed.', line: { y: 120, x1: 112, x2: 128 } },
  { site: 'forearm_r_cm', label: 'Forearm (right)', where: 'Around the widest part, just below the elbow.', how: 'Arm straight out in front, palm up, hand relaxed.', line: { y: 120, x1: 22, x2: 38 } },
  { site: 'thigh_l_cm', label: 'Thigh (left)', where: 'Around the fullest part, about 2–3 cm below the buttock crease.', how: 'Stand with feet hip-width apart and weight on both legs; muscles relaxed.', line: { y: 156, x1: 80, x2: 104 } },
  { site: 'thigh_r_cm', label: 'Thigh (right)', where: 'Around the fullest part, about 2–3 cm below the buttock crease.', how: 'Stand with feet hip-width apart and weight on both legs; muscles relaxed.', line: { y: 156, x1: 46, x2: 70 } },
  { site: 'calf_l_cm', label: 'Calf (left)', where: 'Around the widest part of the calf.', how: 'Stand with weight on both feet, calf relaxed.', line: { y: 244, x1: 81, x2: 101 } },
  { site: 'calf_r_cm', label: 'Calf (right)', where: 'Around the widest part of the calf.', how: 'Stand with weight on both feet, calf relaxed.', line: { y: 244, x1: 49, x2: 69 } },
]

export const guideFor = (s: BodySite) => GUIDES.find((g) => g.site === s)!
export const siteLabel = (m: BodyMetric) => (m === 'weight_kg' ? 'Weight' : m === 'bmi' ? 'BMI' : guideFor(m).label)

export const GENERAL_TIPS = [
  'Weigh and measure at the same time each time: ideally first thing in the morning, after the toilet and before eating or drinking.',
  'Use the same scale on a hard, flat floor, wearing the same (or no) clothes.',
  'Use a soft, non-stretch tape measure. It should sit flat and snug on the skin without pressing in.',
  'Keep the tape level (parallel to the floor) all the way round; a mirror or a helper makes this easier.',
  'Measure at the end of a normal breath out; don’t suck in or puff up.',
  'Take each measurement twice and use the average if they differ.',
  'Measure on bare skin, not over clothes, and before a workout (muscles swell afterwards).',
  'Every 2–4 weeks is enough for measurements; daily weight swings of 1–2 kg are normal (water, salt, food).',
]
