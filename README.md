# Workout Tracker

Personal kettlebell / dumbbell / gym workout tracker. Installable PWA (React + TypeScript + Vite),
works offline, keeps a working copy in IndexedDB and syncs to a Google Sheet in my own Drive.

Live: `https://marioajmoreira.github.io/workout-tracker/` · Look and feel: light "Paper & Coral" (warm off-white, near-black text, coral accent).

## Status

| Milestone | Scope | State |
|---|---|---|
| 1 | Data model, seed data, exercise library, muscle map, playlists, equipment | ✅ |
| 2 | Google sign-in, Sheet creation/discovery, sync engine, sync status | ✅ |
| 3 | Routine builder (blocks, modes, timer method per block) | ✅ |
| 4 | Workout player, Interval + Tabata timers, cues, set logging during rest | ✅ |
| 4b | Health: sauna and cold plunge timers with guided breathing | ✅ |
| 6b | Health → Body: weight, BMI, measurements, measuring guide | ✅ |
| 5 | History, PRs, estimated 1RM, charts, progression hints | ✅ |
| 6 | Weekly dashboard, muscle heatmap, PWA polish, setup guide | ✅ |

## Features by milestone

### Milestone 1: library, playlists and kit
- **Exercise library** of 44 seeded exercises (kettlebell, dumbbell, Olympic bar, bodyweight, gym machines and cables),
  each with primary and secondary muscles and short form cues.
- **Search** by name or muscle ("glutes", "press") and **filter** by equipment type.
- **Home / Gym profiles**: the library only shows what the active profile's kit allows
  (e.g. dumbbell-pair exercises are hidden at home while only one dumbbell is owned).
- **Body map**: original front and back SVG with 18 regions; primary muscles coral, secondary light coral.
- **Custom exercises**: create from blank, edit any exercise (seeded ones too), remove from the library.
  Muscles are set by tapping the body map or chips (once = primary, twice = secondary, three times = clear).
- **Variations**: copy an exercise as a starting point; the original becomes its substitute.
- **Combined exercises**: merge two movements into one (e.g. goblet squat → press, halo → Russian twist).
  Muscles are merged, cues joined in order, 1RM tracking off, parts kept as "Combined from".
- **Equipment editor** per profile: add/remove bells, dumbbells, bars, plates, machines; weight of one implement and quantity.
- **Playlists** built from the library with **+**; seed playlists: a 5-exercise kettlebell circuit and a Tabata finisher.
- **JSON backup** export.

### Milestone 2: Google Sheet sync
- **Connect Google Drive** with the least-privileged `drive.file` scope; the app sees only files it created.
- First device **creates** the "Workout Tracker" Sheet (6 tabs, bold frozen headers, en-GB, Europe/London);
  other devices **find** it instead of creating a duplicate.
- **Offline first**: every change is saved on the device and queued in an outbox.
- **Sync** (pull then push) on app open, when back online, when the app returns to the front, a few seconds after a change,
  at the end of a workout and from **Sync now**; never while a timer is running.
- **Last-write-wins** per record on `updated_at`; **soft deletes** (`deleted = TRUE`); **idempotent push** (no duplicate rows on retry).
- **Hand edits in the Sheet are picked up** without touching `updated_at`; unreadable rows are reported and repaired.
- **Sync status** in the header: Synced · hh:mm / N pending / Offline / Tap to sync / Sync error.
- Dates in the Sheet are real dates displayed as dd/mm/yyyy hh:mm.

### Milestone 3: routine builder
- A playlist is a list of **blocks**; each block has its own **timer method** (Interval or Tabata) and name.
- **Interval block**: rounds, rest between exercises, rest between rounds, default work time.
- **Tabata block**: work, rest, rounds, number of Tabatas, rest between Tabatas, rotate exercises or repeat one.
- Per exercise: **mode** (Reps with a rep range, Time, Reps in time), **target weight** snapping to owned kit
  (free entry at the gym), optional **rest override**, move to the block above/below.
