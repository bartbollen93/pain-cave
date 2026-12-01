# Cadence Targets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Workout blocks carry a cadence range that the ride screen shows and colours, and every block with a range gets "% in cadence range" in its score.

**Architecture:** The range travels as data: workdesk `RideStep.rpm` and .zwo cadence attributes become `Block.cadence`. The ride controller copies the current block's range into every recorded second (`RideSample.cadenceRange`) and into the snapshot, independent of ERG. `blockScore` judges cadence against that range, and the ride and summary screens show the result.

**Tech Stack:** TypeScript, React, Vitest, Tailwind (trainer app, Vite); TypeScript, Vitest (workdesk, Next.js).

**Spec:** `docs/specs/2026-12-01-cadence-targets-design.md`

## Global Constraints

- Trainer app work happens in the worktree `/Users/bartbollen/Projects/trainer-app-cadence` on `feature/cadence-targets`. Never touch `/Users/bartbollen/Projects/trainer-app` (its `main` has uncommitted work).
- Workdesk work happens in a worktree `/Users/bartbollen/Projects/workdesk-cadence` on a new branch `feature/cadence-targets` from `main`. The workdesk `main` checkout has unrelated uncommitted changes that stay untouched.
- The cadence range never changes what the trainer is asked to hold. ERG and the gears behave exactly as today.
- The range is shown, recorded and scored in every mode while a workout runs (ERG on, ERG off, free blocks).
- Valid range: both numbers integers from 30 to 150 and low at most high. An invalid range from the plan is dropped and the block kept.
- "Near" is within 5 rpm outside the range. No cadence (null or 0) is out.
- The first 5 seconds of a block are not judged (the existing `SETTLE_SEC`).
- A single ZWO `Cadence` value becomes a range of plus and minus 5 rpm.
- Copy: block line "cadence 105 to 110", card "105 to 110 rpm", score "N% in cadence range". Plain ASCII punctuation, no dashes as separators.
- Colours come from theme tokens (`text-in-range`, `text-near`, `text-out`). The theme class tests and snapshots stay green.
- `RideSample.cadenceRange` is optional so older saved rides keep loading.
- Commit messages: imperative, plain sentence subject like the existing history, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- A ride with ERG off through a block with a range: the card still shows and colours the range, and the samples carry it. Test in Task 5.
- A rider who stops pedalling (cadence null or 0) during a ranged block: counted as out, not skipped. Test in Task 4.
- An older saved ride without `cadenceRange` on its samples: the summary renders without a cadence column and without errors. Test in Task 7.
- A plan step with a bad `rpm` (reversed, out of bounds, non-integer, wrong length): the ride still loads, without the range. Test in Task 2.
- A block shorter than the settle time with a range: judged on its last second like power, never NaN. Test in Task 4.

---

### Task 1: Workdesk sends the cadence range

**Files:**
- Modify: `/Users/bartbollen/Projects/workdesk-cadence/src/lib/training/types.ts:31-32`
- Modify: `/Users/bartbollen/Projects/workdesk-cadence/src/lib/training/ride.ts:5-18`
- Test: `/Users/bartbollen/Projects/workdesk-cadence/src/lib/training/ride.test.ts`
- Hand edit (untracked data, not committed): `/Users/bartbollen/Projects/workdesk/data/training/maastriathlon-2027-07-04.json`

**Interfaces:**
- Produces: `RideStep = { sec: number; w?: number; free?: true; note?: string; rpm?: [number, number] }`; `TrainerBlock` steady and free both gain `cadence?: { low: number; high: number }`. The JSON served at `/api/training/ride` carries `cadence` on blocks whose step had `rpm`.

- [ ] **Step 1: Create the worktree.** `cd ~/Projects/workdesk && git worktree add ../workdesk-cadence -b feature/cadence-targets main && ln -s ../workdesk/node_modules ../workdesk-cadence/node_modules`. Expected: the worktree exists and `ls ../workdesk-cadence/node_modules/.bin/vitest` succeeds.

- [ ] **Step 2: Write the failing test** in `ride.test.ts`, describe `toTrainerWorkout`:

```ts
it('passes a cadence range on as cadence low and high', () => {
  const plan = planWithRides();
  const ride = [{ sec: 60, w: 145, rpm: [105, 110] as [number, number] }, { sec: 60, free: true as const, rpm: [90, 100] as [number, number] }];
  const w = toTrainerWorkout({ ...findWorkout(plan, 'w1-thu-bike')!, ride }, 236);
  expect(w.blocks).toEqual([
    { kind: 'steady', durationSec: 60, power: 0.614, cadence: { low: 105, high: 110 } },
    { kind: 'free', durationSec: 60, cadence: { low: 90, high: 100 } },
  ]);
});
```

- [ ] **Step 3: Run it to see it fail.** `cd ~/Projects/workdesk-cadence && npx vitest run src/lib/training/ride.test.ts`. Expected: FAIL, blocks lack `cadence`.

- [ ] **Step 4: Implement.** Add `rpm?: [number, number]` to `RideStep` (doc comment: "`rpm` is the cadence range [low, high] the trainer app shows and scores"). Add `cadence?: { low: number; high: number }` to both `TrainerBlock` members, and spread `cadence` into `block()` next to `note` when `step.rpm` is set. The workdesk does no range validation; the app validates.

- [ ] **Step 5: Run the tests and lint.** `npx vitest run src/lib/training && npx eslint src/lib/training`. Expected: all pass, no lint errors.

- [ ] **Step 6: Commit** `types.ts`, `ride.ts`, `ride.test.ts` with the subject "Send the cadence range of trainer steps to the trainer app".

- [ ] **Step 7: Add the ranges to the Thursday session.** In the plan JSON, workout `w8-thu-bike`, `ride` array: add `"rpm": [105, 110]` to the four 60 s steps that carry `"note": "Cadence 105 to 110"`, and `"rpm": [90, 100]` to every other step (the 1200 s step, the three 60 s steps between the efforts and the 1080 s step). Change nothing else. Verify: `python3 -I -c "import json;w=[w for wk in json.load(open('data/training/maastriathlon-2027-07-04.json'))['weeks'] for d in wk['days'] for w in d['workouts'] if w['id']=='w8-thu-bike'][0];print([s.get('rpm') for s in w['ride']])"` from `~/Projects/workdesk`. Expected: `[[90, 100], [105, 110], [90, 100], [105, 110], [90, 100], [105, 110], [90, 100], [105, 110], [90, 100]]`.

### Task 2: Blocks carry a cadence range, read from the plan

**Files:**
- Modify: `src/workout/types.ts`
- Modify: `src/workout/plan.ts:7-17`
- Test: `src/workout/plan.test.ts`

**Interfaces:**
- Produces: `export type CadenceRange = { low: number; high: number }` in `src/workout/types.ts`; every `Block` member gains `cadence?: CadenceRange`. `export function validCadence(v: unknown): CadenceRange | null` in `src/workout/types.ts` (integers 30 to 150, low at most high; accepts `{low, high}` objects). Also fix the stale `note` comment in `types.ts`: notes are kept from the plan but not shown.

- [ ] **Step 1: Write the failing tests** in `plan.test.ts`:

```ts
it('keeps a valid cadence range on steady and free blocks', () => {
  const r = parsePlannedRide({ ride: { planId: 'p', date: '2026-12-03', workout: { name: 'Spin', blocks: [
    { kind: 'steady', durationSec: 60, power: 0.6, cadence: { low: 105, high: 110 } },
    { kind: 'free', durationSec: 60, cadence: { low: 90, high: 100 } },
  ] } } })!
  expect(r.workout.blocks.map((b) => b.cadence)).toEqual([{ low: 105, high: 110 }, { low: 90, high: 100 }])
})

it.each([
  [{ low: 110, high: 105 }], [{ low: 20, high: 100 }], [{ low: 90, high: 160 }], [{ low: 90.5, high: 100 }],
  [{ low: 90 }], [[90, 100]], ['90-100'], [null],
])('drops an invalid cadence range %j and keeps the block', (cadence) => {
  const r = parsePlannedRide({ ride: { planId: 'p', date: '2026-12-03', workout: { name: 'Spin', blocks: [
    { kind: 'steady', durationSec: 60, power: 0.6, cadence },
  ] } } })!
  expect(r.workout.blocks).toEqual([{ kind: 'steady', durationSec: 60, power: 0.6 }])
})
```

