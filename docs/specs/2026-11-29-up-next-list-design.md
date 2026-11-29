# Up next list on the ride screen

## Intent

During a workout the rider wants to know what is coming. Today the ride screen shows one "Next:" line under the interval countdown and the profile bar at the bottom, which shows the shape but not the durations and watts. The Zwift workout list is the reference: the current block highlighted and the next blocks listed with duration and target, in their zone colour.

## Goals

- The interval card lists the next blocks with duration and target in watts, so the rider can see the next few minutes at a glance.
- The watts are the ones ERG will ask for, including the session step and per-block target changes the rider made.

Non-goals: stars or a score per finished block, a list of finished blocks, the virtual ride side panels (they get the list when that branch merges main), free rides without a workout.

## Approaches

1. The interval card becomes the list (picked). It is where the rider already looks for the block timer, and nothing else on the screen moves. Cost: the countdown gets smaller.
2. A fourth column on the right with the full list. Leaves the interval card alone, but narrows the power panel, whose numbers are what is read from the saddle.
3. Only in the virtual ride side panel. Closest to Zwift, but only there when virtual ride is on.

## Design

Engine: `SessionView` gets `upcoming: { block: Block; targetW: number | null }[]`, every block after the current one, with targets computed the same way as `next` (session percent and block offset included; a ramp shows its start and end). `next` stays, as `upcoming[0]`.

Interval card (ERG with a workout): "Interval left" with the countdown at a smaller size, the block progress bar, then "Up next" with at most 4 rows and a "+N more" row when more blocks remain. On the last block the list reads "Last block". The old "Next:" line goes.

Row text: "1 min @ 265 W", a ramp "5 min 150 to 250 W", a free block "2 min free", an FTP test block "20 min FTP test". Durations use the existing `duration()` format. Each row has a strip in its power zone colour (`ZONE_BG`); a ramp takes the zone of its higher end, a free block gets no colour.

Gear card (a free block inside a workout): the same list, at most 2 rows, under the block progress.

## Left to the builder

Exact countdown size, row height and spacing, as long as the card keeps its current height on a 1440 x 900 screen and the countdown stays the largest number in the card.
