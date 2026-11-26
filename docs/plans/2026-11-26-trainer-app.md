# Trainer App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A separate static web app that rides `.zwo` workouts in ERG mode on a Zwift Hub One over Web Bluetooth, with free ride on virtual gears, full keyboard control, and `.fit` export.

**Architecture:** Pure TypeScript cores (workout parser, session engine, physics, gears, metrics) with no browser dependencies and full unit tests. A devices layer turns Bluetooth into one `TrainerDevice` interface, with a simulated trainer for development and tests. A `RideController` ties engine, device and recorder together; React screens only render its state and send it actions.

**Tech Stack:** Vite, React 19, TypeScript (strict), Tailwind CSS v4 (`@tailwindcss/vite`), Vitest with jsdom and Testing Library, `idb` plus `fake-indexeddb` for storage tests, `@garmin/fitsdk` for `.fit` encoding and decoding. Node 24.

**Spec:** `docs/specs/2026-11-26-trainer-app-design.md` in the new repo (copied there in Task 1 from workdesk `docs/superpowers/specs/2026-11-26-trainer-app-design.md`). Mockups: https://claude.ai/artifact/1jxMuojS3TW43bvXhhjBdi

## Global Constraints

- Repository: `~/Projects/trainer-app`, a new local git repo. Working app name in the UI: "Trainer" (the real name is still open).
- Runs in Chrome or Edge only; the start screen says so when `navigator.bluetooth` is missing.
- No server, no accounts. Everything is stored in the browser (IndexedDB).
- Colours: components use only semantic tokens (`bg`, `panel`, `panel-raised`, `fg`, `muted`, `accent`, `border`, `in-range`, `near`, `out`, `zone-1` to `zone-5`, plus `on-zone` for text on a zone colour). No hex values or Tailwind palette colours outside `src/theme/tokens.css`. One theme, `dark`, set as `data-theme="dark"` on `<html>`.
- FTP default 236 W. `.zwo` power values are fractions of FTP.
- Session clock runs on timestamps passed in (`now: number` in ms), never on counting ticks.
- Pausing or disconnecting drops the trainer load before anything else.
- Metric units only in the first version.
- Time values in the engine are milliseconds; durations in workouts are seconds.

## Review Focus

1. A `.zwo` file with an element the parser does not know (for example `MaxEffort` or `TextEvent` inside a block): import should fail with a message naming the element, or skip text events, never silently produce a wrong workout. Test in Task 2.
2. A reload mid-ride: the start screen offers to resume the active ride, and the engine continues from the saved position, not from zero. Test in Task 9.
3. Bluetooth drops mid-block: the controller pauses the session, keeps recorded data, and shows a reconnect button; it does not keep advancing the workout. Test in Task 9 with the simulated trainer.
4. Heart rate strap absent or no cadence from the trainer: the screen shows a dash, speed and distance still work, `.fit` export omits the missing fields. Tests in Tasks 11 and 15.
5. Target adjustments stacking: plus 5 W on a block, then plus 1 percent on the session, then skipping back to that block, keeps both adjustments and never sends a negative or zero target. Test in Task 3.

---

## File structure

```
trainer-app/
  docs/specs/2026-11-26-trainer-app-design.md
  docs/plans/2026-11-26-trainer-app.md
  docs/spike-results.md                 Task 0 decisions
  spike/                                Task 0 throwaway pages, deleted in Task 17
  src/
    main.tsx, App.tsx                   screen switch (start, ride, settings, summary)
    theme/tokens.css                    Tailwind theme tokens and the dark theme
    theme/no-raw-colours.test.ts        guard for the token rule
    workout/types.ts, workout/zwo.ts    workout model and .zwo parser
    engine/session.ts                   session engine
    physics/speed.ts, physics/bikes.ts  virtual speed and CdA presets
    gears/gears.ts                      gear table and trainer command
    metrics/power.ts, metrics/zones.ts, metrics/margin.ts
    devices/types.ts, devices/ftms.ts, devices/ftmsCodec.ts,
    devices/heartRate.ts, devices/simulated.ts, devices/click.ts (only if Task 0 says yes)
    storage/db.ts, storage/settings.ts, storage/rides.ts, storage/workouts.ts, storage/backup.ts
    ride/controller.ts, ride/useRide.ts
    keys/shortcuts.ts, keys/useShortcuts.ts
    export/fit.ts
    ui/components/*.tsx, ui/screens/*.tsx
```

---

### Task 0: Spike on the real trainer

Throwaway. No tests, no app code. The result is three decisions written to `docs/spike-results.md`, which Tasks 6, 8 and 16 read.

**Files:**
- Create: `spike/index.html` (plain HTML and inline JS, served with `npx vite spike`)
- Create: `docs/spike-results.md`

- [ ] **Step 1: ERG basics.** Page connects with `navigator.bluetooth.requestDevice({ filters: [{ services: [0x1826] }] })`, subscribes to Indoor Bike Data (`0x2AD2`), writes to the Control Point (`0x2AD9`, with indications on): Request Control (`0x00`), Start (`0x07`), Set Target Power (`0x05`, sint16 W). Buttons for 150 W and 200 W. Show power, cadence and speed live.
- [ ] **Step 2: Load drop.** Try three ways to release the load while pedalling at 200 W and note how each feels: Set Target Resistance Level (`0x04`) to 0, Stop or Pause (`0x08` with `0x02`), and closing the tab. Note what the Hub One does when the page disconnects with `device.gatt.disconnect()` and when the tab is closed.
- [ ] **Step 3: Gear method A (power).** Arrow keys change a gear index (24 gears, ratio from 1.0 to 50/11, geometric). Each second send Set Target Power = steady-state power for the virtual speed `cadence / 60 * ratio * 2.105 m`, using the formula in the spec's Virtual speed section (rider 80 kg, bike 9 kg, CdA 0.32), inlined in the spike page. Ride 10 minutes, shift often.
- [ ] **Step 4: Gear method B (grade).** Set Indoor Bike Simulation Parameters (`0x11`: wind sint16 0.001 m/s, grade sint16 0.01 percent, crr uint8 0.0001, cw uint8 0.01 kg/m) with crr 0.004 and cw 0.51. Each gear shifts the simulated grade by a fixed step; find a step that feels like a real gear. Ride 10 minutes.
- [ ] **Step 5: Zwift Click.** Look up the Click service UUID and handshake in an open-source implementation (for example qdomyos-zwift), try to connect from Chrome and log button presses.
- [ ] **Step 6: Write `docs/spike-results.md`** with exactly these keys and a short note per key:

```
GEAR_METHOD: power | grade
GRADE_STEP_PERCENT: <number, only if grade>
DROP_LOAD: resistance0 | pause
DISCONNECT_BEHAVIOUR: <what the Hub One did>
CLICK_SUPPORTED: yes | no
CLICK_NOTES: <service UUID, handshake, button bytes, or why not>
```

- [ ] **Step 7: Review with Bart.** Show the results; he confirms the gear feel. Commit after Task 1 creates the repo (the spike folder lives in it).

---

### Task 1: Repository, tooling and theme tokens

**Files:**
- Create: `~/Projects/trainer-app` via `npm create vite@latest trainer-app -- --template react-ts`
- Create: `src/theme/tokens.css`, `src/theme/no-raw-colours.test.ts`, `src/App.test.tsx`
- Modify: `src/main.tsx`, `src/App.tsx`, `vite.config.ts`, `index.html`, `package.json`
- Copy: spec and this plan into `docs/specs/` and `docs/plans/`

**Interfaces:**
- Produces: Tailwind utilities `bg-bg`, `bg-panel`, `bg-panel-raised`, `text-fg`, `text-muted`, `text-accent`, `border-border`, `bg-in-range`, `bg-near`, `bg-out`, `bg-zone-1` to `bg-zone-5`, `text-on-zone` (and the matching `text-`, `border-`, `fill-` variants). CSS variables `--color-<token>` usable in inline styles.

- [ ] **Step 1: Scaffold and install.** `npm i -D tailwindcss @tailwindcss/vite vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event fake-indexeddb` and `npm i idb @garmin/fitsdk`. Add `"test": "vitest run"`. Vitest environment `jsdom`, setup file imports `@testing-library/jest-dom/vitest` and `fake-indexeddb/auto`. `git init`, copy spec and plan, move `spike/` and `docs/spike-results.md` in.
- [ ] **Step 2: Write the failing tests.**

```ts
// src/theme/no-raw-colours.test.ts
it('uses no raw colours outside tokens.css', () => {
  // read every file under src/ except theme/tokens.css and *.test.*
  // fail on /#[0-9a-fA-F]{3,8}\b/, /rgba?\(/, and
  // /\b(bg|text|border|fill|stroke|ring)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/
  expect(offenders).toEqual([])
})
// src/App.test.tsx
it('renders the start screen title', () => {
  render(<App />)
  expect(screen.getByText('Trainer')).toBeInTheDocument()
})
```

- [ ] **Step 3: Run** `npm test`. Expected: App test FAIL (no "Trainer" text).
- [ ] **Step 4: Implement `tokens.css`.** `@import "tailwindcss";`, then `@theme inline { --color-bg: var(--bg); ... }` for every token, and `[data-theme="dark"] { ... }` with these values from the mockups: bg `#0E1113`, panel `#161B1E`, panel-raised `#1A1F22`, fg `#F2F4F5`, muted `#9AA4AB`, accent `#C8F169`, border `#2D3438`, in-range `#C8F169`, near `#E5B83C`, out `#FF6B5A`, zone-1 `#8A949B`, zone-2 `#5B9BD5`, zone-3 `#4CBF7A`, zone-4 `#E5B83C`, zone-5 `#FF7A59`, on-zone `#0E1113`. Fonts: Inter for text, Space Grotesk for numbers (Google Fonts link in `index.html`), `font-variant-numeric: tabular-nums` on body. `index.html` sets `<html data-theme="dark">`. `App.tsx` renders a placeholder with the title "Trainer".
- [ ] **Step 5: Run** `npm test`. Expected: PASS. Run `npm run build`. Expected: build succeeds.
- [ ] **Step 6: Commit** `git add -A && git commit -m "Scaffold the trainer app with theme tokens"`

---

### Task 2: Workout model and `.zwo` parser

**Files:**
- Create: `src/workout/types.ts`, `src/workout/zwo.ts`, `src/workout/zwo.test.ts`, `src/workout/fixtures/tempo-3x8.zwo`

**Interfaces:**
- Produces:

```ts
export type Block =
  | { kind: 'steady'; durationSec: number; power: number }            // fraction of FTP
  | { kind: 'ramp'; durationSec: number; powerLow: number; powerHigh: number }
  | { kind: 'free'; durationSec: number }
export type Workout = { id: string; name: string; description: string; blocks: Block[]; totalSec: number }
export function parseZwo(xml: string, id: string): Workout   // throws ZwoError
export class ZwoError extends Error {}
```

- [ ] **Step 1: Write the fixture** `tempo-3x8.zwo`: name "Tempo 3 x 8", `Warmup` 900 s 0.55 to 0.75, `IntervalsT` Repeat 3, OnDuration 480, OffDuration 240, OnPower 0.81, OffPower 0.59, `Cooldown` 600 s 0.6 to 0.45.
- [ ] **Step 2: Write the failing tests.**

```ts
it('parses the tempo fixture into 8 blocks', () => {
  const w = parseZwo(fixture, 'w1')
  expect(w.name).toBe('Tempo 3 x 8')
  expect(w.blocks.map(b => [b.kind, b.durationSec])).toEqual([
    ['ramp', 900], ['steady', 480], ['steady', 240], ['steady', 480],
    ['steady', 240], ['steady', 480], ['steady', 240], ['ramp', 600],
  ])
  expect(w.blocks[1]).toEqual({ kind: 'steady', durationSec: 480, power: 0.81 })
  expect(w.totalSec).toBe(3660)
})
```

