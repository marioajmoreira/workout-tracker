import { seedId } from '../domain/ids'
import type { Equipment, EquipmentType, Exercise, Muscle, Routine, SlotMode } from '../domain/types'

/**
 * Seed records carry a fixed, very old updated_at so that ANY version already in the
 * Sheet (or edited later) wins last-write-wins. Ids are deterministic for the same reason.
 */
export const SEED_TIMESTAMP = '2000-01-01T00:00:00.000Z'

const base = { updated_at: SEED_TIMESTAMP, deleted: false }

// ---------- Equipment ----------
function kb(kg: number): Equipment {
  return { ...base, id: seedId(`eq:home:kb:${kg}`), profile: 'Home', type: 'kettlebell', name: `Kettlebell ${kg} kg`, weight_kg: kg, quantity: 1 }
}
function db(kg: number, quantity: number): Equipment {
  return { ...base, id: seedId(`eq:home:db:${kg}`), profile: 'Home', type: 'dumbbell', name: quantity === 2 ? `Dumbbells ${kg} kg (pair)` : `Dumbbell ${kg} kg`, weight_kg: kg, quantity }
}
function gym(type: EquipmentType, name: string, kg = 0): Equipment {
  return { ...base, id: seedId(`eq:gym:${name}`), profile: 'Gym', type, name, weight_kg: kg, quantity: 1 }
}

export const SEED_EQUIPMENT: Equipment[] = [
  // Mario's home kit (editable in the app's Equipment screen).
  ...[2, 4, 6, 8, 12, 18].map(kb),
  db(5, 1),
  { ...base, id: seedId('eq:home:bar:15'), profile: 'Home', type: 'barbell', name: 'Olympic bar 15 kg', weight_kg: 15, quantity: 1 },
  gym('machine', 'Selectorised machines'),
  gym('cable', 'Cable station'),
  gym('barbell', 'Olympic barbell', 20),
  gym('dumbbell', 'Dumbbell rack'),
  gym('kettlebell', 'Kettlebell rack'),
]

// ---------- Exercises ----------
interface ExSpec {
  key: string
  name: string
  eq: EquipmentType
  p: Muscle[]
  s?: Muscle[]
  mode?: SlotMode
  impl?: 1 | 2
  oneRm?: boolean
  cues: string
  subs?: string[]
}