- **Reorder** blocks and exercises (up/down), duplicate and delete blocks.
- **Duration estimate** per block and per playlist; muscle coverage; validation before saving.
- Library **+** adds to the chosen block.

### Milestone 4: workout player
- **Full-screen player**: huge countdown, coral for work, near-black for rest, current and next exercise,
  target weight and reps, last time, block and round x/y; tablet landscape uses two columns.
- **Interval**: Reps work is open-ended until **DONE**; Time work counts down; Reps-in-time counts down and can end early.
- **Tabata**: rotate or repeat exercises, several Tabatas with rest between; 60 s rest between blocks.
- **Controls**: Pause/Resume, Skip, +10 s (rest), End & save; buttons at least 60 px.
- **Cues**: "Get ready" + 3-2-1 beeps, Go; voice every 5 s from 30 s; every second below 10 s with beeps on 3-2-1;
  "Halfway" on phases over 45 s; next exercise and its weight announced during rest; vibration on phase changes.
- **No drift**: time is computed from timestamps; after the phone sleeps it lands on the exact phase without replaying missed cues.
- **Screen wake lock** while a workout runs (re-acquired when the app returns).
- **Logging during rest**: weight (owned bells, or ±2.5 kg at the gym), reps (prefilled from last time),
  **Easy / OK / Hard**, optional RPE. With no rest after a set, the clock holds until the set is logged or skipped.
- **Tabata log** at the end of the block: weight per exercise, reps per round.
- Every set records planned vs actual reps, weight, duration, feel, RPE, round, set number, device.
- **Summary** at the end (sets, volume, minutes); a workout in progress survives the app being closed (**Resume** on Home).

### Milestone 4b: Health (sauna and cold plunge)
- **Health** tab with **Sauna** and **Cold plunge**: target time, optional temperature (°C), breathing pattern; remembered per type.
- **Session screen** (coral for sauna, near-black for cold): large count-up timer, time to go / over target, progress bar,
  **adjust the target mid-session** (sauna ±5 min, cold ±30 s),
  pause/resume, finish with temperature, Easy/OK/Hard and notes; screen kept on; resumes if the app is closed.
- **Time cues**: sauna every 5 minutes, 1-minute warning, target reached; cold plunge every 30 seconds, 15-second warning, target reached.
- **Guided breathing**: an expanding/shrinking circle with the step and seconds left, soft tick (or spoken "Breathe in / Hold / Breathe out"
  with **Voice guide**) and a light vibration on each step. Patterns: Box 4-4-4-4 (sauna default), Long exhale 4-8 (cold default),
  Physiological sigh, Coherent 5.5-5.5, 4-7-8. Switch pattern mid-session; breathing never talks over a time announcement.
- **This week** totals (minutes and sessions, week starts Monday), recent sessions with delete, short safety notes.
- Sessions sync to a new **Health** tab in the Sheet (added automatically to existing Sheets).

### Health → Body: weight, BMI and measurements
- **Health has two tabs**: **Recovery** (sauna, cold plunge) and **Body**.
- **Body** shows latest weight (and change since the last weigh-in), **BMI** with its WHO category, height, and
  **waist ÷ height** (UK NICE guidance: keep it under 0.5). A note explains that BMI reads high for muscular builds.
- **Log weight**: quick sheet with ±0.1 kg / ±1 kg buttons, BMI shown live.
- **Log measurements**: weight plus 14 sites (neck, shoulders, chest, waist, belly, hips, left/right upper arm, forearm, thigh, calf),
  all optional; your last reading shows in grey; the date can be changed for back-filling; edit or delete any entry later.
- **How to measure**: every site has a **How?** button with a body diagram marking where the tape goes, plus where/how text;
  a full guide page adds the rules for consistent readings (same time of day, tape level and snug, measure after a normal breath out, twice).
- **Over time** chart per metric (weight, BMI or any measured site) and a table of latest values with change vs last and vs first.
- Synced to a new **Body** tab in the Sheet (BMI written as a column for your own analysis); existing Sheets get the tab automatically.

