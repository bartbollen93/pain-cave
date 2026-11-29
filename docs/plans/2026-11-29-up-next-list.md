# Up Next List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The interval card (and the gear card in a workout) lists the next blocks with duration, target watts and zone colour.

**Architecture:** The session engine adds an `upcoming` list to `SessionView`, with targets computed by the same `targetFor` that drives ERG. A pure label module and an `UpNextList` component turn that list into rows. `RideScreen` puts the list in the interval card (4 rows) and `GearCard` puts it under the block progress (2 rows).

**Tech Stack:** React 19, TypeScript, Tailwind, Vitest with Testing Library.

**Spec:** `docs/specs/2026-11-29-up-next-list-design.md`

## Global Constraints

- Work on a new branch `feature/up-next-list` from `main`.
- Row copy, exactly: steady `1 min @ 265 W`, ramp `5 min 150 to 250 W`, free `2 min free`, FTP test block `20 min FTP test`. Durations use the existing `duration()` format (`1 min`, `30 s`, `1:30 min`).
- List heading `Up next`; overflow row `+N more`; on the last block the list reads `Last block`.
- Interval card shows at most 4 rows; gear card at most 2 rows.
- Zone strip colour from `ZONE_BG[powerZone(fraction)]`; a ramp uses the higher of `powerLow` and `powerHigh`; a free block has no strip.
- The card keeps its current height on a 1440 x 900 screen and the countdown stays the largest number in the card.
- Theme tokens only for colours; no new colour values.

## Review Focus

- Last block: the list shows `Last block`, no rows and no `+N more` (Task 2 and Task 3 tests).
- Exactly as many blocks left as rows: no `+0 more` row (Task 2 test).
- Targets after a session step or a block change: the rows show the adjusted watts, the same as ERG will ask (Task 1 test).
- A descending ramp (cooldown 0.6 to 0.45): the strip takes the zone of the higher end, zone 2 (Task 2 test).
- A finished workout: `upcoming` is empty, so nothing stale is listed on the summary hand-over (Task 1 test).

---

### Task 1: Upcoming blocks in the session view

**Files:**
- Modify: `src/engine/session.ts` (`SessionView` type at line 12, `view()` at line 75)
- Modify: SessionView literals in `src/ui/themeClasses.test.tsx:35`, `src/ui/themeHooks.test.tsx:34`, `src/ui/components/intensity.test.tsx:13`, `src/ui/components/components.test.tsx:43,62,76,239` (add the new field so they typecheck)
- Test: `src/engine/session.test.ts`
- Add: `docs/specs/2026-11-29-up-next-list-design.md`, this plan

**Interfaces:**
- Produces: `export type UpcomingBlock = { block: Block; targetW: number | null; endW: number | null }` in `src/engine/session.ts`. `targetW` is the target at the start of the block (null for free), `endW` the target at its end for a ramp and null otherwise. `SessionView.upcoming: UpcomingBlock[]`, every block after the current one, empty when finished. `SessionView.next` stays unchanged.

- [ ] **Step 1: Create the branch**

Run: `git checkout -b feature/up-next-list main`

- [ ] **Step 2: Write the failing tests** in `src/engine/session.test.ts` (fixture `tempo-3x8.zwo`, FTP 236: warmup ramp 900 s, then 480 s at 0.81 and 240 s at 0.59 three times, then cooldown ramp 600 s from 0.6 to 0.45)

```ts
it('lists every block after the current one with its target', () => {
  const v = view(fresh(), 900 * S)
  expect(v.upcoming).toHaveLength(6)
  expect(v.upcoming[0]).toEqual({ block: workout.blocks[2], targetW: 139, endW: null })
  expect(v.upcoming[1].targetW).toBe(191)
  expect(v.upcoming[5]).toMatchObject({ targetW: 142, endW: 106 })
})

it('applies the session step to the upcoming targets', () => {
  const v = view(adjustSession(fresh(), 10), 900 * S)
  expect(v.upcoming[0].targetW).toBe(153)
})

it('has no upcoming blocks in the last block or when finished', () => {
  expect(view(fresh(), (3660 - 2) * S).upcoming).toEqual([])
  expect(view(fresh(), 3660 * S).upcoming).toEqual([])
})
```

- [ ] **Step 3: Run to verify they fail**

Run: `npx vitest run src/engine/session.test.ts`
Expected: FAIL, `upcoming` is undefined.

- [ ] **Step 4: Implement** `UpcomingBlock` and `upcoming` in `view()`: for each index after `blockIndex` (none when `finished`), `targetW = targetFor(s, i, 0)` and `endW = block.kind === 'ramp' ? targetFor(s, i, 1) : null`. Add `upcoming: []` (or a matching list) to the test literals listed above.

- [ ] **Step 5: Verify**

Run: `npx vitest run src/engine/session.test.ts && npx tsc -b`
Expected: PASS, no type errors.

- [ ] **Step 6: Commit** the engine, the test literals, the spec and this plan.

---

### Task 2: Row labels and the UpNextList component

**Files:**
- Create: `src/ui/components/upNext.ts` (pure helpers)
- Create: `src/ui/components/UpNextList.tsx`
- Modify: `src/ui/screens/RideScreen.tsx:46-50` (move `duration()` out to `upNext.ts`, import it back)
- Test: `src/ui/components/upNext.test.tsx`