- [ ] **Step 2: Run them to see them fail.** `npx vitest run src/workout/plan.test.ts`. Expected: the first test FAILs (cadence undefined); the `it.each` cases pass already, which is fine.

- [ ] **Step 3: Implement** `CadenceRange`, `validCadence` and the `cadence?` field in `types.ts`; in `plan.ts` spread `cadence` into both block kinds next to `note` when `validCadence(b.cadence)` is not null.

- [ ] **Step 4: Run the tests and typecheck.** `npx vitest run src/workout && npx tsc -b`. Expected: all pass, no type errors.

- [ ] **Step 5: Commit** with the subject "Read the cadence range of plan blocks".

### Task 3: ZWO import reads cadence attributes

**Files:**
- Modify: `src/workout/zwo.ts:17-52`
- Modify: `examples/easy-spin-45.zwo`
- Test: `src/workout/zwo.test.ts`

**Interfaces:**
- Consumes: `CadenceRange`, `validCadence` from Task 2.

- [ ] **Step 1: Write the failing tests** in `zwo.test.ts` (use the file's existing helper for wrapping elements in a workout, or inline XML like the neighbouring tests):

```ts
it('reads CadenceLow and CadenceHigh on any block', () => {
  // <SteadyState Duration="60" Power="0.6" CadenceLow="105" CadenceHigh="110"/>
  // <Ramp Duration="60" PowerLow="0.5" PowerHigh="0.6" CadenceLow="90" CadenceHigh="100"/>
  // <FreeRide Duration="60" CadenceLow="85" CadenceHigh="95"/>
  expect(w.blocks.map((b) => b.cadence)).toEqual([{ low: 105, high: 110 }, { low: 90, high: 100 }, { low: 85, high: 95 }])
})

it('turns a single Cadence into plus and minus 5 rpm', () => {
  // <SteadyState Duration="60" Power="0.6" Cadence="95"/>
  expect(w.blocks[0].cadence).toEqual({ low: 90, high: 100 })
})

it('gives IntervalsT Cadence to the on blocks and CadenceResting to the off blocks', () => {
  // <IntervalsT Repeat="2" OnDuration="60" OffDuration="60" OnPower="0.6" OffPower="0.6" Cadence="108" CadenceResting="95"/>
  expect(w.blocks.map((b) => b.cadence)).toEqual([
    { low: 103, high: 113 }, { low: 90, high: 100 }, { low: 103, high: 113 }, { low: 90, high: 100 },
  ])
})

it('leaves out an invalid cadence range', () => {
  // <SteadyState Duration="60" Power="0.6" CadenceLow="110" CadenceHigh="100"/>
  expect(w.blocks[0]).not.toHaveProperty('cadence')
})

it('reads the cadence ranges of the easy spin example', () => {
  const w = parseZwo(readFileSync('examples/easy-spin-45.zwo', 'utf8'), 'x')
  expect(w.totalSec).toBe(2700)
  expect(w.blocks.map((b) => b.cadence?.low)).toEqual([90, 105, 90, 105, 90, 105, 90, 105, 90, 90])
})
```

- [ ] **Step 2: Run them to see them fail.** `npx vitest run src/workout/zwo.test.ts`. Expected: FAIL on missing `cadence`.

- [ ] **Step 3: Implement** a helper `cadenceOf(el: Element, single = 'Cadence'): CadenceRange | null` in `zwo.ts`: `CadenceLow`/`CadenceHigh` when both are present, otherwise the `single` attribute plus and minus 5, passed through `validCadence`. Every case spreads it into its blocks; `IntervalsT` uses `cadenceOf(el)` for on blocks and `cadenceOf(el, 'CadenceResting')` for off blocks.

- [ ] **Step 4: Update the example.** In `examples/easy-spin-45.zwo` add `CadenceLow="90" CadenceHigh="100"` to the two long `SteadyState` elements, and replace the `IntervalsT` with eight `SteadyState` elements of 60 s at `Power="0.62"`, alternating `CadenceLow="105" CadenceHigh="110"` (with the existing "Cadence 105 to 110, easy power" text event) and `CadenceLow="90" CadenceHigh="100"`. Explicit blocks keep the exact 105 to 110 range, which `Cadence` plus or minus 5 cannot express.

- [ ] **Step 5: Run the tests.** `npx vitest run src/workout`. Expected: all pass.

- [ ] **Step 6: Commit** with the subject "Import cadence targets from .zwo files".

### Task 4: Judge cadence against the range

**Files:**
- Modify: `src/metrics/margin.ts`
- Modify: `src/storage/rides.ts:7`
- Modify: `src/metrics/blockScore.ts`
- Test: `src/metrics/metrics.test.ts` (or wherever `marginState` is tested; check with `grep -rn marginState src/**/*.test.ts`), `src/metrics/blockScore.test.ts`

**Interfaces:**
- Produces: `export const CADENCE_NEAR_RPM = 5`; `export function cadenceState(rpm: number | null, low: number, high: number): MarginState` in `margin.ts`. `RideSample.cadenceRange?: [number, number] | null`. `BlockScore.cadenceRange: [number, number] | null` (the range of the block's first sample that has one) and `BlockScore.cadenceInRangePct: number | null`.

- [ ] **Step 1: Write the failing tests.**

```ts
describe('cadenceState', () => {
  it('is in range from low to high, near within 5 rpm outside, out beyond', () => {
    expect([105, 110, 107].map((r) => cadenceState(r, 105, 110))).toEqual(['in-range', 'in-range', 'in-range'])
    expect([100, 115].map((r) => cadenceState(r, 105, 110))).toEqual(['near', 'near'])
    expect([99, 116].map((r) => cadenceState(r, 105, 110))).toEqual(['out', 'out'])
  })
  it('counts no cadence as out', () => {
    expect(cadenceState(null, 90, 100)).toBe('out')
    expect(cadenceState(0, 90, 100)).toBe('out')
  })
})
```

In `blockScore.test.ts`:

```ts
it('scores the share of judged seconds in the cadence range', () => {
  // 5 settle seconds not judged; of the 10 judged, 6 in 105 to 110, 2 near (not in range), 2 without cadence.
  const samples = run(15, 1, (i) => ({ cadenceRange: [105, 110], cadence: i < 5 ? 90 : i < 11 ? 108 : i < 13 ? 102 : null }))
  const score = blockScore(samples, 5)!
  expect(score.cadenceRange).toEqual([105, 110])
  expect(score.cadenceInRangePct).toBe(60)
})

it('has no cadence score without a range, also for older samples', () => {
  expect(blockScore(run(30, 0, () => ({})), 5)!.cadenceInRangePct).toBeNull()
  expect(blockScore(run(30, 0, () => ({ cadenceRange: null })), 5)!.cadenceRange).toBeNull()
})

it('scores cadence with ERG off, where the block has no power target', () => {
  const score = blockScore(run(15, 0, () => ({ targetW: null, cadenceRange: [90, 100], cadence: 95 })), 5)!
  expect(score.onTargetPct).toBeNull()
  expect(score.cadenceInRangePct).toBe(100)
})

it('judges a block shorter than the settle time on its last second, like power', () => {
  const score = blockScore(run(3, 0, () => ({ cadenceRange: [90, 100], cadence: 95 })), 5)!
  expect(score.cadenceInRangePct).toBe(100)
})
```

- [ ] **Step 2: Run them to see them fail.** `npx vitest run src/metrics`. Expected: FAIL, `cadenceState` not exported and score fields missing.

- [ ] **Step 3: Implement.** `cadenceState` in `margin.ts`. `cadenceRange?` on `RideSample` with the comment "The cadence range of the block this second was ridden in; absent on older rides". In `blockScore`, judge the samples that have a `cadenceRange` with the same settle slice as power (`slice(Math.min(SETTLE_SEC, Math.max(0, n - 1)))`, so a short block still judges its last second) and count `cadenceState(...) === 'in-range'`.

- [ ] **Step 4: Run the tests and typecheck.** `npx vitest run src/metrics && npx tsc -b`. Expected: all pass. Fix any other test fixture that builds a full `BlockScore` literal by adding the two fields as null.

- [ ] **Step 5: Commit** with the subject "Score the time in the cadence range per block".

### Task 5: Controller records and reports the range

**Files:**
- Modify: `src/ride/controller.ts` (snapshot type at 17-41, `recordUpTo` 493-534, `computeSnapshot` 676+)
- Test: `src/ride/controller.test.ts`

**Interfaces:**
- Consumes: `cadenceState` and `RideSample.cadenceRange` from Task 4, `Block.cadence` from Task 2.
- Produces: `RideSnapshot.cadenceRange: [number, number] | null` (the current block's range while a workout runs, in any mode) and `RideSnapshot.cadenceState: MarginState | null` (null when not riding or without a range; riding with no cadence reading is `'out'`).

- [ ] **Step 1: Write the failing tests.** Build a workout in the test with a first steady block of 60 s carrying `cadence: { low: 90, high: 100 }` and a second block without, using the file's `make` helper with a `workout` override and the fake trainer's `emit(watts, cadence)`:

```ts
it('records the block cadence range with every second and judges the cadence', async () => {
  const f = fakeTrainer()
  const c = make({ trainer: f.trainer, workout: cadenceWorkout })
  await c.start()
  f.emit(150, 95)
  await rideSeconds(c, 0, 3)
  expect(c.getSnapshot().cadenceRange).toEqual([90, 100])
  expect(c.getSnapshot().cadenceState).toBe('in-range')
  await c.togglePause()
  expect((await getSamples(c.rideId)).map((s) => s.cadenceRange)).toEqual([[90, 100], [90, 100], [90, 100]])
})

it('keeps the cadence range with ERG off', async () => {
  const f = fakeTrainer()
  const c = make({ trainer: f.trainer, workout: cadenceWorkout })
  await c.start()
  c.toggleErg()
  f.emit(150, 104)
  await rideSeconds(c, 0, 2)
  expect(c.getSnapshot().targetW).toBeNull()
  expect(c.getSnapshot().cadenceRange).toEqual([90, 100])
  expect(c.getSnapshot().cadenceState).toBe('near')
})

it('has no cadence range in a block without one', async () => {
  const f = fakeTrainer()
  const c = make({ trainer: f.trainer, workout: cadenceWorkout })
  await c.start()
  f.emit(150, 95)
  await rideSeconds(c, 0, 63)
  expect(c.getSnapshot().cadenceRange).toBeNull()
  expect(c.getSnapshot().cadenceState).toBeNull()
  await c.togglePause()
  expect((await getSamples(c.rideId)).at(-1)?.cadenceRange).toBeNull()
})
```

Check the name of the ERG toggle method in `controller.ts` (the existing test "toggleErg switches to gears and back" uses it) and the paused-state behaviour before asserting `cadenceState`.

- [ ] **Step 2: Run them to see them fail.** `npx vitest run src/ride/controller.test.ts`. Expected: FAIL on missing snapshot fields.

- [ ] **Step 3: Implement** `private cadenceRangeAt(now: number): [number, number] | null` that reads `engine.view(this.session, now).block.cadence` without any mode check. In `recordUpTo` set `cadenceRange` on each sample from the same moment `targetW` uses (`now - (upTo - s - 0.5) * 1000`). In `computeSnapshot` set `cadenceRange` from `view.block.cadence`, and `cadenceState` the way `margin` is gated: only while `this.isRiding()` and with a range.

- [ ] **Step 4: Run the tests and typecheck.** `npx vitest run src/ride && npx tsc -b`. Expected: all pass. Add `cadenceRange: null, cadenceState: null` to snapshot fixtures elsewhere (for example `components.test.tsx`) that the typecheck flags.

- [ ] **Step 5: Commit** with the subject "Record the cadence range of each ride second".

### Task 6: Ride screen shows the range

**Files:**
- Create: `src/ui/components/CadenceCard.tsx`
- Modify: `src/ui/screens/RideScreen.tsx:46-53, 236`
- Modify: `src/ui/components/PowerPanel.tsx:105-111`
- Test: `src/ui/components/components.test.tsx`, `src/ui/screens/RideScreen.test.tsx`

**Interfaces:**
- Consumes: `RideSnapshot.cadenceRange`, `RideSnapshot.cadenceState` (Task 5); `BlockScore.cadenceInRangePct` (Task 4).
- Produces: `export function CadenceCard({ cadence, range, state }: { cadence: number | null; range: [number, number] | null; state: MarginState | null })`.

A separate `CadenceCard` keeps `StatCard` unchanged, because `main` has uncommitted edits to `StatCard.tsx`. It uses the same outer classes as `StatCard` (`theme-card ... bg-panel px-6 py-5`, `data-part="label"`, `data-readout="stat"`) so the themes style it the same way. The value gets the `VALUE_COLOUR` classes from `PowerPanel.tsx` (move that map to `zoneClasses.ts` and import it in both places). The range sits under the value as `data-part="cadence-range"` in `text-muted`.

- [ ] **Step 1: Write the failing tests.**

```ts
describe('CadenceCard', () => {
  it('shows the range and colours the value by its state', () => {
    render(<CadenceCard cadence={102} range={[105, 110]} state="near" />)
    expect(screen.getByText('105 to 110 rpm')).toBeInTheDocument()
    expect(screen.getByText('102')).toHaveClass('text-near')
  })
  it('looks like a plain stat card without a range', () => {
    render(<CadenceCard cadence={90} range={null} state={null} />)
    expect(screen.queryByText(/rpm/)).toBeNull()
    expect(screen.getByText('90').className).not.toMatch(/text-(in-range|near|out)/)
  })
})
```

In the PowerPanel tests, extend "shows the last interval score" with a score that has `cadenceInRangePct: 85` and expect the text to contain `85% in cadence range`. In `RideScreen.test.tsx`, with a workout whose current block has `cadence: { low: 105, high: 110 }` at 145 W, expect the block line `Block 1 of N at 145 W, cadence 105 to 110`.

- [ ] **Step 2: Run them to see them fail.** `npx vitest run src/ui`. Expected: FAIL on the new expectations.

- [ ] **Step 3: Implement** `CadenceCard`, replace `<StatCard label="Cadence" .../>` in `RideScreen.tsx` with it, append `, cadence ${low} to ${high}` in `blockLine` for every block kind when `b.cadence` is set, and push `${s.cadenceInRangePct}% in cadence range` in `scoreParts` after the power part.

- [ ] **Step 4: Run the full suite and the build.** `npx vitest run && npm run build && npm run lint`. Expected: all pass. If the theme snapshot changes only because of the new card, review the diff and update with `npx vitest run -u src/ui/themeClasses.test.tsx`.

- [ ] **Step 5: Commit** with the subject "Show the cadence range on the ride screen".

### Task 7: Summary table gets a cadence column

**Files:**
- Modify: `src/ui/screens/SummaryScreen.tsx:44-80`
- Test: `src/ui/screens/SummaryScreen.test.tsx`

**Interfaces:**
- Consumes: `BlockScore.cadenceRange`, `BlockScore.cadenceInRangePct` (Task 4).

- [ ] **Step 1: Write the failing tests.**

```ts
it('adds a cadence column with the range and the time in range', async () => {
  // samples: one block of 120 s with cadenceRange [105, 110] and cadence 108, one block of 120 s without a range
  expect(await screen.findByRole('columnheader', { name: 'Cadence' })).toBeInTheDocument()
  expect(screen.getByText('105 to 110, 100%')).toBeInTheDocument()
  expect(screen.getAllByText('--').length).toBeGreaterThan(0)
})

it('has no cadence column when no block had a range, as on older rides', async () => {
  // samples without cadenceRange
  await screen.findByRole('columnheader', { name: 'On target' })
  expect(screen.queryByRole('columnheader', { name: 'Cadence' })).toBeNull()
})
```

- [ ] **Step 2: Run them to see them fail.** `npx vitest run src/ui/screens/SummaryScreen.test.tsx`. Expected: FAIL on the missing column.

- [ ] **Step 3: Implement.** In `Intervals`, show a "Cadence" header after "On target" only when `blocks.some((b) => b.cadenceRange !== null)`; each row shows `${low} to ${high}, ${pct}%`, or `--` without a range or without a score.

- [ ] **Step 4: Run the full suite, the build and lint.** `npx vitest run && npm run build && npm run lint`. Expected: all pass.

- [ ] **Step 5: Commit** with the subject "Add the cadence score to the ride summary".
