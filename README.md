# Workout Tracker

Personal kettlebell / dumbbell / gym workout tracker. Installable PWA (React + TypeScript + Vite),
works offline, stores data in IndexedDB and (from milestone 2) syncs to a Google Sheet in my own Drive.

## Status

| Milestone | Scope | State |
|---|---|---|
| 1 | Data model, seed data, exercise library with muscle map, playlist builder, equipment editor | ✅ |
| 2 | Google sign-in, Sheet creation/discovery, sync engine, sync status | next |
| 3 | Routine builder (blocks, modes, per-exercise settings) | |
| 4 | Workout player, Interval + Tabata timers, voice/beep cues | |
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