### Milestone 5: performance
- **Per exercise** (on its page): records for heaviest weight, most reps at that weight (and at every weight),
  best estimated 1RM (Epley, only from sets of 1–12 reps; off for ballistic, mobility and combined moves) and best session volume.
- **Chart over time**: top weight and estimated 1RM per session (one kg axis), or volume per session; tooltips on tap.
- **History table**: every session with each set (kg × reps, hard/easy marked) and its volume; tap a date to open the workout.
- **Progression hint** ("Next time"), double progression from the last session:
  top of the range on every set and nothing Hard → next owned bell (or +2.5 kg at the gym);
  any set Hard → stay; all Easy → push reps faster; below the range on most sets → drop a bell or hold;
  a jump of more than a third and over 4 kg (e.g. 12 → 18 kg) → build reps or a set first, or try the heavier bell on set one.
- **In the player**: the hint shows on the log sheet and its weight is prefilled and announced (a slot's target weight still wins).
- **Workout history** (Home → History, and the Stats tab until Milestone 6): every workout with sets and volume;
  open one to edit any set's weight, reps and feel, delete a set, add notes or delete the workout.
- **Keep the screen on**: during sessions only, or whenever the app is open.

### Milestone 6: dashboard and polish
- **Stats tab = weekly dashboard** (weeks start Monday; ‹ › to browse past weeks): workouts, volume (kg × reps),
  sets logged, minutes training.
- **Sets per muscle**: body-map heatmap (one colour, light to dark: 0, 1–3, 4–6, 7–9, 10+ sets) with a legend,
  a ranked list and the muscles not trained. A set counts 1 for primary and ½ for secondary muscles; a Tabata round counts ½.
- **Volume by day** and **last 8 weeks** charts; **sauna and cold plunge** minutes for the week. "All workouts" opens the history.
- **Install polish**: Settings → Install app button, home-screen shortcuts (Health, This week, History), manifest id/language/categories.
- **Setup guide**: [docs/SETUP.md](docs/SETUP.md) covers GitHub, Google Cloud, installing on both devices,
  day-to-day use, troubleshooting, local development and security.

## Settings

| Where | Setting | Default | Range / options | Scope |
|---|---|---|---|---|
| Home | Equipment profile | Home | Home, Gym | This device |
| Settings → Google Drive | Connect / Disconnect | Not connected | | This device |
| Settings → Google Drive | Sync now / Reconnect & sync | | action | This device |
| Settings → Google Drive | Open the Sheet | | action | |
| Settings | Keep the screen on | During sessions | During sessions, Whenever open | This device |
| Settings | Device name (recorded on every set) | Phone / Tablet (detected) | free text | This device |
| Settings → Workout cues | Voice cues | On | on/off | Synced |
| Settings → Workout cues | Beeps | On | on/off | Synced |
| Settings → Workout cues | Vibration | On | on/off | Synced |
| Settings → Workout cues | Halfway cue (phases over 45 s) | On | on/off | Synced |
| Settings → Workout cues | Every 5 seconds from | 30 s | 10–60 s, step 5 | Synced |
| Settings → Workout cues | Every second below | 10 s | 4–15 s | Synced |
| Settings → Workout cues | Test sound | | action | |
| Health | Sauna: target time | 15 min | 1–90 min | Synced |
| Health | Sauna: temperature | empty | any °C | Synced |
| Health | Sauna: breathing pattern | Box 4-4-4-4 | 5 patterns | Synced |
| Health | Cold plunge: target time | 3 min | 0.5–15 min, step 0.5 | Synced |
| Health | Cold plunge: temperature | empty | any °C | Synced |
| Health → Body | Height (used for BMI and waist ÷ height) | empty | 100–230 cm | Synced |
| Health | Cold plunge: breathing pattern | Long exhale 4-8 | 5 patterns | Synced |
| Health session | Target ± during the session | | sauna ±5 min (up to 120), cold ±30 s (up to 30 min) | This session |
| Health session | Guided breathing on/off, Voice guide on/off, pattern | On / Off / per type | | This session |
| Settings → Equipment | Kit per profile (type, weight of one, quantity) | Mario's home kit; gym types | | Synced |
| Settings | Export backup (JSON) | | action | |
| Settings | Install the app | | action (shown until installed) | This device |
| Stats | Week shown | This week | ‹ › past weeks | This screen |
| Playlist editor | Block and exercise settings (see Milestone 3) | | | Synced (per playlist) |

Synced settings live in the Sheet's **Settings** tab as JSON values under the keys `cues`, `health` and `body`.
Health sessions use the workout cue settings for voice, beeps and vibration.

**Fixed for now** (not yet in Settings): get-ready countdown 5 s; rest between blocks 60 s; duration estimate assumes 3 s per rep;
new Interval block 3 rounds / 30 s between exercises / 90 s between rounds / 40 s work; new Tabata block 20 s / 10 s × 8, 60 s between Tabatas.

**Build configuration** (not in the app): `VITE_GOOGLE_CLIENT_ID` (GitHub Actions repository variable), `BASE_PATH` (set by the deploy workflow).

## Security

- No secrets in this repo. `.env*` files are git-ignored.
- Google sign-in uses Google Identity Services in the browser with the `drive.file` scope only:
  the app can see only files it created, never the rest of Drive. No passwords pass through the app.
  Access tokens are held in memory only, never in localStorage or IndexedDB.
- The OAuth client ID is a GitHub Actions **variable** (`VITE_GOOGLE_CLIENT_ID`), not committed.
  It is not a secret; protection comes from the authorised origin and the OAuth test-user list.
- Production builds ship a strict Content Security Policy: scripts only from this site and Google's sign-in script.
- Fonts are self-hosted; no third-party trackers or CDNs. The deploy workflow has least-privilege permissions.

## Google Sheet

- Tabs: Equipment, Exercises, Routines, Sessions, Sets, Health, Body, Settings. Row 1 is the header; one record per row.
- The Google token is kept in memory only, so after the app is closed the header shows **Tap to sync**:
  one tap re-authorises (no password, the Google window closes by itself).

### Editing the Sheet by hand

The app picks up hand edits on the next sync. You do **not** need to touch `updated_at`.

| Tab | Safe to edit |
|---|---|
| Equipment | name, weight_kg, quantity, deleted |
| Exercises | name, primary_muscles, secondary_muscles, form_cues, track_1rm, deleted |
| Routines | name, deleted (definition_json only if it stays valid JSON) |
| Sessions | notes, deleted |
| Sets | actual_reps, weight_kg, rpe, feel, notes, deleted |
| Health | duration_s, temperature_c, feel, notes, deleted |
| Body | date, weight_kg, height_cm, any measurement column, notes, deleted (bmi is recalculated by the app) |
| Settings | value |

Rules: never edit an `id`; to remove something set `deleted` to TRUE (deleting the row makes the app
put it back); muscles are a comma list such as `glutes, upper back`; weights accept `12.5` or `12,5`;
dates can be typed as `07/12/2026 18:30`. A row the app cannot read is skipped and listed in Settings,
and if the device has a good copy it is written back over the broken row.

## Data rules

- All ids are UUIDs generated on the device; timestamps are ISO 8601; weights are kg.
- `weight_kg` is the weight of ONE implement; exercises with `implements = 2` count double for volume.
- Seed data uses fixed ids and an old timestamp so a second device never duplicates it.
- Dates display as dd/mm/yyyy everywhere.

## Setup guide

Step-by-step GitHub, Google Cloud, device setup and troubleshooting: **[docs/SETUP.md](docs/SETUP.md)**.

## Develop

```bash
npm ci
npm test         # unit tests
npm run dev      # http://localhost:5173
npm run build    # production build into dist/
```

## Deploy

Every push to `main` runs the tests, builds, and publishes to GitHub Pages.
One-off setup: repo Settings → Pages → Source: **GitHub Actions**.

## Known limits

- Spoken cues use Android's text-to-speech, which may briefly lower music volume; beeps mix over music.
- If the screen is locked or another app is in front, Chrome pauses the app: no cues until you return
  (the player then resumes on the correct phase). The app keeps the screen on to avoid this.
