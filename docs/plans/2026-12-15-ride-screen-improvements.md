# Ride Screen Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** During a ride the mouse cursor hides after a set idle time, the elapsed and remaining times are easy to read, and a lost heart rate strap comes back without leaving the ride.

**Architecture:** Two settings (`hideCursor`, `hideCursorSec`) drive a `useIdleCursor` hook on the ride screen root. The ride times get their own larger readouts. The ride controller becomes the single owner of the current heart rate device: it can swap it with `setHeartRate`, reports its state in the snapshot, and a small watcher reconnects a dropped strap in the background. A button in the pause popup and the header pill connects one by hand.

**Tech Stack:** TypeScript, React, Vitest, Testing Library, Tailwind 4, Web Bluetooth.

**Spec:** No separate spec. The rider's request (15 December 2026) and the Decisions section below are the spec.

## Decisions

- Cursor hiding is on by default, after 5 seconds. Settings: a toggle "Hide the mouse pointer" and a number "Hide after", 2 to 60 seconds, in the "During a ride" section. It works on the whole ride screen, also while paused. Any mouse move, click or scroll shows it again.
- The ride screen reads its settings when the ride starts, like every other setting, so a change applies from the next ride.
- Elapsed and Left become two readouts with a small label above a number of 32 px, 40 px from `sm`. The lap counter keeps its current size.
- A dropped strap reconnects on its own: every 5 seconds the remembered strap is tried without the picker, until it answers or the ride ends. This covers the water break without a click.
- By hand: while paused, the ride popup shows "Reconnect heart rate" (or "Connect heart rate" when the ride has no strap) as a secondary button. While riding, the heart rate pill in the header is a button when the strap is disconnected. Both open the picker if the remembered strap does not answer.
- A strap picked by hand that differs from `settings.devices.hrId` is remembered, like the trainer in `reconnectActiveRide`.

## Global Constraints

- Work on a new branch `feature/ride-screen-improvements` from `main`.
- Colours come from theme tokens (`text-fg`, `text-muted`, `bg-in-range`, `bg-near`, `bg-out`). `src/ui/themeClasses.test.tsx` and its snapshot stay green; update the snapshot only for the intended class changes.
- Copy uses plain ASCII punctuation, no dashes as separators.
- A Bluetooth disconnect is never awaited on a UI path (existing rule in `App.tsx`).
- The same device id shares its GATT server: never call `disconnect()` on an old device object whose id equals the new one's.
- Commit messages: imperative, plain sentence subject like the existing history, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Full suite before each commit: `npx vitest run` passes.

## Review Focus

- The strap drops while riding, not paused: the heart rate card shows a dash, the pill turns red and is clickable, and clicking it does not pause the ride. Test in Task 5.
- The trainer drops and is reconnected after the strap was reconnected: the new controller gets the new strap, not the dead one. Test in Task 3.
- The ride ends while a background strap attempt is in flight: the late device is disconnected and not handed to a disposed controller. Test in Task 4.
- A saved settings record from before this change, or one with `hideCursorSec` of 0, 500 or a string: settings load with 5 seconds. Test in Task 2.
- The cursor is hidden and the ride popup opens: one mouse move brings it back so the rider can click Start. Test in Task 2.

---

### Task 1: Larger elapsed and remaining times

**Files:**
- Modify: `src/ui/screens/RideScreen.tsx:285-299` (the `data-part="ride-times"` block)
- Test: `src/ui/screens/RideScreen.test.tsx`, snapshot in `src/ui/__snapshots__/themeClasses.test.tsx.snap`

**Interfaces:**
- Produces: `data-readout="elapsed"` and `data-readout="left"` on the two numbers, each with a `data-part="label"` sibling.

- [ ] **Step 1: Write the failing tests**