More tests:
- `SteadyState Duration="300" Power="0.9"` gives one steady block.
- `Ramp` gives a ramp block; `FreeRide Duration="600"` gives a free block.
- `textevent` elements inside a block are ignored.
- An unknown element `MaxEffort` throws `ZwoError` whose message contains `MaxEffort`.
- Missing `<workout>` element or non-XML text throws `ZwoError`.
- `Power` written as `PowerLow`/`PowerHigh` on `SteadyState` (some exporters do this) uses `PowerLow`.

- [ ] **Step 3: Run** `npx vitest run src/workout`. Expected: FAIL, `parseZwo` not defined.
- [ ] **Step 4: Implement `parseZwo`** with `DOMParser` (`application/xml`, check for `parsererror`). Expand `IntervalsT` into alternating steady blocks; the last off block is kept.
- [ ] **Step 5: Run** the tests. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -am "Parse .zwo workouts"` (add new files first).

---

### Task 3: Session engine

**Files:**
- Create: `src/engine/session.ts`, `src/engine/session.test.ts`

**Interfaces:**
- Consumes: `Workout`, `Block` from Task 2; `powerZone` from Task 5 is not needed here.
- Produces:

```ts
export type SessionState = {
  workout: Workout; ftp: number
  elapsedMs: number            // workout position banked while paused or before the last resume
  runningSince: number | null  // ms timestamp, null when paused
  sessionPercent: number       // e.g. 2 means +2 %
  blockOffsetW: Record<number, number>
}
export type SessionView = {
  blockIndex: number; block: Block; blockLeftMs: number; elapsedMs: number
  targetW: number | null       // null for free blocks
  next: { block: Block; targetW: number | null } | null
  warning: { secondsLeft: 1 | 2 | 3; label: string } | null
  finished: boolean
}
export function createSession(workout: Workout, ftp: number): SessionState   // paused at 0
export function start(s: SessionState, now: number): SessionState
export function pause(s: SessionState, now: number): SessionState
export function view(s: SessionState, now: number): SessionView
export function adjustBlock(s: SessionState, now: number, deltaW: number): SessionState
export function adjustSession(s: SessionState, deltaPercent: number): SessionState
export function skip(s: SessionState, now: number, dir: 1 | -1): SessionState
```

All functions are pure and return new objects; the state is plain JSON so it can be saved.

- [ ] **Step 1: Write the failing tests** with the tempo fixture and FTP 236:
- At 0 ms after `start`: block 0, target for ramp start `round(0.55 * 236)` = 130.
- Ramps interpolate linearly: at 450 s target `round(0.65 * 236)` = 153.
- At 900 s: block 1, target `round(0.81 * 236)` = 191, `blockLeftMs` 480000.
- `pause` at 1000 s then `view` at 5000 s still shows elapsed 1000 s.
- `adjustBlock(+5)` in block 1 gives 196; `adjustSession(+1)` then gives `round(0.81 * 236 * 1.01) + 5` = 198; skip forward and back to block 1 still gives 198 (Review Focus 5).
- Targets never go below 50 W, however far the adjustments go down (Review Focus 5).
- `skip(+1)` from 950 s moves to the start of block 2; `skip(-1)` from inside block 2 moves to the start of block 1; `skip(-1)` in block 0 goes to 0.
- At 1377 s (3 s before the end of block 1): `warning` is `{ secondsLeft: 3, label: 'Easy 139 W in 3' }` (`round(0.59 * 236)` = 139). At 1379.5 s, `secondsLeft` is 1. No warning when there is no next block.
- Label word: `Easy` when the next target is lower, `Hard` when higher, `Steady` when equal, `Free ride` for a free block (no watts: `'Free ride in 3'`).
- At `totalSec`, `finished` is true and `next` is null.

- [ ] **Step 2: Run** `npx vitest run src/engine`. Expected: FAIL.
- [ ] **Step 3: Implement** the functions in `src/engine/session.ts`. Position = `elapsedMs + (runningSince ? now - runningSince : 0)`. Skipping sets the position, not the wall clock.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add the session engine"`

---

### Task 4: Virtual speed and bike presets

**Files:**
- Create: `src/physics/speed.ts`, `src/physics/bikes.ts`, `src/physics/speed.test.ts`

**Interfaces:**
- Produces:

```ts
export type Position = 'hoods' | 'drops' | 'aero'
export type BikeType = 'road' | 'road-clipons' | 'gravel' | 'tt'
export const BIKE_PRESETS: Record<BikeType, Partial<Record<Position, number>>>  // CdA m²
export type RiderParams = { riderKg: number; bikeKg: number; cda: number }
export function steadySpeed(powerW: number, p: RiderParams): number           // m/s
export function powerForSpeed(speedMs: number, p: RiderParams): number        // W at the pedals
export function stepSpeed(speedMs: number, powerW: number, dtSec: number, p: RiderParams): number
```

Constants: efficiency 0.97, crr 0.004, g 9.81, air density 1.225. Presets exactly as the spec table: road hoods 0.32 drops 0.29; road-clipons hoods 0.32 drops 0.29 aero 0.26; gravel hoods 0.36 drops 0.32; tt hoods 0.30 aero 0.23 (tt has no drops).

- [ ] **Step 1: Write the failing tests.**

