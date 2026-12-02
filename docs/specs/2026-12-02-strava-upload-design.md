# Direct upload to Strava

## Intent

After a ride the summary shows a Strava button that only opens Strava's upload page. The rider still has to download the .fit and pick it there. Friends who use the app are not technical, so that step, and any setup with their own Strava API app, is too much for them.

The rider wants one "Connect with Strava" step in Settings, where a friend logs in on Strava and approves, and after that a single press on the summary that puts the ride on Strava.

## Goals

- Connect once per browser from Settings: Strava login, approve, back in the app.
- The Strava button on the summary uploads the ride directly and then links to the new activity.
- Strava marks the activity as an indoor trainer ride, named after the workout.
- The app stays a static site on GitHub Pages. The only server part is a small Cloudflare Worker for the token exchange.
- No Strava secret or token ends up in the published code or in a backup file.

Non-goals: reading anything back from Strava (activities, segments, stats), uploading to Garmin (stays a link to the import page), automatic upload at the end of a ride, uploading older rides in bulk.

Anti-goals: a failed or missing Strava connection must never block finishing a ride, saving it or downloading the .fit.

## Approaches

1. One shared Strava API app with a Cloudflare Worker for the token exchange (picked). Friends only log in and approve. Cost: the owner registers the app, deploys the Worker once and asks Strava to raise the athlete limit.
2. Each rider registers their own Strava API app and enters its client ID and secret in Settings. No server and no review, and Strava allows the browser calls. Dropped: too hard for non-technical friends.
3. The shared app's secret in the published code. No server, but anyone can read the secret and act as the app. Dropped.
4. Links to the upload pages only (what ships now). Stays as the fallback when a rider is not connected.

## Design

### Strava app (owner, once)

The owner registers one app on strava.com/settings/api. The "Authorization Callback Domain" is `bartbollen93.github.io`. The client ID is public and goes into the build. The client secret only goes into the Worker.

A new Strava app connects one athlete, the owner. Before friends can connect, the owner asks Strava for a higher athlete limit. Until then everything is built and tested with the owner's account. Strava's brand rules ask for their official "Connect with Strava" button on the connect step, so Settings uses that asset.

### Worker

A new folder `worker/` holds one Cloudflare Worker (`wrangler.toml` plus one TypeScript file). The client ID is a plain variable, the secret a Wrangler secret (`wrangler secret put STRAVA_CLIENT_SECRET`).

Two routes, both `POST` with a JSON body:

- `/token` with `{ code }`: calls `https://www.strava.com/oauth/token` with `grant_type=authorization_code`.
- `/refresh` with `{ refresh_token }`: the same with `grant_type=refresh_token`.

Both return only `access_token`, `refresh_token`, `expires_at`, `scope` and, for `/token`, the athlete's id and first name. Errors from Strava pass through with their status. CORS allows only the Pages origin and `http://localhost:5173`. The Worker keeps nothing and logs no tokens.

The owner deploys it by hand with `npx wrangler deploy`. The app's GitHub Pages workflow does not touch it.

### App configuration

Two build variables, set as GitHub Actions variables and in a local `.env` for development:

- `VITE_STRAVA_CLIENT_ID`
- `VITE_STRAVA_TOKEN_URL` (the Worker's URL)

When either is missing, Settings shows no Strava section and the summary keeps the plain upload page link. Forks and local builds without them work as today.

### Storage

A new IndexedDB store `strava`, added in a version 2 upgrade of the `trainer` database (`db.ts` creates it when `oldVersion < 2`). One record: `{ accessToken, refreshToken, expiresAt, athleteId, athleteName, scope }`.

The tokens sit in their own store, not in `Settings`, so `exportBackup` leaves them out without a special case and `importBackup` never overwrites them. A backup restored on another device needs a new connect there.

`Ride` gets an optional `stravaActivityId?: number`, set after a successful upload. That one is not secret and goes along in backups.

### Connect flow

1. Settings, section "Strava": not connected shows the "Connect with Strava" button. The app writes a random `state` to `sessionStorage` and sends the rider to `https://www.strava.com/oauth/authorize` with `client_id`, `response_type=code`, `redirect_uri` (the app's own URL, `/pain-cave/`), `approval_prompt=auto`, `scope=activity:write` and `state`.
2. Strava sends the rider back to `/pain-cave/?state=...&code=...&scope=...`, or with `error=access_denied` when they cancel.
3. On start the app checks for these parameters before anything else. With a matching `state` and a `scope` that contains `activity:write`, it posts the code to the Worker, stores the result and opens Settings with "Connected as {first name}". It then removes the parameters from the address with `history.replaceState`.
4. A missing `activity:write` (the rider unticked "Upload your activities") shows: "Strava did not allow uploads. Connect again and leave 'Upload your activities' ticked." Nothing is stored. A wrong `state`, a cancel or a Worker error shows a short message in Settings and stores nothing.

Connected shows the athlete's first name and a "Disconnect" button. Disconnect calls `https://www.strava.com/oauth/deauthorize` with the access token and deletes the `strava` record. If the call fails, the record is still deleted.

### Upload

The summary's Strava button depends on the state:

- Not configured or not connected: the current link to Strava's upload page.
- Connected, ride not uploaded: a button with the same Strava look. Pressing it uploads.
- While uploading and while Strava processes: the button is disabled and says "Uploading..." and then "Processing...".
- Done: the button becomes a link "View on Strava" to `https://www.strava.com/activities/{id}`, in a new tab. A ride that has `stravaActivityId` opens the summary in this state.
- Failed: a short message under the buttons and the button returns to "upload", so the rider can try again. The .fit download stays available.

Steps:

1. A valid token: when `expiresAt` is less than 60 seconds away, refresh it through the Worker first and store the new pair. Strava may return a new refresh token, and that one replaces the old.
2. `POST https://www.strava.com/api/v3/uploads` as multipart with `file` (the output of `rideToFit`), `data_type=fit`, `name` (the ride's name), `trainer=1` and `external_id` (the ride id plus `.fit`).
3. A 401 refreshes once and repeats the upload once. A second 401 deletes the `strava` record and shows "Your Strava connection expired. Connect again in Settings."
4. Poll `GET /api/v3/uploads/{id}` every 2 seconds, for at most 60 seconds, until it has an `activity_id` or an `error`.
5. `activity_id`: store it on the ride as `stravaActivityId`.
6. An error that says the file is a duplicate: Strava names the existing activity in the text. Take that id, store it and show "Already on Strava" with the link. Any other error shows Strava's text.
7. After 60 seconds without an answer: "Strava is still processing this ride. Check your Strava feed in a minute." Nothing is stored.

### Settings and summary code

A new module `src/strava/` holds the config check, the token store, the connect and callback handling and the upload with polling. The UI only calls it. `UploadLinks` grows a connected state for the Strava button. The Garmin link does not change.

## Constraints

- Browser calls to Strava are allowed: the token, upload and status endpoints answer with `Access-Control-Allow-Origin: *` (checked on 2026-12-02). The deauthorize endpoint is not checked yet.
- Strava's rate limits are per app, shared by all riders. For a handful of friends that is not a concern.
- Theme tokens: the Strava colours stay the fixed brand tokens in `tokens.css`. The "Connect with Strava" asset is an image and is used as Strava supplies it.
- Tests: the `strava` module is tested with `fetch` mocked, the database upgrade with `fake-indexeddb`, the Worker with its handler called directly. Nothing in the test suite calls Strava.

## Open points

- Strava's review for a higher athlete limit: the owner applies after the first working version. How long it takes is unknown.
- Whether `localhost` is accepted as a callback domain next to `bartbollen93.github.io`. If not, development uses a second Strava app with its own Worker variables.
- Whether `trainer=1` is enough for Strava to show the ride as indoor, or whether the .fit also needs `sub_sport: indoor_cycling` on the session. Check with the first real upload.

## Left to the builder

- Exact placement of the Strava section in Settings, within the existing layout.
- The wording of the processing states, within the texts above.
- Whether the Worker uses a small router or two `if` branches.
