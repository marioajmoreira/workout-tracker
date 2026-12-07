# Workout Tracker

Personal kettlebell / dumbbell / gym workout tracker. Installable PWA (React + TypeScript + Vite),
works offline, stores data in IndexedDB and (from milestone 2) syncs to a Google Sheet in my own Drive.

## Status

| Milestone | Scope | State |
|---|---|---|
| 1 | Data model, seed data, exercise library with muscle map, playlist builder, equipment editor, custom and combined exercises | ✅ |
| 2 | Google sign-in, Sheet creation/discovery, sync engine, sync status | ✅ |
| 3 | Routine builder (blocks, modes, per-exercise settings) | ✅ |
| 4 | Workout player, Interval + Tabata timers, voice/beep cues | ✅ |
| 5 | Set logging, last time, PRs, history, charts, progression | |
| 6 | Dashboard, PWA install polish, Google Cloud guide | |

## Security

- No secrets in this repo. `.env*` files are git-ignored.
- Google sign-in (milestone 2) uses Google Identity Services in the browser with the `drive.file` scope only:
  the app can see only files it created, never the rest of Drive. No passwords pass through the app.
  Access tokens are held in memory, never in localStorage.
- The OAuth client ID is a GitHub Actions **variable** (`VITE_GOOGLE_CLIENT_ID`), not committed.
  It is not a secret; protection comes from authorised origins and the OAuth test-user list.
- Production builds ship a strict Content Security Policy: scripts only from this site and Google's sign-in script.
- Fonts are self-hosted; no third-party trackers or CDNs.

## Develop

```bash
npm ci
npm test         # unit tests
npm run dev      # http://localhost:5173
npm run build    # production build into dist/
```

## Deploy

Every push to `main` runs the tests, builds, and publishes to GitHub Pages
(`https://<user>.github.io/workout-tracker/`). One-off setup: repo Settings → Pages → Source: **GitHub Actions**.

## Data rules

- All ids are UUIDs generated on the device; timestamps are ISO 8601; weights are kg.
- `weight_kg` is the weight of ONE implement; exercises with `implements = 2` count double for volume.
- Seed data uses fixed ids and an old timestamp so a second device never duplicates it.
- Dates display as dd/mm/yyyy everywhere.

## Google Sheet sync

- The Sheet "Workout Tracker" is created by the first device that connects; other devices find it
  (Drive search on an app property, limited to files this app created).
- Tabs: Equipment, Exercises, Routines, Sessions, Sets, Settings. Row 1 is the header; one record per row.
- Sync order: pull (merge, last-write-wins on `updated_at` per id), then push the outbox.
  Push re-reads the id column first, so retries never create duplicate rows.
- Sync runs on app open, when the connection returns, when the app comes back to the foreground,
  a few seconds after a change, and from **Sync now**. Never while a timer phase is running.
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
| Settings | value |

Rules: never edit an `id`; to remove something set `deleted` to TRUE (deleting the row makes the app
put it back); muscles are a comma list such as `glutes, upper back`; weights accept `12.5` or `12,5`;
dates can be typed as `07/12/2026 18:30`. A row the app cannot read is skipped and listed in Settings,
and if the device has a good copy it is written back over the broken row.

## Workout player

- Remaining time is always computed from timestamps (`Date.now`), never by counting ticks: no drift,
  and after the app was in the background it resumes exactly on schedule (several phases at once if needed),
  without replaying missed cues.
- Cues (configurable in Settings): "Get ready" + 3-2-1 beeps, then GO; voice every 5 s from 30 s;
  every second below 10 s with beeps on 3-2-1; "Halfway" on phases over 45 s; during rest the next
  exercise and its weight are announced.
- Reps mode: work is open-ended until DONE; the log sheet opens over the rest countdown (weight and reps
  prefilled from last time). With no rest after a set, the clock holds until the sheet is closed.
- Tabata: end-of-block sheet for weight per exercise and reps per round (optional).
- Screen wake lock while a workout runs, re-acquired when the app returns to the front.
- No network calls while a workout runs; the outbox is pushed when it ends.
- A workout in progress is saved on the device, so it can be resumed if the app is closed.