```ts
const p = { riderKg: 80, bikeKg: 9, cda: 0.32 }
expect(steadySpeed(194, p) * 3.6).toBeCloseTo(33.35, 1)
expect(steadySpeed(194, { ...p, cda: 0.23 }) * 3.6).toBeCloseTo(36.95, 1)
expect(steadySpeed(194, { ...p, cda: 0.36 }) * 3.6).toBeCloseTo(32.15, 1)
expect(steadySpeed(0, p)).toBe(0)
expect(powerForSpeed(steadySpeed(194, p), p)).toBeCloseTo(194, 0)
// momentum: from steady 194 W, a 1 s surge to 400 W raises speed by less than 0.5 km/h
// stepSpeed repeated 300 times at 194 W from 0 converges to steadySpeed within 0.1 km/h
expect(BIKE_PRESETS.tt.drops).toBeUndefined()
```

- [ ] **Step 2: Run** `npx vitest run src/physics`. Expected: FAIL.
- [ ] **Step 3: Implement.** `steadySpeed` by bisection between 0 and 30 m/s (60 iterations). `stepSpeed`: acceleration = (P × 0.97 / max(v, 0.5) − rolling − aero) / total mass, Euler step, floor at 0.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add virtual speed physics and bike presets"`

---

### Task 5: Metrics: power averages, zones and margin

**Files:**
- Create: `src/metrics/power.ts`, `src/metrics/zones.ts`, `src/metrics/margin.ts`, `src/metrics/metrics.test.ts`

**Interfaces:**
- Produces:

```ts
export type Sample = { t: number; watts: number }                 // t in ms
export function rollingAverage(samples: Sample[], now: number, windowSec: 1 | 3 | 10): number | null
export function normalizedPower(perSecondWatts: number[]): number | null   // null under 30 s
export type ZoneNumber = 1 | 2 | 3 | 4 | 5
export type HrZoneBasis = { kind: 'max'; maxHr: number } | { kind: 'threshold'; lthr: number } | { kind: 'custom'; upper: [number, number, number, number] }
export function hrZoneUppers(b: HrZoneBasis): [number, number, number, number]   // inclusive upper bound of Z1..Z4
export function hrZone(bpm: number, uppers: [number, number, number, number]): ZoneNumber
export function powerZone(fractionOfFtp: number): ZoneNumber      // <=0.55 Z1, <=0.75 Z2, <=0.90 Z3, <=1.05 Z4, else Z5
export type MarginState = 'in-range' | 'near' | 'out'
export function marginState(watts: number, targetW: number, marginPct: number): MarginState
```

- [ ] **Step 1: Write the failing tests.**
- `rollingAverage` over samples at 4 Hz uses only samples with `t > now - windowSec*1000`; returns null with no samples in the window.
- `normalizedPower(Array(600).fill(200))` is 200; under 30 values it is null.
- `hrZoneUppers({ kind: 'max', maxHr: 192 })` equals `[114, 134, 153, 172]` (spec: Z1 under 115, Z2 115 to 134, Z3 135 to 153, Z4 154 to 172, Z5 173 and up). Rule: Z1 upper = floor(0.6 × max) − 1, Z2..Z4 upper = floor(0.7, 0.8, 0.9 × max).
- Threshold basis (my call, Friel cycling percentages): uppers are floor(0.80, 0.89, 0.93, 0.99 × LTHR) for Z1..Z4. For LTHR 170: `[136, 151, 158, 168]`.
- `hrZone(148, uppers)` is 3; `hrZone(115, ...)` is 2; `hrZone(173, ...)` is 5.
- `powerZone(140/236)` is 2; `powerZone(191/236)` is 3; `powerZone(1.1)` is 5.
- `marginState` with margin 5 (rule: `abs(watts - target) <= target * m` is `in-range`, `<= target * 2m` is `near`, else `out`): 194 vs 192 is `in-range`; 183 vs 192 is `in-range`; 182 vs 192 is `near` (10 W off, the band edge is 9.6 W); 175 vs 192 is `near`; 170 vs 192 is `out`.

- [ ] **Step 2: Run** `npx vitest run src/metrics`. Expected: FAIL.
- [ ] **Step 3: Implement** the functions. NP: 30 s rolling mean, fourth power, mean, fourth root.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add power, zone and margin metrics"`

---

### Task 6: Virtual gears

**Files:**
- Create: `src/gears/gears.ts`, `src/gears/gears.test.ts`

**Interfaces:**
- Consumes: `powerForSpeed`, `RiderParams` from Task 4; `GEAR_METHOD` and `GRADE_STEP_PERCENT` from `docs/spike-results.md`.
- Produces:

```ts
export type Gear = { index: number; ratio: number; label: string }   // index 1..24, label like "34 x 17"
export const GEARS: Gear[]                                           // 24 gears
export const START_GEAR = 12
export type TrainerCommand =
  | { kind: 'power'; watts: number }
  | { kind: 'simulation'; gradePercent: number; crr: number; cw: number }
export function gearCommand(gear: Gear, cadenceRpm: number, rider: RiderParams): TrainerCommand
export function virtualSpeed(gear: Gear, cadenceRpm: number): number   // m/s, wheel 2.105 m
```

- [ ] **Step 1: Write the failing tests.**
- 24 gears; gear 1 ratio 1.0 label `34 x 34`; gear 24 ratio 50/11 label `50 x 11`; ratios strictly increasing (geometric spacing).
- `virtualSpeed(gear with ratio 2, 90)` is `90 / 60 * 2 * 2.105` m/s.
- If `GEAR_METHOD` is `power`: `gearCommand` returns `{ kind: 'power', watts: round(powerForSpeed(virtualSpeed(...), rider)) }`; a higher gear at the same cadence gives more watts; cadence 0 gives 0 W, and the trainer command is clamped to at least 0.
- If `GEAR_METHOD` is `grade`: `gearCommand` returns grade `(gear.index - START_GEAR) * GRADE_STEP_PERCENT`, crr 0.004, cw 0.51.
- Write only the tests for the chosen method.

- [ ] **Step 2: Run** `npx vitest run src/gears`. Expected: FAIL.
- [ ] **Step 3: Implement.** Label: chainring 34 while `34 / ratio >= 14`, else 50; cog = round(chainring / ratio).
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add virtual gears"`