**Interfaces:**
- Consumes: `UpcomingBlock` from Task 1.
- Produces:
  - `export function duration(sec: number): string` (moved unchanged from RideScreen)
  - `export function upNextLabel(item: UpcomingBlock): string`
  - `export function upNextZone(block: Block): ZoneNumber | null`
  - `export function UpNextList({ upcoming, max }: { upcoming: UpcomingBlock[]; max: number }): JSX.Element` renders a `LABEL` heading `Up next`, a `<ul aria-label="Up next">` with the first `max` rows (each row: a `span` with `data-part="zone-strip"` and the `ZONE_BG` class when the zone is not null, then the label), a final `<li>` `+N more` when `upcoming.length > max`, and instead of the list the text `Last block` when `upcoming` is empty.

- [ ] **Step 1: Write the failing tests** in `src/ui/components/upNext.test.tsx`

```ts
const steady = (sec: number, power: number, w: number): UpcomingBlock => ({ block: { kind: 'steady', durationSec: sec, power }, targetW: w, endW: null })

it('labels each kind of block', () => {
  expect(upNextLabel(steady(60, 1.12, 265))).toBe('1 min @ 265 W')
  expect(upNextLabel(steady(90, 0.66, 155))).toBe('1:30 min @ 155 W')
  expect(upNextLabel({ block: { kind: 'ramp', durationSec: 300, powerLow: 0.6, powerHigh: 1 }, targetW: 150, endW: 250 })).toBe('5 min 150 to 250 W')
  expect(upNextLabel({ block: { kind: 'free', durationSec: 120 }, targetW: null, endW: null })).toBe('2 min free')
  expect(upNextLabel({ block: { kind: 'free', durationSec: 1200, ftpTest: true }, targetW: null, endW: null })).toBe('20 min FTP test')
})

it('colours a ramp by its higher end and leaves free blocks plain', () => {
  expect(upNextZone({ kind: 'ramp', durationSec: 600, powerLow: 0.6, powerHigh: 0.45 })).toBe(2)
  expect(upNextZone({ kind: 'steady', durationSec: 60, power: 1.12 })).toBe(5)
  expect(upNextZone({ kind: 'free', durationSec: 60 })).toBeNull()
})

it('shows at most max rows and how many more follow', () => {
  render(<UpNextList upcoming={[1, 2, 3, 4, 5, 6].map(() => steady(60, 1.12, 265))} max={4} />)
  expect(within(screen.getByRole('list', { name: 'Up next' })).getAllByText('1 min @ 265 W')).toHaveLength(4)
  expect(screen.getByText('+2 more')).toBeInTheDocument()
})

it('shows no overflow row when the rows fit exactly', () => {
  render(<UpNextList upcoming={[1, 2].map(() => steady(60, 1.12, 265))} max={2} />)
  expect(screen.queryByText(/more$/)).not.toBeInTheDocument()
})

it('says Last block when nothing follows', () => {
  render(<UpNextList upcoming={[]} max={4} />)
  expect(screen.getByText('Last block')).toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Up next' })).not.toBeInTheDocument()
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/ui/components/upNext.test.tsx`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement** `upNext.ts` and `UpNextList.tsx` as in Interfaces; move `duration()` and import it in `RideScreen.tsx`.

- [ ] **Step 4: Verify**

Run: `npx vitest run src/ui/components/upNext.test.tsx && npx tsc -b`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit.**

---

### Task 3: The list on the interval card and the gear card

**Files:**
- Modify: `src/ui/screens/RideScreen.tsx` (interval card around line 243, remove `nextLine()` at line 61)
- Modify: `src/ui/components/GearCard.tsx` (under the block progress)
- Test: `src/ui/screens/RideScreen.test.tsx:63`, `src/ui/components/components.test.tsx` (GearCard block, line 257), snapshot `src/ui/__snapshots__/themeClasses.test.tsx.snap` if it covers the card

**Interfaces:**
- Consumes: `UpNextList` from Task 2, `SessionView.upcoming` from Task 1.

- [ ] **Step 1: Write the failing tests**

In `RideScreen.test.tsx`, test "shows the workout, the block line and the next block" (workout "Tempo test": 1 min at 100 W, then 1 min at 160 W): replace the `Next:` assertion with

```ts
expect(within(screen.getByRole('list', { name: 'Up next' })).getByText('1 min @ 160 W')).toBeInTheDocument()
expect(screen.queryByText(/^Next:/)).not.toBeInTheDocument()
```

and add a test that after skipping to the second block (`nextBlock` shortcut) the card shows `Last block`.

In `components.test.tsx`, add a GearCard test with `session={{ ...sv({ kind: 'free', durationSec: 300 }, 125_000), upcoming: three steady blocks }}` that expects 2 rows in the `Up next` list and `+1 more`, and keeps `Block left 2:05`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/ui/screens/RideScreen.test.tsx src/ui/components/components.test.tsx`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement.** Interval card: label, countdown at a smaller size than 88px (start at 64px), `BlockProgress`, then `<UpNextList upcoming={view.upcoming} max={4} />` in place of the `nextLine` span; delete `nextLine()`. GearCard: `<UpNextList upcoming={session.upcoming} max={2} />` under the block time left.

- [ ] **Step 4: Verify the whole suite**

Run: `npx vitest run && npx tsc -b && npx oxlint`
Expected: all pass. If the themeClasses snapshot changed, read the diff, confirm it is only the card markup, then run `npx vitest run -u src/ui/themeClasses.test.tsx`.

- [ ] **Step 5: Look at it.** With `npm run dev` on port 5180, start the Tempo 3 x 8 workout on the simulated trainer at 1440 x 900 and check that the interval card did not grow, the countdown is still the largest number, and the strips show in Dark and one other theme.

- [ ] **Step 6: Commit.**
