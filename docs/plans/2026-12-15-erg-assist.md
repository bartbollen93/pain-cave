# ERG Assist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ERG eases back in after a pause, eases off when the cadence collapses, and a workout pauses and resumes itself when the rider stops and starts pedalling.

**Architecture:** Two small pure modules hold the rules: `ergAssist.ts` (soft start and the low-cadence fallback) and `autoPause.ts` (stop and start detection). The ride controller steps them on every tick and multiplies the power it sends to the trainer by the assist factor. The workout target itself never changes: the block target, the recorded samples and the block scores stay as they are. The ride screen shows the assist state in the ERG pill, a banner during the fallback, and a hint in the pause popup after an auto-pause.

**Tech Stack:** TypeScript, React, Vitest, Testing Library, Tailwind 4, Web Bluetooth FTMS.

**Spec:** No separate spec. The rider's answers of 15 December 2026 and the Decisions section below are the spec.

## Decisions

- Everything here applies only while the trainer holds an ERG target: a workout block with a target and ERG on. Free rides, free blocks, the FTP test block and ERG off are untouched.
- Soft start: after every resume (the first Start, Resume, an auto-resume) the power sent to the trainer starts at 50% of the target and rises in 10 equal steps, one per second, to 100% after 10 seconds. It follows the current target, so a block change or a target adjustment during the ramp is ramped too.
- ERG fallback: cadence under 50 rpm (a missing cadence counts as 0) for 3 seconds in a row eases the power sent to 50% of the target and shows "Cadence low, ERG eased off. Spin up to resume." Cadence at 70 rpm or more for 2 seconds in a row ends it with a soft start from 50%.
- Auto-pause: cadence 0 or missing for 5 seconds in a row pauses the ride the same way Space does (the load is dropped first). Pedalling at 40 rpm or more for 2 seconds in a row resumes a ride that paused itself, with a soft start. A ride paused by the rider (Space, a tap, the popup) never resumes itself. Auto-pause only works once the ride has begun: it never presses the first Start.
- The pause popup after an auto-pause says "Paused, start pedalling to resume" as its hint.
- The ERG pill reads "ERG 250 W" as now, "ERG easing in to 250 W" during a soft start and "ERG eased off" during the fallback.
- The margin bar does not judge the power during a soft start or the fallback (null, like while paused). Block scores and recorded samples keep the block target.
- Three settings in "During a ride", all on by default: "Soft start" (hint "Eases the trainer back to the target over 10 seconds after a pause"), "Ease off at low cadence" (hint "Eases the trainer off when your cadence drops under 50 rpm") and "Auto-pause" (hint "Pauses when you stop pedalling in a workout and resumes when you start again"). With "Soft start" off, a resume and the end of the fallback go straight to the full target.

## Global Constraints

- Work on a new branch `feature/erg-assist` from `main`.
- Thresholds live as named constants in their module, with the values above: `SOFT_START_FROM = 0.5`, `SOFT_START_SEC = 10`, `BAILOUT_BELOW_RPM = 50`, `BAILOUT_AFTER_MS = 3000`, `RECOVER_FROM_RPM = 70`, `RECOVER_AFTER_MS = 2000`, `AUTO_PAUSE_AFTER_MS = 5000`, `AUTO_RESUME_FROM_RPM = 40`, `AUTO_RESUME_AFTER_MS = 2000`.
- The power sent is `Math.round(target * factor)`. During a soft start the factor changes only on whole seconds, so the trainer gets at most one new target per second.
- Pausing always drops the load first: an auto-pause goes through the same path as `togglePause`.
- Colours come from theme tokens. `src/ui/themeClasses.test.tsx` and its snapshot stay green; update the snapshot only for intended class changes.
- Copy uses plain ASCII punctuation, no dashes as separators.
- Each task adds its line to the Unreleased section of `CHANGELOG.md`, in the style of the 1.6.0 section.
- Commit messages: imperative, plain sentence subject like the existing history, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Full suite before each commit: `npx vitest run` passes. The StartScreen "simulated devices" tests are known to fail now and then under load, also on `main`; rerun before treating that as a failure.

## Review Focus

- The rider presses Space, gets off the bike, comes back and pedals: the ride stays paused until Resume. Test in Task 3.
- The trainer disconnects while the ride is auto-paused, and the rider pedals on a reconnected trainer: no resume without the trainer, and a reconnect still lands in the popup. Test in Task 3.
- A block change during a soft start, from 150 W to 300 W: the power sent keeps rising by the factor, with no jump to the full 300 W. Test in Task 1.
- A stale cadence (no trainer data for over 3 seconds) in an ERG block: counts as 0, so the fallback and the auto-pause still trigger. Test in Task 2.
- The rider stops pedalling completely in an ERG block: the fallback starts at 3 seconds and the auto-pause at 5 seconds; after the auto-resume the soft start runs from 50%, not the fallback. Test in Task 3.

---

### Task 1: Soft start after a resume