---

### Task 7: Storage, settings and backup

**Files:**
- Create: `src/storage/db.ts`, `src/storage/settings.ts`, `src/storage/workouts.ts`, `src/storage/rides.ts`, `src/storage/backup.ts`, `src/storage/storage.test.ts`

**Interfaces:**
- Consumes: `Workout` (Task 2), `SessionState` (Task 3), `BikeType`, `Position` (Task 4), `HrZoneBasis` (Task 5), `Binding` (defined here, used by Task 10).
- Produces:

```ts
export type Binding = { key: string; shift?: boolean }
export type Action = 'togglePause' | 'up' | 'down' | 'bigUp' | 'bigDown' | 'nextBlock' | 'prevBlock'
  | 'toggleErg' | 'cyclePosition' | 'lap' | 'fullscreen' | 'help'
export type Settings = {
  ftp: number; riderKg: number | null; maxHr: number
  bikeType: BikeType; bikeKg: number; cda: Record<Position, number | null>
  powerWindowSec: 1 | 3 | 10; marginPct: number; targetStepW: number; sessionStepPct: number
  keepAwake: boolean; hrZones: HrZoneBasis; startGear: number
  shortcuts: Record<Action, Binding>; theme: 'dark'
  devices: { trainerId?: string; hrId?: string; clickId?: string }
}
export const DEFAULT_SETTINGS: Settings
export function loadSettings(): Promise<Settings>
export function saveSettings(s: Settings): Promise<void>
export function saveWorkout(w: Workout): Promise<void>; export function listWorkouts(): Promise<Workout[]>; export function deleteWorkout(id: string): Promise<void>
export type RideSample = { t: number; watts: number | null; cadence: number | null; hr: number | null; speedMs: number; distanceM: number; targetW: number | null }
export type Ride = { id: string; workoutId: string | null; name: string; startedAt: number; status: 'active' | 'done'; session: SessionState | null; laps: number[]; durationSec: number }
export function createRide(r: Ride): Promise<void>; export function updateRide(r: Ride): Promise<void>
export function appendSamples(rideId: string, samples: RideSample[]): Promise<void>
export function getSamples(rideId: string): Promise<RideSample[]>
export function activeRide(): Promise<Ride | null>; export function listRides(): Promise<Ride[]>; export function deleteAllRides(): Promise<void>
export function exportBackup(): Promise<string>       // JSON with version 1
export function importBackup(json: string): Promise<void>   // throws on wrong version
```

Defaults: ftp 236, riderKg null, maxHr 192, bikeType `road-clipons`, bikeKg 9, cda from `BIKE_PRESETS['road-clipons']` (hoods 0.32, drops 0.29, aero 0.26), powerWindowSec 3, marginPct 5, targetStepW 5, sessionStepPct 1, keepAwake true, hrZones max 192, startGear 12, theme `dark`. Shortcuts: togglePause Space (`' '`), up `ArrowUp` shift false, down `ArrowDown` shift false, bigUp `ArrowUp` shift true, bigDown `ArrowDown` shift true, nextBlock `ArrowRight`, prevBlock `ArrowLeft`, toggleErg `e`, cyclePosition `a`, lap `l`, fullscreen `f`, help `?`.

- [ ] **Step 1: Write the failing tests** (fake-indexeddb): defaults when nothing is saved; save and load round trip; a saved settings object missing a newer key is merged with defaults; workouts save, list, delete; ride with 3 appended batches returns samples in order; `activeRide` returns the one with status `active`; `exportBackup` then `deleteAllRides` then `importBackup` restores rides and samples; `importBackup('{"version":2}')` throws.
- [ ] **Step 2: Run** `npx vitest run src/storage`. Expected: FAIL.
- [ ] **Step 3: Implement** with `idb`: database `trainer`, version 1, stores `settings` (single key `settings`), `workouts` (key `id`), `rides` (key `id`), `samples` (key `[rideId, t]`, index `rideId`).
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Store settings, workouts and rides in IndexedDB"`

---

### Task 8: Devices layer

**Files:**
- Create: `src/devices/types.ts`, `src/devices/ftmsCodec.ts`, `src/devices/ftms.ts`, `src/devices/heartRate.ts`, `src/devices/simulated.ts`, `src/devices/devices.test.ts`

**Interfaces:**
- Consumes: `TrainerCommand` (Task 6), `DROP_LOAD` from `docs/spike-results.md`.
- Produces:

```ts
export type TrainerData = { t: number; watts: number | null; cadence: number | null; speedKmh: number | null }
export type ConnectionState = 'disconnected' | 'connecting' | 'connected'
export interface TrainerDevice {
  readonly name: string
  onData(cb: (d: TrainerData) => void): () => void
  onState(cb: (s: ConnectionState) => void): () => void
  setTargetPower(watts: number): Promise<void>
  send(cmd: TrainerCommand): Promise<void>
  dropLoad(): Promise<void>
  disconnect(): Promise<void>
}
export interface HeartRateDevice { readonly name: string; onHr(cb: (bpm: number, t: number) => void): () => void; onState(cb: (s: ConnectionState) => void): () => void; disconnect(): Promise<void> }
// ftmsCodec.ts (pure)
export function parseIndoorBikeData(view: DataView): { watts: number | null; cadence: number | null; speedKmh: number | null }
export function encodeRequestControl(): Uint8Array        // [0x00]
export function encodeStart(): Uint8Array                 // [0x07]
export function encodeTargetPower(w: number): Uint8Array  // [0x05, lo, hi] sint16
export function encodeResistance(level: number): Uint8Array   // [0x04, value]
export function encodePause(): Uint8Array                 // [0x08, 0x02]
export function encodeSimulation(gradePercent: number, crr: number, cw: number): Uint8Array  // [0x11, wind16=0, grade16 (0.01 %), crr8 (0.0001), cw8 (0.01)]
export function parseHeartRate(view: DataView): number    // flag bit 0: uint16 instead of uint8
// ftms.ts / heartRate.ts
export function connectTrainer(rememberedId?: string): Promise<TrainerDevice>   // Web Bluetooth, service 0x1826
export function connectHeartRate(rememberedId?: string): Promise<HeartRateDevice> // service 0x180D, char 0x2A37
// simulated.ts
export function createSimulatedTrainer(opts?: { cadence?: number }): TrainerDevice & { failNow(): void }
```

