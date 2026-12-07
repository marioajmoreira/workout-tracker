# Workout Tracker: setup, deploy and run guide

Everything needed to set the app up from nothing, keep it running and fix the usual problems.
Live app: `https://marioajmoreira.github.io/workout-tracker/`

## 1. What runs where

| Piece | Where | Who can see it |
|---|---|---|
| App code | GitHub repo `marioajmoreira/workout-tracker` (public) | Anyone; it holds no secrets or data |
| App hosting | GitHub Pages, deployed by GitHub Actions on every push to `main` | Anyone with the link, but only test users can sign in to Google |
| Working copy of your data | IndexedDB on each phone/tablet | That device only |
| Source of truth | Google Sheet "Workout Tracker" in your Drive | You |
| Google sign-in | Google Cloud project "Workout Tracker", OAuth client (web) | You |

## 2. GitHub (one-off)

1. Repo: `marioajmoreira/workout-tracker`, public, no README/.gitignore/licence when created.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. **Settings → Secrets and variables → Actions → Variables → New repository variable**:
   `VITE_GOOGLE_CLIENT_ID` = the OAuth client ID from step 3 below. It is a *variable*, not a secret: client IDs are public by design.
4. Every push to `main` runs the tests, builds and deploys (`.github/workflows/deploy.yml`, least-privilege permissions).
   To redeploy without a code change: **Actions → Test and deploy → Run workflow** (or re-run the latest run).
5. Claude's access: **GitHub → Settings → Applications → Installed GitHub Apps → Claude → Configure → Only select repositories**
   with just this repo. Revoke there at any time.

## 3. Google Cloud (one-off, on a computer)

1. **https://console.cloud.google.com**, signed in with the Gmail whose Drive should hold the Sheet.
   Project picker → **New project** → `Workout Tracker` → Create → select it.
2. **APIs & Services → Library**: enable **Google Sheets API** and **Google Drive API**.
3. **Google Auth Platform** (older UI: "OAuth consent screen"):
   - **Branding**: app name `Workout Tracker`, support and developer email = your Gmail.
   - **Audience**: **External**, publishing status **Testing**. **Test users → Add users →** your Gmail. Only listed test users can sign in.
   - **Data access → Add or remove scopes**: only `.../auth/drive.file`. Nothing else.
4. **Clients → Create client → Web application**, name `Workout Tracker web`:
   - Authorised JavaScript origins: `https://marioajmoreira.github.io` and `http://localhost:5173`
   - Authorised redirect URI: `https://marioajmoreira.github.io/workout-tracker/`
   - Create, copy the **Client ID** (ends `.apps.googleusercontent.com`). Ignore the client secret: a browser app never uses it.
5. Put the client ID in the GitHub variable (section 2, step 3) and redeploy.

## 4. Phone and tablet (Android, Chrome)

1. Open the live link in **Chrome** → **⋮ → Add to Home screen / Install app** (or Settings → **Install Workout Tracker**).
   Open it from the icon: full screen, works offline. Long-press the icon for shortcuts (Health, This week, History).
2. **Settings → Device name**: "Phone" / "Tablet" (recorded on every set).
3. **Settings → Connect Google Drive** → choose the test-user Gmail → "Google hasn't verified this app" → **Advanced → Go to Workout Tracker (unsafe)**
   → the permission screen must mention only *files you use with this app* → **Continue**.
   - First device: the summary says **Sheet created**.
   - Second device: same steps; it **finds** the existing Sheet. Check Drive has exactly one "Workout Tracker".
4. After the app has been closed the header shows **Tap to sync**: one tap re-authorises (the Google window closes by itself).
   The token is held in memory only, never stored on the device.
5. **Settings → Workout cues → Test sound** with music playing, and **Keep the screen on** as you prefer.
   Turn **battery saver off** while training, or Android may refuse to keep the screen on.

## 5. Day to day

- **Sync** runs on app open, when back online, when returning to the app, a few seconds after a change, after each workout,
  and from the header pill / **Sync now**. Never during a timer.
- **Editing the Sheet by hand** is fine for the columns listed in the README ("Editing the Sheet by hand"); the app picks it up on the next sync.
  To remove a row, set `deleted` to TRUE rather than deleting it.
- **Backups**: the Sheet is the main copy (Google keeps version history: File → Version history).
  Settings → **Export backup (JSON)** gives a local file as a second copy.
- **Updates**: a new version installs itself the next time the app is opened after a deploy; close and reopen once to pick it up.

## 6. Troubleshooting

| What you see | Cause | Fix |
|---|---|---|
| "Access blocked: … has not completed the Google verification process" | Signed-in Gmail is not a test user, or the wrong account was picked | Add it under Google Auth Platform → Audience → Test users; pick that account in the Google window |
| "Error 400: origin_mismatch" | Origin not registered exactly | Origin must be `https://marioajmoreira.github.io` (no path, no trailing slash); wait 5–10 min after saving |
| "Error 401: invalid_client" | Client ID in GitHub doesn't match Cloud | Update `VITE_GOOGLE_CLIENT_ID`, redeploy |
| Settings says "This build has no Google client ID" | Build ran before the variable existed | Actions → re-run the latest deploy |
| Permission screen asks for your whole Drive | Wrong scope configured | Data access must list only `drive.file` |
| Header stuck on **Tap to sync** | Normal after the app was closed | Tap it once |
| **Sync error** | Network or Google problem; the message is in Settings → Google Drive | Tap **Sync now**; nothing is lost, the outbox keeps every change |
| Two "Workout Tracker" Sheets | A device connected before the first one finished | Keep the older one; on the other device Disconnect, then Connect again |
| Screen dims mid-workout | Battery saver blocks the wake lock | Turn battery saver off while training |
| Voice lowers the music briefly | Android text-to-speech ducks other audio | Turn voice off and keep beeps (Settings → Workout cues) |
| No cues while the phone is locked | Chrome pauses web apps in the background | Keep the app in front; it resumes on the correct phase when you return |

## 7. Local development

```bash
git clone https://github.com/marioajmoreira/workout-tracker && cd workout-tracker
npm ci
echo "VITE_GOOGLE_CLIENT_ID=<your client id>" > .env.local   # git-ignored
npm test          # unit tests (timer engine, cues, sync merge, PRs/1RM, dashboard …)
npm run dev       # http://localhost:5173  (registered as an authorised origin)
npm run build     # production build in dist/ (adds the Content Security Policy)
```

## 8. Security summary

- No secrets in the repo; `.env*` is git-ignored; the client ID is a public value kept in a GitHub variable.
- `drive.file` scope only: the app can open only the files it created. Tokens live in memory only.
- Only Google accounts listed as test users can sign in. The site serves a strict Content Security Policy
  (scripts only from this site and Google's sign-in script), self-hosted fonts, no trackers.
- To cut access: Google Account → Security → Third-party access → Workout Tracker → Remove access;
  GitHub → Applications → Claude → revoke; delete the OAuth client in Google Cloud.