**Files:**
- Create: `src/ride/ergAssist.ts`, test `src/ride/ergAssist.test.ts`
- Modify: `src/ride/controller.ts` (`resume()` at 431, `sendCommand()` at 585, `RideSnapshot`, `computeSnapshot()`)
- Modify: `src/storage/settings.ts`, `src/ui/components/SettingsDialog.tsx` (after "Hide after"), `src/ui/screens/RideScreen.tsx` (ERG pill)
- Test: `src/ride/controller.test.ts`, `src/ui/screens/RideScreen.test.tsx`, `src/ui/components/SettingsDialog.test.tsx`, `src/storage/storage.test.ts`

**Interfaces:**
- Produces: `type ErgAssist = { phase: 'normal' | 'soft-start' | 'bailout'; since: number; lowSince: number | null; highSince: number | null }`.
- Produces: `normalAssist(): ErgAssist`, `softStart(now: number, enabled: boolean): ErgAssist` (enabled false gives `normalAssist()`), `assistFactor(a: ErgAssist, now: number): number`, and a soft start that has run `SOFT_START_SEC` becomes normal in `stepAssist` (Task 2 extends it).
- Produces: `stepAssist(a: ErgAssist, now: number, cadence: number | null, opts: { bailout: boolean; softStart: boolean }): ErgAssist`. In this task it only ends a finished soft start.
- Produces: `Settings.softStart: boolean` (default true), `RideSnapshot.ergAssist: 'soft-start' | 'bailout' | null` (null when normal or when no ERG target is held).

- [ ] **Step 1: Write the failing tests**

`ergAssist.test.ts`: `assistFactor(softStart(0, true), t)` is 0.5 at 0 and 999 ms, 0.55 at 1000 ms, 0.95 at 9000 ms, 1 at 10000 ms; `softStart(0, false)` gives factor 1; `stepAssist` turns a soft start into normal at 10000 ms and leaves it at 9999 ms.

Controller, with `fakeTrainer` and the existing 100 W then 160 W workout: after `start()` the first `power` call is `power 50`, at 1 s `power 55`, at 10 s `power 100`, and no call repeats a value; `pause` then `resume` at 30 s starts again from `power 50`; a block change from 100 W to 160 W at 5 s of a soft start sends `Math.round(160 * 0.75)` = 120 on the next tick, not 160; `+5 W` during the ramp ramps the new target; with `softStart: false` the first call is `power 100`; `ergAssist` is `'soft-start'` during the ramp and null after it; the margin is null during the ramp; ERG off or a free block sends gear commands as today with `ergAssist` null; recorded samples keep `targetW` 100.

RideScreen: during the ramp the pill reads "ERG easing in to 100 W", after it "ERG 100 W". Settings: "Soft start" toggle saves `softStart`; `mergeSettings(undefined).softStart` is true.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/ride src/storage src/ui/screens/RideScreen.test.tsx src/ui/components/SettingsDialog.test.tsx`
Expected: FAIL on the new tests, `ergAssist` module not found.

- [ ] **Step 3: Implement**

The controller keeps `private assist: ErgAssist`. `resume()` sets `softStart(now, settings.softStart)`. `tick()` steps it before `sendCommand`. `sendCommand` sends `Math.round(target * assistFactor(...))` in place of the target. The factor is `SOFT_START_FROM + (1 - SOFT_START_FROM) * Math.min(1, Math.floor(elapsedSec) / SOFT_START_SEC)`. The pill copy is in Decisions.

- [ ] **Step 4: Run the suite and check it passes**

Run: `npx vitest run`
Expected: PASS. Existing controller tests that expect the full target right after `start()` are updated to the ramp, or set `softStart: false` when the ramp is not what they test; record which in the ledger.

- [ ] **Step 5: Commit** "Ease the trainer back to the target after a pause"

### Task 2: Ease ERG off at low cadence

**Files:**
- Modify: `src/ride/ergAssist.ts`, `src/ride/controller.ts`, `src/storage/settings.ts`, `src/ui/components/SettingsDialog.tsx`, `src/ui/screens/RideScreen.tsx` (pill and a `Banner`)
- Test: `src/ride/ergAssist.test.ts`, `src/ride/controller.test.ts`, `src/ui/screens/RideScreen.test.tsx`, `src/ui/components/SettingsDialog.test.tsx`, `src/storage/storage.test.ts`

**Interfaces:**
- Consumes: Task 1 `ErgAssist`, `stepAssist`, `assistFactor`, `softStart`.
- Produces: `stepAssist` handles `'bailout'`: enter after `BAILOUT_AFTER_MS` under `BAILOUT_BELOW_RPM` (null counts as 0, also during a soft start), factor `SOFT_START_FROM` while in it, leave after `RECOVER_AFTER_MS` at or above `RECOVER_FROM_RPM` into `softStart(now, opts.softStart)`. `lowSince` and `highSince` reset when the cadence crosses back.
- Produces: `Settings.ergBailout: boolean` (default true).

- [ ] **Step 1: Write the failing tests**

`ergAssist.test.ts`: cadence 45 from 0 ms enters bailout at 3000 ms, not at 2999 ms; 45 for 2 s, then 60 for 1 s, then 45 again needs 3 more seconds; null counts as low; in bailout the factor is 0.5; cadence 75 for 2 s leaves into a soft start starting at that moment; 75 for 1.9 s then 65 stays in bailout; `bailout: false` never enters.

Controller: in an ERG block at 200 W, cadence 40 from 10 s sends `power 100` from 13 s and `ergAssist` is `'bailout'`; cadence 90 from 20 s ramps from `power 100` at 22 s upward; trainer data that stops arriving counts as cadence 0 (the existing `TRAINER_STALE_MS`) and triggers the fallback; a free block and ERG off never enter it; with `ergBailout: false` the power stays 200.

RideScreen: during the fallback the pill reads "ERG eased off" and a banner with role `status` reads "Cadence low, ERG eased off. Spin up to resume."; the banner is gone after recovery. Settings: "Ease off at low cadence" toggle saves `ergBailout`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/ride src/storage src/ui/screens/RideScreen.test.tsx src/ui/components/SettingsDialog.test.tsx`
Expected: FAIL on the new tests.