- [ ] **Step 1: Write the failing codec tests.**
- Indoor Bike Data `[0x44, 0x00, 0x5C, 0x0C, 0xB6, 0x00, 0xC2, 0x00]` (flags: cadence and power present, bit 0 clear so speed present) parses to `{ speedKmh: 31.64, cadence: 91, watts: 194 }`.
- Flags `0x0040` with power only (speed still present because bit 0 is clear): `[0x40, 0x00, 0x00, 0x00, 0x96, 0x00]` gives cadence null, watts 150.
- Flag bits 3, 4 and 5 present (average cadence uint16, total distance uint24, resistance sint16) are skipped correctly before power.
- `encodeTargetPower(194)` is `[0x05, 0xC2, 0x00]`; `encodeSimulation(1.5, 0.004, 0.51)` is `[0x11, 0, 0, 150, 0, 40, 51]`.
- `parseHeartRate([0x00, 148])` is 148; `parseHeartRate([0x01, 0x2C, 0x01])` is 300.
- Simulated trainer: after `setTargetPower(200)` it emits watts 200 at 4 Hz with cadence 90; after `dropLoad()` it emits watts under 60; `failNow()` emits state `disconnected`.

- [ ] **Step 2: Run** `npx vitest run src/devices`. Expected: FAIL.
- [ ] **Step 3: Implement** the codec, the simulated trainer, then the Web Bluetooth wrappers. The trainer wrapper requests control and starts on connect, queues control point writes so only one is in flight, and implements `dropLoad` with the `DROP_LOAD` method from the spike. Remembered devices use `navigator.bluetooth.getDevices()` and `device.id`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Manual check** with the Hub One: connect from a temporary button in `App.tsx`, set 150 W, see data, drop the load. Remove the button.
- [ ] **Step 6: Commit** `git commit -m "Add the devices layer with FTMS, heart rate and a simulated trainer"`

---

### Task 9: Ride controller

**Files:**
- Create: `src/ride/controller.ts`, `src/ride/useRide.ts`, `src/ride/controller.test.ts`

**Interfaces:**
- Consumes: Tasks 3 to 8.
- Produces:

```ts
export type RideMode = 'erg' | 'free'
export type RideSnapshot = {
  session: SessionView | null; mode: RideMode; paused: boolean; connection: ConnectionState
  wattsAvg: number | null; wattsNow: number | null; targetW: number | null; margin: MarginState | null
  cadence: number | null; hr: number | null; hrZone: ZoneNumber | null
  speedKmh: number; distanceKm: number; position: Position; gear: Gear
  rideSec: number; laps: number[]
}
export class RideController {
  constructor(deps: { trainer: TrainerDevice; hr?: HeartRateDevice; settings: Settings; workout: Workout | null; now?: () => number; resume?: Ride })
  start(): Promise<void>
  tick(): Promise<void>               // called every 250 ms by useRide; safe to call late
  togglePause(): Promise<void>
  up(): void; down(): void; bigUp(): void; bigDown(): void      // target in ERG, gears in free mode
  nextBlock(): void; prevBlock(): void
  toggleErg(): void; cyclePosition(): void; lap(): void
  finish(): Promise<Ride>
  subscribe(cb: (s: RideSnapshot) => void): () => void
}
export function useRide(c: RideController | null): RideSnapshot | null
```

Rules the tests pin:
- `tick` computes everything from `now()`, records one `RideSample` per whole ride second and flushes them with `appendSamples` every 5 s and on pause; the ride record (with the engine state) is updated at each flush.
- ERG mode sends `setTargetPower` only when the rounded target changes. Free blocks and free mode send `gearCommand` at most once per second.
- `up`/`down` in ERG call `adjustBlock(±targetStepW)`, `bigUp`/`bigDown` call `adjustSession(±sessionStepPct)`; in free mode they shift 1 or 3 gears, clamped to 1..24.
- `togglePause` to paused calls `trainer.dropLoad()` before pausing the session.
- On connection state `disconnected`: drop load is not possible, so the session pauses, samples flush, and `connection` reports `disconnected` (Review Focus 3).
- `cyclePosition` steps through the positions that have a CdA for the bike type.
- Speed: ERG uses `steadySpeed` of the 1 s power; free mode uses `stepSpeed`. Without `riderKg`, use 75 kg.
- Wake lock requested on `start` when `keepAwake`, released on pause and finish; `beforeunload` calls `dropLoad` as a best effort.

- [ ] **Step 1: Write the failing tests** with the simulated trainer, fake-indexeddb and a fake clock: target sent once per change; pause drops load first (spy order); disconnect pauses and keeps samples; samples are one per second and flushed in batches of 5; resume from a saved `Ride` continues at the saved session position (Review Focus 2); `up` in ERG adds 5 W, in free mode shifts one gear; finish marks the ride `done` with `durationSec`.
- [ ] **Step 2: Run** `npx vitest run src/ride`. Expected: FAIL.
- [ ] **Step 3: Implement** the controller and the `useRide` hook (`useSyncExternalStore` on `subscribe`, plus a 250 ms interval that calls `tick`).
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add the ride controller"`

---

### Task 10: Keyboard shortcuts

**Files:**
- Create: `src/keys/shortcuts.ts`, `src/keys/useShortcuts.ts`, `src/keys/shortcuts.test.ts`

**Interfaces:**
- Consumes: `Action`, `Binding`, `Settings` (Task 7), `RideController` (Task 9).
- Produces:

```ts
export function matchAction(e: Pick<KeyboardEvent, 'key' | 'shiftKey'>, bindings: Record<Action, Binding>): Action | null
export function bindingLabel(b: Binding): string        // "Space", "Shift + Up", "E", "?"
export function findConflict(bindings: Record<Action, Binding>, action: Action, b: Binding): Action | null
export function useShortcuts(bindings: Record<Action, Binding>, handlers: Partial<Record<Action, () => void>>): void
```

- [ ] **Step 1: Write the failing tests:** Space matches `togglePause`; ArrowUp without shift is `up`, with shift is `bigUp`; `E` and `e` both match `toggleErg`; `?` matches `help` whatever the shift state; keys typed into an `<input>` are ignored by `useShortcuts`; `findConflict` reports the action already using a binding; `bindingLabel` gives the strings above.
- [ ] **Step 2: Run** `npx vitest run src/keys`. Expected: FAIL.
- [ ] **Step 3: Implement.** `useShortcuts` listens on `window` `keydown`, calls `preventDefault` for matched keys.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add keyboard shortcuts"`

---

### Task 11: Ride screen components

**Files:**
- Create: `src/ui/components/PowerPanel.tsx`, `MarginBar.tsx`, `StatCard.tsx`, `HeartRateCard.tsx`, `WorkoutProfile.tsx`, `GearCard.tsx`, `ShortcutBar.tsx`, `ShortcutHelp.tsx`, `src/ui/components/components.test.tsx`
- Modify: `src/theme/tokens.css` (pulse keyframes)

**Interfaces:**
- Consumes: `RideSnapshot` (Task 9), `powerZone`, `MarginState` (Task 5), `bindingLabel` (Task 10).
- Produces: `<PowerPanel snapshot settings />`, `<MarginBar watts targetW marginPct />`, `<StatCard label value unit badge? />`, `<HeartRateCard hr zone />`, `<WorkoutProfile workout ftp elapsedMs />`, `<GearCard gear total />`, `<ShortcutBar bindings mode />`, `<ShortcutHelp bindings open onClose />`.