`it('shows elapsed and left as large readouts during a workout')`: render a workout ride, then `screen.getByText('Elapsed')` has the `LABEL` classes, and `container.querySelector('[data-readout="elapsed"]')` and `[data-readout="left"]` have class `text-[32px]` and `sm:text-[40px]` and hold `clock()` text. `it('shows only elapsed as a large readout in a free ride')`: no `[data-readout="left"]`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/ui/screens/RideScreen.test.tsx`
Expected: FAIL, no element with `data-readout="elapsed"`.

- [ ] **Step 3: Implement**

Each time becomes a column: `<span data-part="label" className={LABEL}>Elapsed</span>` above `<span data-readout="elapsed" className="theme-big font-numeric text-[32px] font-bold leading-none text-fg sm:text-[40px]">`. Left aligns right. Keep `data-part="ride-times"` on the row and the lap counter as it is.

- [ ] **Step 4: Run the suite, update the theme snapshot for this change only, and check it passes**

Run: `npx vitest run -u src/ui/themeClasses.test.tsx && npx vitest run`
Expected: PASS. The snapshot diff only touches the ride times.

- [ ] **Step 5: Commit** "Make the elapsed and remaining ride times easier to read"

### Task 2: Hide an idle mouse pointer during a ride

**Files:**
- Modify: `src/storage/settings.ts` (type, `DEFAULT_SETTINGS`, `mergeSettings`)
- Modify: `src/ui/components/SettingsDialog.tsx:271-272` (after "Countdown beep")
- Create: `src/ui/components/useIdleCursor.ts`, test `src/ui/components/useIdleCursor.test.ts`
- Modify: `src/ui/screens/RideScreen.tsx` (root `div`)
- Test: `src/storage/storage.test.ts`, `src/ui/components/SettingsDialog.test.tsx`

**Interfaces:**
- Produces: `Settings.hideCursor: boolean` (default `true`), `Settings.hideCursorSec: number` (default `5`), `HIDE_CURSOR_SEC_RANGE = [2, 60] as const` exported from `settings.ts`.
- Produces: `useIdleCursor(enabled: boolean, idleMs: number): boolean` returns true while the pointer should be hidden.

- [ ] **Step 1: Write the failing tests**

Settings: `mergeSettings(undefined)` gives `hideCursor: true, hideCursorSec: 5`; `mergeSettings({ hideCursorSec: 0 })`, `500`, `'7'` and `2.5` give 5; `mergeSettings({ hideCursorSec: 12 })` gives 12.

Hook, with fake timers and `renderHook`: false at first; true after `idleMs`; false again straight after a `mousemove`, `mousedown` or `wheel` on `document`, true again `idleMs` later; always false when `enabled` is false; no timer left after unmount.

Dialog: the toggle "Hide the mouse pointer" and the number field "Hide after" (unit "s") update the settings; "Hide after" is not shown when the toggle is off.

RideScreen: with `hideCursor: true, hideCursorSec: 5`, after 5 s the root has `data-cursor="hidden"`; one `mousemove` removes it, also while the ride popup is open.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/storage src/ui/components/useIdleCursor.test.ts src/ui/components/SettingsDialog.test.tsx src/ui/screens/RideScreen.test.tsx`
Expected: FAIL on the new tests.

- [ ] **Step 3: Implement**

`mergeSettings` keeps `hideCursorSec` only when it is an integer inside `HIDE_CURSOR_SEC_RANGE`, otherwise the default. The hook listens on `document` with `{ passive: true }` and one `setTimeout`, and only sets state when the value changes, so mouse moves do not re-render the screen. RideScreen sets `data-cursor="hidden"` and the classes `cursor-none [&_*]:cursor-none` on its root while the hook returns true, because buttons set their own pointer cursor. Dialog hints: "Hides the pointer during a ride when the mouse is still" and "Seconds without mouse movement".

- [ ] **Step 4: Run the suite and check it passes**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit** "Hide the mouse pointer during a ride when it is not moving"

### Task 3: The controller owns and swaps the heart rate strap

**Files:**
- Modify: `src/ride/controller.ts` (constructor HR subscription at 214-226, `hrName`, `computeSnapshot`, `RideSnapshot` type at line 22)
- Modify: `src/ride/reconnect.ts`, `src/ride/activeRide.ts`, `src/App.tsx:27-29, 62-91`
- Modify: `src/ui/screens/RideScreen.tsx` (`readyInfo` at 63-78 and the HR `Pill` at 243)
- Test: `src/ride/controller.test.ts`, `src/ride/reconnect.test.ts`, `src/ui/screens/RideScreen.test.tsx`

**Interfaces:**
- Produces: `RideController.setHeartRate(device: HeartRateDevice | null): void`, `get heartRate(): HeartRateDevice | undefined`, `hrName` becomes a getter on the current device.
- Produces: `RideSnapshot.hrConnection: ConnectionState | null` (null: the ride has no strap).
- Produces: `ActiveRide` loses its `hr` field; everyone reads `active.controller.heartRate`.

- [ ] **Step 1: Write the failing tests**

Controller, with two fake straps built from `createEmitter` and `createStateHolder` like `fakeTrainer`: `hrConnection` is `'connected'` with a strap and null without; after the strap's state goes `'disconnected'` the snapshot has `hr: null, hrConnection: 'disconnected'`; after `setHeartRate(second)` readings of the first strap are ignored, readings of the second show, `hrName` is the second's name, and the first strap's `disconnect` was called once; `setHeartRate` with a device whose id equals the current one does not call the old one's `disconnect`; `setHeartRate` after `dispose()` disconnects the new device and changes nothing.

Reconnect: after `old.setHeartRate(newStrap)`, `reconnectRide` passes `newStrap` to the new controller (`controller.heartRate === newStrap`).