- [ ] **Step 3: Implement**

`tick()` passes `this.currentCadence(now)` and the two settings to `stepAssist`, only while an ERG target is held; otherwise the assist goes back to normal. The banner uses the existing `Banner` with tone `info`.

- [ ] **Step 4: Run the suite and check it passes**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit** "Ease ERG off when the cadence drops too low"

### Task 3: Pause and resume on pedalling

**Files:**
- Create: `src/ride/autoPause.ts`, test `src/ride/autoPause.test.ts`
- Modify: `src/ride/controller.ts` (`tick()`, `togglePause()`, snapshot), `src/storage/settings.ts`, `src/ui/components/SettingsDialog.tsx`, `src/ui/components/RideGate.tsx` (hint), `src/ui/screens/RideScreen.tsx`
- Modify: `README.md` (Features list: one line for the three ERG assists)
- Test: `src/ride/controller.test.ts`, `src/ui/screens/RideScreen.test.tsx`, `src/ui/components/SettingsDialog.test.tsx`, `src/storage/storage.test.ts`

**Interfaces:**
- Consumes: Task 1 `softStart` through `resume()`; Task 2's fallback runs before the auto-pause and does not block it.
- Produces: `type AutoPauseState = { stillSince: number | null; spinSince: number | null }`, `idleAutoPause(): AutoPauseState`, `stepAutoPause(s: AutoPauseState, now: number, cadence: number | null, riding: boolean): { state: AutoPauseState; action: 'pause' | 'resume' | null }`. Riding: pause after `AUTO_PAUSE_AFTER_MS` of cadence 0 or null. Not riding: resume after `AUTO_RESUME_AFTER_MS` at or above `AUTO_RESUME_FROM_RPM`.
- Produces: `Settings.autoPause: boolean` (default true), `RideSnapshot.autoPaused: boolean`, `RideGate` prop `autoPaused?: boolean`.

- [ ] **Step 1: Write the failing tests**

`autoPause.test.ts`: riding with cadence 0 from 0 ms pauses at 5000 ms, not at 4999 ms; a cadence of 20 at 3 s restarts the count; null counts as stopped; not riding, cadence 45 from 0 ms resumes at 2000 ms; 35 never resumes.

Controller, in an ERG workout: cadence 0 from 10 s pauses at 15 s with `dropLoad` called and `autoPaused` true; cadence 50 from 30 s resumes at 32 s with a soft start (`power` at 50% of the target) and `autoPaused` false; after Space the rider pedals at 90 rpm for 10 s and the ride stays paused; before the first Start pedalling never starts the ride; a trainer that is disconnected while auto-paused does not resume on cadence, and `autoPaused` is false once it disconnected; a free ride, a free block and ERG off never auto-pause; with `autoPause: false` nothing pauses; stopping completely in an ERG block shows `ergAssist` `'bailout'` at 13 s and pauses at 15 s, and after the auto-resume `ergAssist` is `'soft-start'`.

RideScreen: after an auto-pause the popup title is "Paused" and the hint reads "Paused, start pedalling to resume"; after Space the hint is the usual "Press Space to resume". Settings: "Auto-pause" toggle saves `autoPause`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/ride src/storage src/ui`
Expected: FAIL on the new tests, `autoPause` module not found.

- [ ] **Step 3: Implement**

The controller keeps `private autoPausedNow = false` and an `AutoPauseState`. `tick()` steps it while riding in an ERG block, and while paused only when `autoPausedNow` is true and the trainer is connected; tick currently does nothing for a paused ride except emit, so add that branch. A `pause` action runs the `togglePause` pause path and sets `autoPausedNow`; any pause or resume by the rider, a disconnect and `finish` clear it. A `resume` action runs `resume()`.

- [ ] **Step 4: Run the suite and check it passes**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Check it in the browser**

With a real trainer in an ERG workout: stop pedalling and see the fallback banner at about 3 s and the pause popup at about 5 s; pedal and see the ride resume and the pill read "ERG easing in". Then press Space, pedal, and see it stay paused.

- [ ] **Step 6: Commit** "Pause a workout when you stop pedalling and resume when you start"