Look: mockup A (https://claude.ai/artifact/1jxMuojS3TW43bvXhhjBdi, artboards "A. Big numbers", "A, last 3 seconds of a block", "A with ERG off and virtual gears").

- [ ] **Step 1: Write the failing tests** (Testing Library):
- PowerPanel label reads `Power, 3 s average` for window 3 and `Power, 10 s average` for 10; shows a dash when watts is null.
- MarginBar: status text `In range, 182 to 202 W` for 194 vs 192 at 5 percent; it has the class `bg-near` or `bg-out` in the other states; `role="img"` with an `aria-label` naming power and range.
- PowerPanel with `session.warning` set: has the class `pulse`, the label `Easy 139 W in 2` is visible, and the CSS variable `--pulse-color` is `var(--color-zone-2)` for a next target of 139 W at FTP 236.
- HeartRateCard: 148 with zone 3 shows `Z3` and has `bg-zone-3`; null heart rate shows a dash and the panel colour (Review Focus 4).
- StatCard for cadence null shows a dash.
- WorkoutProfile: one bar per block with width proportional to duration and class `bg-zone-N` from `powerZone`; progress marker at `elapsed / total` percent.
- GearCard: `12` and `of 24` and `Virtual 34 x 17` style label from the gear.
- ShortcutHelp lists every action with its `bindingLabel`.

- [ ] **Step 2: Run** `npx vitest run src/ui/components`. Expected: FAIL.
- [ ] **Step 3: Implement** with tokens only. Pulse in `tokens.css`: `@keyframes block-pulse` animating an inset box-shadow from `color-mix(in oklab, var(--pulse-color) 8%, transparent)` to 42 percent plus an outer ring, 1 s, `ease-in-out`, infinite; `@media (prefers-reduced-motion: reduce)` shows the 30 percent state without animation.
- [ ] **Step 4: Run** the tests, including `no-raw-colours`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add ride screen components"`

---

### Task 12: Ride screen and free ride

**Files:**
- Create: `src/ui/screens/RideScreen.tsx`, `src/ui/screens/RideScreen.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: Tasks 9 to 11.
- Produces: `<RideScreen controller settings onFinish={(ride) => void} />`.

Layout from mockup A: header (workout name, block line "Interval 2 of 3 at 185 to 200 W" style subtitle from the block, ERG pill, device pills), main grid of three columns with PowerPanel over two columns and the right column with block time left (with "Next: 4 min easy at 140 W"), then a 2 by 2 grid of HeartRateCard, cadence, speed (badge = position name: Hoods, Drops, Aero bars) and distance; WorkoutProfile with elapsed and left; ShortcutBar. In free mode the time-left card becomes GearCard and the header says "Free ride".

- [ ] **Step 1: Write the failing tests** with a controller on the simulated trainer and a fake clock: pressing ArrowUp raises the shown target by 5; pressing `e` switches to the gear card; pressing `a` changes the speed badge from Hoods to Drops; pressing Space shows a paused state; `?` opens the shortcut list; a disconnect shows a "Reconnect trainer" button.
- [ ] **Step 2: Run** `npx vitest run src/ui/screens/RideScreen`. Expected: FAIL.
- [ ] **Step 3: Implement** the screen and route to it from `App.tsx` (simple state switch: `start | ride | settings | summary`). `fullscreen` toggles `document.documentElement.requestFullscreen()` and `document.exitFullscreen()`; `lap` adds the current ride second to `laps`. When the workout finishes, the controller finishes the ride and the app shows the summary.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add the ride screen"`

---

### Task 13: Start screen

**Files:**
- Create: `src/ui/screens/StartScreen.tsx`, `src/ui/screens/StartScreen.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `connectTrainer`, `connectHeartRate` (Task 8), `parseZwo` (Task 2), storage (Task 7).
- Produces: `<StartScreen onRide={(workout: Workout | null, resume?: Ride) => void} onSettings={() => void} />`.

Look: artboard "Start screen". Devices column (trainer, heart rate, shifters only when Task 0 says Click works), workout list with a mini profile, "Import .zwo" (file input, multiple files), "Free ride" row, FTP in the header, Settings button, footer "Works in Chrome or Edge. Rides are saved in this browser and can be exported as .fit for Strava."

- [ ] **Step 1: Write the failing tests:** importing the tempo fixture adds "Tempo 3 x 8" with "61 min"; importing a file with `MaxEffort` shows an error naming it and adds nothing (Review Focus 1); an active ride in storage shows a "Resume ride" banner that calls `onRide` with that ride; without `navigator.bluetooth` the connect buttons are disabled and a message says to use Chrome or Edge; Ride is disabled until a trainer is connected.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add the start screen"`

---

### Task 14: Settings screen

**Files:**
- Create: `src/ui/screens/SettingsScreen.tsx`, `src/ui/screens/SettingsScreen.test.tsx`

**Interfaces:**
- Consumes: Settings and backup (Task 7), `BIKE_PRESETS` (Task 4), `hrZoneUppers` (Task 5), `findConflict`, `bindingLabel` (Task 10).
- Produces: `<SettingsScreen onBack={() => void} />`; saves on every change.

Look: artboard "Settings". Sections: Rider, Bike, During a ride, Virtual gears, Devices, Heart rate zones, Shortcuts, Data. The first-ride prompt for weight from the spec is handled here: when `riderKg` is null the Rider section shows "Add your weight for a better speed".

- [ ] **Step 1: Write the failing tests:** changing bike type to `tt` fills CdA hoods 0.30 and aero 0.23 and hides drops; editing a CdA keeps the edit until the type changes again; choosing 10 s saves `powerWindowSec` 10; heart rate zones for max 192 show "under 115", "115 to 134", "135 to 153", "154 to 172", "173 and up"; custom zones accept four boundaries and reject a lower one after a higher one; rebinding `lap` to `e` reports the conflict with ERG and does not save; Forget on the trainer clears `devices.trainerId`; Reset to defaults restores the table; Export creates a download; Delete all rides asks for confirmation first.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Add the settings screen"`

---

### Task 15: Ride summary and `.fit` export

**Files:**
- Create: `src/export/fit.ts`, `src/export/fit.test.ts`, `src/ui/screens/SummaryScreen.tsx`, `src/ui/screens/SummaryScreen.test.tsx`

**Interfaces:**
- Consumes: `Ride`, `RideSample` (Task 7), `normalizedPower` (Task 5).
- Produces: `export function rideToFit(ride: Ride, samples: RideSample[]): Uint8Array`; `<SummaryScreen ride onDone />`.

- [ ] **Step 1: Write the failing tests.** Encode a 10 minute ride with laps at 300 s, decode it with the `@garmin/fitsdk` Decoder: no errors; 600 record messages; first record power and heart rate match; session sport `cycling`, sub sport `indoorCycling`; total distance matches the last sample; 2 lap messages. A ride without heart rate has no `heartRate` field in records (Review Focus 4). Summary shows time, average power, normalised power, average heart rate, and a "Download .fit" button whose file name is `YYYY-MM-DD-<workout name>.fit`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with the SDK `Encoder`: file_id (type activity, manufacturer development), records, laps, session, activity. Timestamps from `startedAt` plus sample `t`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Manual check:** upload one exported file to Strava by hand; it shows as an indoor ride with power, cadence and heart rate.
- [ ] **Step 6: Commit** `git commit -m "Add the ride summary and .fit export"`

---

### Task 16: Zwift Click (only if `CLICK_SUPPORTED: yes`)

**Files:**
- Create: `src/devices/click.ts`, `src/devices/click.test.ts`
- Modify: `src/ui/screens/StartScreen.tsx` (shifters row), `src/ride/controller.ts` (accept a click device)

**Interfaces:**
- Produces: `export function parseClickNotification(view: DataView): ('plus' | 'minus')[]` and `connectClick(rememberedId?: string): Promise<{ onPress(cb: (b: 'plus' | 'minus') => void): () => void; disconnect(): Promise<void> }>`. Plus maps to `up`, minus to `down` on the controller.

- [ ] **Step 1: Write the failing tests** with the byte sequences recorded in `CLICK_NOTES`: plus press, minus press, both released.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the parser and the connection with the handshake from the spike.
- [ ] **Step 4: Run.** Expected: PASS. Manual check: shift with the Click in free ride.
- [ ] **Step 5: Commit** `git commit -m "Shift with the Zwift Click"`

If `CLICK_SUPPORTED: no`, skip this task and leave the shifters row out of the start screen.

---

### Task 17: First real ride

**Files:**
- Delete: `spike/`
- Create: `README.md` (how to run: `npm install`, `npm run dev`, open in Chrome; how to import a `.zwo`; known limits from the spec)

- [ ] **Step 1: Run** `npm test` and `npm run build`. Expected: all tests pass, build succeeds.
- [ ] **Step 2: Bart rides one full session** on the Hub One with the heart rate strap and the keyboard only, including a pause, a skipped block, a target change, a switch to free ride and back, and a position change.
- [ ] **Step 3: Check** the block change pulse, the margin colours, the heart rate zone colour, that a closed tab mid-ride leaves the trainer in the state Task 0 recorded, and that reloading offers Resume.
- [ ] **Step 4: Export** the `.fit`, upload it to Strava, and check that workdesk History picks it up after a sync.
- [ ] **Step 5: Commit** `git commit -m "Remove the spike and add a README"`

---

## Not in this plan

- Structured steps and a `.zwo` export for the Thursday sessions in workdesk (`data/training/maastriathlon-2027-07-04.json`). Planned separately in workdesk.
- Hosting for friends, themes beyond `dark`, a workout editor, automatic Strava upload, a virtual road.