const SPECS: ExSpec[] = [
  // Kettlebell
  { key: 'kb-swing', name: 'Kettlebell swing', eq: 'kettlebell', p: ['glutes', 'hamstrings'], s: ['lower_back', 'abs', 'forearms', 'traps'], oneRm: false, cues: 'Hinge, not squat. Snap hips, squeeze glutes. Bell floats to chest height. Arms are ropes.', subs: ['kb-deadlift', 'db-rdl'] },
  { key: 'kb-goblet-squat', name: 'Kettlebell goblet squat', eq: 'kettlebell', p: ['quads', 'glutes'], s: ['adductors', 'abs', 'upper_back'], cues: 'Bell at chest, elbows inside knees. Sit between the heels, chest tall, knees track toes.', subs: ['db-split-squat', 'gym-leg-press'] },
  { key: 'kb-clean', name: 'Kettlebell clean', eq: 'kettlebell', p: ['glutes', 'hamstrings'], s: ['forearms', 'traps', 'biceps', 'abs'], oneRm: false, cues: 'Hike back, drive hips, keep the bell close. Hand punches through, no flop onto the forearm.' },
  { key: 'kb-press', name: 'Kettlebell press', eq: 'kettlebell', p: ['front_delts', 'triceps'], s: ['side_delts', 'abs', 'upper_back'], cues: 'From rack, squeeze glutes and grip. Press up in a slight arc, biceps by the ear. Lower with control.', subs: ['db-shoulder-press'] },
  { key: 'kb-snatch', name: 'Kettlebell snatch', eq: 'kettlebell', p: ['glutes', 'hamstrings', 'front_delts'], s: ['traps', 'forearms', 'abs', 'lower_back'], oneRm: false, cues: 'Swing hip snap, pull high, tame the arc. Punch through at the top. Lockout overhead, pause.' },
  { key: 'kb-tgu', name: 'Turkish get-up', eq: 'kettlebell', p: ['front_delts', 'abs'], s: ['obliques', 'glutes', 'triceps', 'upper_back'], oneRm: false, cues: 'Eyes on the bell. Roll to elbow, hand, high bridge, sweep leg, windmill up. Reverse slowly.' },
  { key: 'kb-row', name: 'Kettlebell row', eq: 'kettlebell', p: ['lats', 'upper_back'], s: ['biceps', 'rear_delts', 'forearms'], cues: 'Flat back, hinge. Pull elbow to hip, not up to the shoulder. Pause at the top.', subs: ['db-row', 'gym-seated-row'] },
  { key: 'kb-deadlift', name: 'Kettlebell deadlift', eq: 'kettlebell', p: ['glutes', 'hamstrings'], s: ['lower_back', 'quads', 'forearms'], cues: 'Bell between the feet. Push hips back, shins near vertical, lats tight. Stand tall, no lean back.', subs: ['db-rdl'] },
  { key: 'kb-lunge', name: 'Kettlebell reverse lunge', eq: 'kettlebell', p: ['quads', 'glutes'], s: ['adductors', 'hamstrings', 'abs'], cues: 'Step back softly, back knee kisses the floor. Front heel drives you up. Torso upright.', subs: ['db-split-squat'] },
  { key: 'kb-windmill', name: 'Kettlebell windmill', eq: 'kettlebell', p: ['obliques'], s: ['front_delts', 'hamstrings', 'glutes'], oneRm: false, cues: 'Bell locked overhead, eyes on it. Push hip out, slide the free hand down the leg. Slow.' },
  { key: 'kb-russian-twist', name: 'Kettlebell Russian twist', eq: 'kettlebell', p: ['obliques', 'abs'], s: ['front_delts'], oneRm: false, cues: 'Sit tall, lean back slightly, feet down or up. Rotate the ribs, not just the arms; tap the bell beside each hip.' },
  { key: 'kb-halo', name: 'Kettlebell halo', eq: 'kettlebell', p: ['front_delts', 'side_delts'], s: ['triceps', 'abs', 'traps'], oneRm: false, cues: 'Hold by the horns. Circle close around the head, ribs down, no arching.' },
  { key: 'kb-high-pull', name: 'Kettlebell high pull', eq: 'kettlebell', p: ['traps', 'glutes'], s: ['rear_delts', 'hamstrings', 'biceps'], oneRm: false, cues: 'Swing, then pull the elbow high and back at the top. Bell travels close to the body.' },
  { key: 'kb-double-front-squat', name: 'Double kettlebell front squat', eq: 'kettlebell', p: ['quads', 'glutes'], s: ['abs', 'upper_back', 'adductors'], impl: 2, cues: 'Bells in rack, elbows tight. Brace hard, sit down between the heels, drive up.', subs: ['kb-goblet-squat'] },
  { key: 'kb-push-press', name: 'Kettlebell push press', eq: 'kettlebell', p: ['front_delts', 'triceps'], s: ['quads', 'glutes', 'side_delts'], cues: 'Short quick dip, drive with the legs, finish with the arm. Lock out, return to rack.', subs: ['kb-press'] },
  { key: 'kb-sl-deadlift', name: 'Single-leg kettlebell deadlift', eq: 'kettlebell', p: ['hamstrings', 'glutes'], s: ['lower_back', 'abs', 'adductors'], cues: 'Soft standing knee. Hips square, back leg long. Reach the bell down, stand with the glute.' },
  { key: 'kb-farmer-carry', name: 'Kettlebell farmer carry', eq: 'kettlebell', p: ['forearms', 'traps'], s: ['abs', 'obliques', 'glutes'], mode: 'TIME', impl: 2, oneRm: false, cues: 'Tall posture, shoulders down and back. Short, quick steps. Crush the handles.' },
  // Dumbbell
  { key: 'db-bench-press', name: 'Dumbbell bench press', eq: 'dumbbell', p: ['chest'], s: ['front_delts', 'triceps'], impl: 2, cues: 'Shoulder blades pinned. Lower to chest level, elbows ~45°. Press up and slightly in.', subs: ['db-floor-press', 'gym-chest-press'] },
  { key: 'db-floor-press', name: 'Dumbbell floor press', eq: 'dumbbell', p: ['chest', 'triceps'], s: ['front_delts'], impl: 2, cues: 'Upper arms touch the floor gently, pause, press. Knees bent, feet flat.', subs: ['db-bench-press'] },
  { key: 'db-row', name: 'Dumbbell row', eq: 'dumbbell', p: ['lats', 'upper_back'], s: ['biceps', 'rear_delts', 'forearms'], cues: 'Hand on bench, back flat. Drive the elbow to the hip, squeeze, lower fully.', subs: ['kb-row', 'gym-cable-row'] },
  { key: 'db-shoulder-press', name: 'Dumbbell shoulder press', eq: 'dumbbell', p: ['front_delts', 'triceps'], s: ['side_delts', 'upper_back'], impl: 2, cues: 'Ribs down, glutes tight. Press overhead without flaring the lower back.', subs: ['kb-press'] },
  { key: 'db-lateral-raise', name: 'Dumbbell lateral raise', eq: 'dumbbell', p: ['side_delts'], s: ['traps'], impl: 2, oneRm: false, cues: 'Slight lean forward, lead with the elbows. Stop at shoulder height. No swinging.' },
  { key: 'db-curl', name: 'Dumbbell curl', eq: 'dumbbell', p: ['biceps'], s: ['forearms'], impl: 2, cues: 'Elbows pinned at the sides. Full range, slow lowering. Turn the palms up as you curl.' },
  { key: 'db-hammer-curl', name: 'Dumbbell hammer curl', eq: 'dumbbell', p: ['biceps', 'forearms'], impl: 2, cues: 'Neutral grip, thumbs up. Elbows still. Control the way down.' },
  { key: 'db-triceps-ext', name: 'Dumbbell overhead triceps extension', eq: 'dumbbell', p: ['triceps'], oneRm: false, cues: 'One dumbbell, both hands. Elbows point forward, lower behind the head, extend fully.', subs: ['gym-triceps-pushdown'] },
  { key: 'db-rdl', name: 'Dumbbell Romanian deadlift', eq: 'dumbbell', p: ['hamstrings', 'glutes'], s: ['lower_back', 'forearms'], impl: 2, cues: 'Soft knees, push hips back, dumbbells slide down the thighs. Stop at a hamstring stretch.', subs: ['kb-deadlift'] },
  { key: 'db-split-squat', name: 'Dumbbell Bulgarian split squat', eq: 'dumbbell', p: ['quads', 'glutes'], s: ['adductors', 'hamstrings'], impl: 2, cues: 'Rear foot on bench. Drop straight down, front knee over mid-foot. Drive through the front heel.', subs: ['kb-lunge'] },
  { key: 'db-step-up', name: 'Dumbbell step-up', eq: 'dumbbell', p: ['quads', 'glutes'], s: ['hamstrings', 'calves'], impl: 2, cues: 'Whole foot on the box. Drive up with the top leg, no push from the bottom foot.' },
  { key: 'db-rear-delt-fly', name: 'Dumbbell rear delt fly', eq: 'dumbbell', p: ['rear_delts'], s: ['upper_back', 'traps'], impl: 2, oneRm: false, cues: 'Hinge forward, soft elbows. Open wide, pinkies lead. Light weight, pause at the top.' },
  { key: 'db-shrug', name: 'Dumbbell shrug', eq: 'dumbbell', p: ['traps'], s: ['forearms'], impl: 2, cues: 'Straight up to the ears, hold one second. No rolling.' },
  // Olympic bar (15 kg, no plates): range-of-motion and technique work
  { key: 'bar-deadlift', name: 'Bar deadlift (range of motion)', eq: 'barbell', p: ['hamstrings', 'glutes'], s: ['lower_back', 'forearms'], oneRm: false, cues: 'Slow and controlled. Push hips back, bar close to the shins, lats tight. Own the bottom position before standing.', subs: ['kb-deadlift'] },
  { key: 'bar-back-squat', name: 'Bar back squat (range of motion)', eq: 'barbell', p: ['quads', 'glutes'], s: ['adductors', 'lower_back', 'abs'], oneRm: false, cues: 'Bar on the upper back. Sit as deep as you can with a neutral spine, pause 2s at the bottom, drive up.', subs: ['kb-goblet-squat'] },
  // Bodyweight
  { key: 'bw-push-up', name: 'Push-up', eq: 'bodyweight', p: ['chest', 'triceps'], s: ['front_delts', 'abs'], oneRm: false, cues: 'Body in a straight line. Chest to the floor, elbows ~45°. Push the floor away.' },
  { key: 'bw-plank', name: 'Plank', eq: 'bodyweight', p: ['abs'], s: ['obliques', 'front_delts', 'glutes'], mode: 'TIME', oneRm: false, cues: 'Elbows under shoulders, squeeze glutes and quads, ribs down. Breathe.' },
  // Gym
  { key: 'gym-leg-press', name: 'Leg press', eq: 'machine', p: ['quads', 'glutes'], s: ['adductors', 'hamstrings'], cues: 'Feet shoulder-width mid-platform. Lower until hips start to curl, press without locking knees.' },
  { key: 'gym-lat-pulldown', name: 'Lat pulldown', eq: 'cable', p: ['lats'], s: ['biceps', 'upper_back', 'rear_delts'], cues: 'Chest up, pull the bar to the upper chest. Elbows down and back. Control up.' },
  { key: 'gym-seated-row', name: 'Seated row machine', eq: 'machine', p: ['upper_back', 'lats'], s: ['biceps', 'rear_delts'], cues: 'Chest on the pad. Pull elbows back, squeeze the shoulder blades, slow return.' },
  { key: 'gym-chest-press', name: 'Chest press machine', eq: 'machine', p: ['chest'], s: ['front_delts', 'triceps'], cues: 'Handles at mid-chest. Press out, do not lock elbows. Slow return.' },
  { key: 'gym-leg-curl', name: 'Leg curl', eq: 'machine', p: ['hamstrings'], s: ['calves'], cues: 'Pad above the heels. Curl fully, pause, lower slowly. Hips stay down.' },
  { key: 'gym-leg-extension', name: 'Leg extension', eq: 'machine', p: ['quads'], cues: 'Knee aligned with the pivot. Extend fully, squeeze, lower under control.' },
  { key: 'gym-cable-fly', name: 'Cable fly', eq: 'cable', p: ['chest'], s: ['front_delts'], oneRm: false, cues: 'Soft fixed elbows. Hug a big tree, hands meet in front of the chest.' },
  { key: 'gym-cable-row', name: 'Cable row', eq: 'cable', p: ['upper_back', 'lats'], s: ['biceps', 'rear_delts', 'lower_back'], cues: 'Sit tall, no rocking. Pull the handle to the belly, elbows close.' },
  { key: 'gym-triceps-pushdown', name: 'Cable triceps pushdown', eq: 'cable', p: ['triceps'], cues: 'Elbows pinned at the sides. Push down to full lockout, control up.' },
  { key: 'gym-calf-raise', name: 'Calf raise machine', eq: 'machine', p: ['calves'], cues: 'Full stretch at the bottom, pause, rise high on the toes.' },
]

