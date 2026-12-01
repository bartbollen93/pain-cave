# Cadence targets in workouts

## Intent

Plan sessions set cadence goals as well as power. The Thursday recovery ride (`w8-thu-bike`) asks for 90 to 100 rpm throughout and four one-minute efforts at 105 to 110 rpm with easy power. Today the app only gets those efforts as a free-text note ("Cadence 105 to 110"), and since the spoken cues went (`d384bfb`) the note is never shown or read out. The cadence efforts look the same as the minutes between them, and nothing tells the rider afterwards whether they hit them.

The rider wants the cadence goal to work the way the power target does: visible during the block, coloured by how close they are, and scored per block in the summary.

## Goals

- A block can carry a cadence range (low and high rpm).
- During the ride the cadence card shows the current range and colours the cadence in range, near or out.
- Every block with a range gets "% in cadence range" in its block score: on the ride screen after the block and in the summary table.
- The workdesk plan sends the range as numbers, and a .zwo file can carry it too.

Non-goals: showing or speaking the notes again, cadence alerts or beeps, cadence in the .fit export beyond what it already records, cadence targets for free rides without a workout, editing workouts in the app.

Anti-goals: the cadence range must never change what the trainer is asked to hold. ERG and the gears behave exactly as today.

## Approaches

1. A cadence range on each block, sent by the workdesk as numbers (picked). It is explicit, covers the base range of a session as well as the efforts, and the .zwo import can read the same thing from Zwift's cadence attributes. Cost: a change in both repos, and the plan's ride steps need the range added.
2. App only: read the range out of the note text. No workdesk change, but it breaks on the first differently worded note and cannot score the 90 to 100 base range, which no step carries. Dropped.

Feedback during the ride: the rider picked option B from three (A: show and colour only, B: also score per block, C: also alert). B reuses the power scoring and answers "did I hit the efforts" afterwards without adding sound on top of the countdown beeps.

## Design

### Data

Trainer app `Block` (all three kinds) gets an optional `cadence?: { low: number; high: number }` in rpm.

Workdesk `RideStep` gets an optional `rpm?: [number, number]`. `toTrainerWorkout` maps it to `cadence: { low, high }` on the block, and the workdesk's `TrainerBlock` type follows. The Thursday session in the local plan JSON gets `rpm: [90, 100]` on its easy steps and `rpm: [105, 110]` on the four efforts. That file is untracked data, so this is a hand edit, not a commit.

`parsePlannedRide` in the app accepts the range when both numbers are integers from 30 to 150 and low is at most high. An invalid range is dropped and the block kept, the same way an invalid note is dropped today.

ZWO import reads `CadenceLow` and `CadenceHigh` on any block element. A single `Cadence` becomes a range of plus and minus 5 rpm around it. On `IntervalsT`, `Cadence` applies to the on blocks and `CadenceResting` to the off blocks. The example `examples/easy-spin-45.zwo` gets the attributes. It only exists as an untracked file in the `main` checkout, so it moves to this branch: added here with the attributes, and the untracked copy on `main` removed, so the merge back does not trip over it (my call).

### Recording

`RideSample` gets an optional `cadenceRange?: [number, number] | null`: the range of the block that second was ridden in, picked at the same moment as `targetW` (the middle of that second). It is optional so older saved rides keep loading.

Unlike `targetW`, the range does not depend on ERG. With ERG off or in a free block the rider sets the effort with the gears, which is when the cadence goal matters most, so the range is shown, recorded and scored in every mode while a workout runs (my call).

### Judging

`cadenceState(rpm, low, high)` in `src/metrics/margin.ts`: in range from low to high, near within 5 rpm outside, out beyond that. No cadence (null or 0) counts as out.

`BlockScore` gets `cadenceInRangePct: number | null` and `cadenceRange: [number, number] | null`. The first 5 seconds of a block are not judged, like power. Seconds without a range give null. The ride snapshot gets `cadenceRange` and `cadenceState` for the current second.

### Ride screen

The cadence card shows the range under the value ("105 to 110 rpm") and colours the value with the existing in-range, near and out tokens, the same way the power readout does. Without a range it looks as it does today.

The block line under the title adds the range: "Block 3 of 10 at 145 W, cadence 105 to 110".

The block score shown after a block adds "N% in cadence range" when the block had a range.

### Summary

The block table gets a "Cadence" column: the range and the % in range, a dash for blocks without a range. The column only shows when at least one block in the ride had a range.

## Constraints

- The work happens on `feature/cadence-targets` in a separate worktree (`../trainer-app-cadence`). `main` has uncommitted changes in the same files (`StatCard.tsx`, `RideScreen.tsx`, `PowerPanel.tsx`), which stay untouched. The merge back will need those changes committed first.
- The workdesk change goes on its own branch. Its `main` has unrelated uncommitted changes in `session-dock`.
- Themes: colours come from the theme tokens. The theme class tests and snapshots must stay green.

## Left to the builder

- Exact placement and size of the range text on the cadence card, within the existing card layout.
- Whether `cadenceState` gets its own small module or sits in `margin.ts`.
- Test fixtures for the new ZWO attributes.