RideScreen: with a disconnected strap the header pill shows a red dot (`bg-out`) and the ride popup line reads "`<name>` disconnected" with `data-status="off"`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/ride src/ui/screens/RideScreen.test.tsx`
Expected: FAIL, `setHeartRate` is not a function.

- [ ] **Step 3: Implement**

Keep the strap's two unsubscribe functions apart from `this.unsubs` so `setHeartRate` can drop them; `dispose()` still drops them. `hrConnection` comes from the strap's `onState`. `reconnectRide` takes the strap from `d.old.heartRate` and `ReconnectDeps.hr` goes away. `App.release` and `onFinish` take the strap from `active.controller.heartRate`. The header HR pill gets the same dot as the trainer pill.

- [ ] **Step 4: Run the suite and check it passes**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit** "Let a ride swap its heart rate strap and show when it drops"

### Task 4: Reconnect a dropped strap on its own

**Files:**
- Create: `src/ride/hrRecovery.ts`, test `src/ride/hrRecovery.test.ts`
- Modify: `src/ui/screens/RideScreen.tsx` (effect that starts the watcher; new optional prop)

**Interfaces:**
- Consumes: `setHeartRate`, `heartRate`, `RideSnapshot.hrConnection` from Task 3; `reconnectHeartRate(rememberedId: string): Promise<HeartRateDevice | null>` from `src/devices/heartRate.ts`.
- Produces: `watchHeartRate(controller: RideController, reconnect: (id: string) => Promise<HeartRateDevice | null>, opts?: { retryMs?: number }): () => void`, `HR_RETRY_MS = 5000`.
- Produces: `RideScreen` prop `reconnectHeartRate?: (id: string) => Promise<HeartRateDevice | null>`, default the real one.

- [ ] **Step 1: Write the failing tests**

With fake timers and a fake controller strap: no attempt while connected; after the strap drops, the first attempt starts after `HR_RETRY_MS` and asks for the dropped strap's id; a null answer schedules the next attempt `HR_RETRY_MS` after the previous one ended, never two at once; a device answer calls `setHeartRate(device)` and stops retrying; the returned stop function cancels the pending timer, and a device that arrives after stop is disconnected and not handed over; a ride without a strap never attempts; a strap swapped in by hand during the wait (Task 5) cancels the pending attempt.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/ride/hrRecovery.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

Subscribe with `controller.subscribe` (the existing snapshot listener used by `useRide`) and react to `hrConnection` changes. RideScreen starts it in an effect keyed on the controller and stops it on cleanup, so a trainer reconnect that builds a new controller starts a new watcher.

- [ ] **Step 4: Run the suite and check it passes**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit** "Reconnect a dropped heart rate strap during a ride"

### Task 5: Reconnect the strap by hand

**Files:**
- Modify: `src/ui/components/RideGate.tsx` (new optional secondary button), test `src/ui/screens/RideGate.test.tsx`
- Modify: `src/ui/screens/RideScreen.tsx` (header pill as button, new prop), `src/App.tsx` (handler)
- Modify: `src/ride/activeRide.ts` (new function), test next to `reconnect.test.ts`

**Interfaces:**
- Consumes: Task 3 `setHeartRate`, `heartRate`, `hrConnection`; `connectHeartRate(rememberedId?: string): Promise<HeartRateDevice>`.
- Produces: `connectActiveHeartRate(active: ActiveRide, connect: (rememberedId?: string) => Promise<HeartRateDevice>): Promise<ActiveRide>` in `activeRide.ts`: connects (the remembered strap first, else the picker), calls `controller.setHeartRate`, and remembers a new id in settings like the trainer branch of `reconnectActiveRide`.
- Produces: `RideScreen` prop `onConnectHr: () => Promise<void>`; `RideGate` props `hrAction: 'connect' | 'reconnect' | null`, `onHr: () => void`, `hrBusy: boolean`, `hrError: string | null`.

- [ ] **Step 1: Write the failing tests**

`connectActiveHeartRate`: hands the device to the controller; saves `devices.hrId` when the id is new and the trainer came through the remembered flow; a rejected connect leaves the controller's strap as it was and rethrows.

RideGate: `hrAction: 'reconnect'` shows a secondary button "Reconnect heart rate", `'connect'` shows "Connect heart rate", null shows none; while `hrBusy` it reads "Connecting heart rate" and is disabled; `hrError` shows under the device list. Not shown in the `disconnected` (trainer) state, where only trainer reconnect and End ride are offered.

RideScreen: while riding with a disconnected strap, the HR pill is a `button` named "Reconnect heart rate"; clicking it with a touch pointer calls `onConnectHr` and does not pause the ride; with a connected strap the pill is not a button.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/ride src/ui`
Expected: FAIL on the new tests.

- [ ] **Step 3: Implement**

The click handler calls `onConnectHr` straight away, so Chrome sees the user gesture before the picker. Errors read "Could not connect the heart rate strap: `<message>`", like the trainer's reconnect error. A cancelled picker (`NotFoundError`) shows no error. App wires `onConnectHr` with `connectActiveHeartRate(active, connectHeartRate)` and updates the route like `onReconnect`.

- [ ] **Step 4: Run the suite and check it passes**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Check it in the browser**

Run the app with simulated devices off and a real strap: start a workout, pause, take the strap off until the pill turns red, put it back and see it reconnect within about 10 seconds without a click. Then repeat while riding and use the pill button.

- [ ] **Step 6: Commit** "Reconnect the heart rate strap from the ride screen"