export const exId = (key: string) => seedId(`ex:${key}`)

export const SEED_EXERCISES: Exercise[] = SPECS.map((s) => ({
  ...base,
  id: exId(s.key),
  name: s.name,
  equipment_type: s.eq,
  primary_muscles: s.p,
  secondary_muscles: s.s ?? [],
  default_mode: s.mode ?? 'REPS',
  implements: s.impl ?? 1,
  track_1rm: s.oneRm ?? true,
  form_cues: s.cues,
  substitutes: (s.subs ?? []).map(exId),
  components: [],
}))

// ---------- Routines ----------
export const SEED_ROUTINES: Routine[] = [
  {
    ...base,
    id: seedId('rt:kb-circuit'),
    name: 'Kettlebell circuit (5 x 3 rounds)',
    definition: {
      blocks: [
        {
          name: 'Circuit',
          method: 'INTERVAL',
          rounds: 3,
          restBetweenExercisesS: 30,
          restBetweenRoundsS: 90,
          slots: [
            { exerciseId: exId('kb-swing'), mode: 'REPS', repMin: 15, repMax: 20 },
            { exerciseId: exId('kb-goblet-squat'), mode: 'REPS', repMin: 8, repMax: 12 },
            { exerciseId: exId('kb-row'), mode: 'REPS', repMin: 8, repMax: 12 },
            { exerciseId: exId('kb-press'), mode: 'REPS', repMin: 6, repMax: 10 },
            { exerciseId: exId('kb-lunge'), mode: 'REPS', repMin: 8, repMax: 12 },
          ],
        },
      ],
    },
  },
  {
    ...base,
    id: seedId('rt:kb-tabata'),
    name: 'Tabata kettlebell finisher',
    definition: {
      blocks: [
        {
          name: 'Tabata',
          method: 'TABATA',
          rounds: 8,
          restBetweenExercisesS: 0,
          restBetweenRoundsS: 0,
          tabata: { workS: 20, restS: 10, rounds: 8, count: 1, restBetweenTabatasS: 60, cycle: 'ROTATE' },
          slots: [
            { exerciseId: exId('kb-swing'), mode: 'TIME' },
            { exerciseId: exId('kb-goblet-squat'), mode: 'TIME' },
            { exerciseId: exId('kb-high-pull'), mode: 'TIME' },
            { exerciseId: exId('bw-push-up'), mode: 'TIME' },
          ],
        },
      ],
    },
  },
]
