# Virtual ride concept

Date: 26 November 2026. Status: concept for Bart to decide on. Nothing here is built. Sketch: `sketch.html` in the same folder (open it in Chrome; keys listed on the page).

The idea: ride in first person, looking over your own handlebars at a road that runs through a designed, non-realistic world, with a bike computer on the stem showing the ride data. This document works out the experience, the worlds, the technology, a phased plan and what I would build first. It is written against the code as it stands today (`RideController`, `RideSnapshot`, `physics/speed.ts`, `gears/gears.ts`, `devices/types.ts`) and the approved design spec.

## 1. Experience

### ERG workouts

In ERG the trainer holds the target whatever the road does, so the world cannot make the ride harder. The road is there to give the effort a sense of place and to show what is coming. I would not fake climbs that the legs do not feel: an ERG road stays close to flat under the wheels, and the workout shows up in the world ahead instead.

The key element is a zone gate: an arch over the road at every block change, lit in the zone colour of the next block. The gate is placed so that you ride through it at the exact moment the block changes (its distance ahead is the block time left times the current speed, recomputed every frame, so it lands on time even when speed changes). The gate becomes visible about 20 seconds out, which gives a much calmer warning than a countdown alone. During the last 3 seconds the existing warning runs as specified: the power field on the bike computer pulses once per second in the next zone colour with the label "Easy 140 W in 2". The road edge lights carry the zone colour of the current block, so a glance at the scenery tells you whether you are in an interval or recovering.

Optionally, hard blocks can appear as landmarks on the horizon (a ridge, a tower) so you can see the second interval coming while you are in the first. This is decoration only; it replaces the workout profile panel's job of showing what is ahead.

### Free ride

In free ride the road should push back. On a climb the same gear and cadence must cost more watts, you shift down, the speed drops, and the crest feels like relief. How this reaches the trainer depends on the open spike (gear method power or grade), worked out in section 4. Either way the route supplies a grade at the current distance, and the speed model gains a gravity term so speed on screen drops on climbs and rises on descents. Descents are capped (no 80 km/h freewheeling, which makes the scenery fly past and is the first thing that triggers motion sickness).

A difficulty setting (like a trainer difficulty slider, default 50 percent) scales the route grade before it reaches the trainer. Friends on lighter trainers or with lower FTP need it, and it keeps a 10 percent ramp from asking 600 W in a mid gear.

### Bike computer and the 2D panels

The bike computer sits on the stem in the bottom centre of the view and shows the four things you need under effort: power (large, with the averaging window in the label), the margin bar, block time left with the next block, and heart rate in its zone colour with the zone label. Cadence, speed, gear, distance and elapsed time go in a smaller second row.

I would render the computer as an HTML element over the canvas, not as a texture inside the 3D scene. The camera and cockpit are fixed relative to each other, so the computer never moves on screen and nothing is lost by drawing it in the DOM. In return text stays sharp at any resolution, it reuses the existing `PowerPanel`, `MarginBar` and `HeartRateCard` components and theme tokens unchanged, the block-change pulse and the reduced-motion rule already work, and tests keep reading text from the DOM. The 3D scene draws the mount and the bars around it, so it reads as part of the bike.

It is deliberately oversized: a real head unit would fill about 15 percent of the screen width, this one fills about a third, because legibility wins over realism. The 2D ride screen stays as it is and the 3D view is a second view of the same ride, switched with one key. When the 3D view is on, the full panel layout is replaced by the cockpit plus the computer; the shortcut hint bar stays at the bottom edge.

### Keyboard

All existing shortcuts keep their meaning. One key is added: V switches between the panel view and the cockpit view (V is free in the shortcut table and can be rebound like the others). A (riding position) also changes the cockpit: hoods, drops or aero bars, with the hands and the bars drawn accordingly. There is no steering; the bike follows the road. Nothing in the 3D view needs the mouse.

### Legibility at 1 to 2 metres

My rule of thumb for reading digits at a glance under effort is a character height of about 1 percent of the viewing distance, so 15 to 20 mm at 1.5 to 2 m. On a 14 inch MacBook at the default scaling that is roughly 75 to 100 CSS pixels (my estimate, to check on the real screen from the saddle). The power number on the computer gets at least 120 CSS pixels, the second row at least 48. Other measures: tabular numerals, high contrast against a solid computer background (never text directly over the scene), no glow that blurs edges, and the scene darkened slightly behind the computer.

### Motion sickness and reduced motion

Riding indoors with a moving world in front of you is a known trigger. The measures I would build in from the start:

- The cockpit stays fixed in the frame. A stable foreground is the single best defence.
- No head bob, no camera roll in bends, no sway with pedal strokes.
- A fixed horizon height and a moderate field of view (about 65 degrees vertical).
- Gentle bends and smooth grade changes (grade is smoothed over 50 m or more).
- Speed shown on screen matches the speed the scenery moves at, never exaggerated.
- No flashes faster than once per second; the block pulse already runs at 1 Hz.

With the system setting for reduced motion on (or a setting in the app), the cockpit opens with the forward motion slowed strongly and the zone gates and edge lights still in place, and the pulse shows as a steady colour as specified. A rider who still feels unwell switches to the panel view with V.

## 2. World

### Environment concepts

All three are original designs, built from simple flat-shaded geometry so they are cheap to make and render, and coloured from theme tokens (section 3).

| Concept | Look | Build | Fits |
|---|---|---|---|
| Signal Valley | A dark plain at dusk with tall slim light posts along the road, floating monoliths and a low horizon glow. The road is a dark strip with lit edges. | Procedural: everything placed from the distance with a seeded hash, no authored assets. | ERG workouts and the Insert Coin and Cryo themes. The cheapest one and the first to build. |
| Contour Lands | Terrain made of stacked flat terraces like a contour map come to life, each step 10 m of altitude, coloured in bands. The road climbs across the steps. | Procedural terrain from the route's elevation profile, plus a few authored props. | Free ride climbs: you can see the gradient because you count the terraces ahead. |
| Causeway | A road on a long causeway above a sea of fog, with islands, a spiral ramp around a tower for the final climb and a sunrise sky. | Hand-authored set pieces in Blender, exported as glTF, placed at fixed distances on a fixed route. | Signature routes to share with friends. The most work by far. |

### Routes

A route is a small JSON file, versioned with the app:

```json
{
  "id": "contour-loop",
  "name": "Contour loop",
  "world": "contour",
  "loop": true,
  "profile": [
    { "lengthM": 1200, "gradePct": 0 },
    { "lengthM": 800, "gradePct": 4.5 },
    { "lengthM": 400, "gradePct": 7 },
    { "lengthM": 1600, "gradePct": -3 }
  ],
  "bends": [ { "atM": 300, "lengthM": 200, "turnDeg": 35 } ],
  "decor": [ { "atM": 1900, "kind": "summit-arch" } ]
}
```

The grade profile is the source of truth; elevation is its integral, smoothed before use. Bends are purely visual. Decoration is a list of things placed by distance; a procedural world adds its own seeded scenery around them. One pure function, `routeAt(route, distanceM)`, returns position, heading, elevation and the smoothed grade. It is easy to unit test, and both the view and (in free ride) the controller call it.

### Workouts on routes

Mapping a structured workout onto a fixed route does not work well in ERG: blocks are defined in time, distance depends on power, and a climb under a recovery block is a contradiction you see but do not feel. Two mappings do work:

- Workout terrain (my pick): the route is generated from the workout. Each block becomes a segment whose length is the flat-road speed at the block's target times its duration (same physics as the controller), and whose look follows the zone: recovery on a valley floor, threshold along a ridge, VO2 on a lit summit. Under the wheels it stays close to flat in ERG, as argued in section 1. Zone gates mark every block change. The rider's position on it is driven by session time within the block (`blockIndex` and `blockLeftMs` from `SessionView`), so the gate is passed exactly at the change even when the real distance differs.
- Free blocks on a real route: a workout's `free` blocks (ERG off, gears active) can use the route grade, because there the gears drive the trainer. This needs the free ride climb work first.

## 3. Tech

### Rendering options

| Option | Fit for this app | Bundle (rough, gzipped, to measure) | Notes |
|---|---|---|---|
| three.js | Good. Mature, huge example base, glTF loader, fog, instancing, a WebGPU renderer with WebGL 2 fallback. | Roughly 150 to 200 kB for what this needs | Imperative API, wrapped in one React component. |
| react-three-fiber | Good. Same engine with React components for the scene; R3F 9 targets React 19. | three.js plus about 40 to 50 kB, more with drei helpers | Hidden cost: a second React reconciler whose releases must keep pace with React. |
| Babylon.js | Works, but more than needed. Full game engine with physics, GUI and an inspector. | Several hundred kB at least, even with the ES packages | Strong tooling, but heavier and less common in React apps. |
| Plain WebGL 2 or a thin layer (OGL, regl) | Possible: the scene is simple. | 10 to 30 kB | Everything else (glTF, fog, instancing helpers, text) is hand-written. Saves bytes, costs weeks. |
| WebGPU directly | Not yet. Chrome on macOS supports it, but it adds nothing this scene needs. | Small API, large code | Reachable later through three.js's WebGPU renderer without a rewrite. |

I would use three.js directly, with one React component (`RoadView`) that owns a canvas and a render loop. The scene is small and the data flows one way (snapshot in, pixels out), so the React component model adds little, and keeping React out of the frame loop is easier without R3F. If the worlds grow into many authored, stateful pieces, moving to R3F later is cheap because it uses the same three.js objects. The 3D code is loaded with a dynamic `import()` only when the cockpit view is opened, so the start screen and the panel view do not get heavier.

### Plugging into the controller

`RideController` already has `subscribe()` and `getSnapshot()`, and the snapshot carries everything the view needs: `speedKmh`, `distanceKm`, `session` (with `blockIndex`, `blockLeftMs`, `next`, `warning`), `mode`, `margin`, `hrZone`, `gear`, `position` and `paused`. The view reads `getSnapshot()` inside its own `requestAnimationFrame` loop. It does not go through React state, so the 60 frames per second never cause a React render.

One detail matters: the snapshot is refreshed on the 250 ms tick, and `distanceKm` only advances once per whole ride second (in `recordUpTo`). Moving the camera straight from it would stutter once per second. The view therefore keeps its own smoothed distance: each frame it advances by the snapshot speed times the frame time, and it eases towards the snapshot distance when the two drift apart, never moving backwards. Paused means the view stands still.

For ERG and for a flat free ride this needs no change to the controller, the session engine or the physics. The sentence in the spec holds for that scope.

Free ride climbs do need a change, small and outside the session engine:

1. `physics/speed.ts`: `powerForSpeed`, `steadySpeed` and `stepSpeed` gain an optional grade argument (gravity term: total mass times 9.81 times the sine of the slope), default 0 so every existing caller and test stays the same.
2. `RideDeps` gains an optional `gradeAt?: (distanceM: number) => number`. When it is absent the controller behaves exactly as today.
3. In free ride the controller passes the current grade to `stepSpeed` and to `gearCommand` (power method) or to the simulation command (grade method).

That is roughly 30 to 60 lines plus tests, in code that is already well covered by unit tests.

### Frame rate on a MacBook

The target is a steady 60 frames per second, capped at 60 even on 120 Hz ProMotion screens to save heat and battery during a long ride. The scene budget: under 100 draw calls by using instanced meshes for repeated scenery, flat shading without real-time shadows, fog to limit draw distance, and the pixel ratio capped at 1.5. An Apple Silicon MacBook should hold that easily (my expectation, to be measured in phase 0 with Chrome's performance panel). Two quality presets (full and light) cover friends on older Windows laptops.

Bluetooth events and the session clock share the main thread with rendering. The clock is timestamp based and the 250 ms tick tolerates a late frame, so a slow frame delays a display update, never the ride data. If profiling shows long frames, rendering can move to a worker with `OffscreenCanvas`; I do not expect to need it. In a background tab the browser stops `requestAnimationFrame`, which is fine: the ride keeps going, the view resumes when the tab is visible.

### Asset pipeline and licences

Procedural worlds (Signal Valley, Contour Lands) need no asset files. Hand-authored pieces are modelled in Blender and exported as glTF 2.0 binary (`.glb`) with meshopt or Draco compression, loaded per world on demand. The handlebars, stem and computer mount are simple enough to build in code (tubes along curves, as in the sketch), which keeps them themable and avoids an asset.

Because the app will be shared, only assets with licences that allow redistribution are used: CC0 (Kenney, Quaternius and Poly Haven publish CC0 packs) or our own work. No CC BY-NC, nothing ripped from games, nothing that looks like Zwift. Each third-party asset gets a line in a `LICENSES.md` with source and licence. Fonts stay on the OFL Google Fonts the themes already use.

### Themes

The world takes its colours from the same semantic tokens as the panels, read once with `getComputedStyle` when the theme changes: `bg` for sky and fog, `panel` for the ground, `border` for the road, `accent` for edge details, `zone-1` to `zone-5` for gates and edge lights, `in-range`, `near` and `out` for the margin bar on the computer. A world needs a few more colours (sky top, horizon glow, terrain bands), which become new tokens like `--world-sky` and `--world-horizon` in each theme file, so the no-raw-colours test still holds and the scene never contains a hard-coded colour.

Beyond colour, each theme can set a world style: Insert Coin renders the ground as a glowing grid with a faint scanline pass over the scene (not over the computer) and pixel-step terrain; Cryo uses translucent ice-blue geometry, light fog and a soft bloom on the gates; the default dark theme stays a calm dusk with matte surfaces. Styles are a small set of material and post-processing switches per theme, not separate scenes.

## 4. Plan

| Phase | Delivers | Size | Depends on the spike |
|---|---|---|---|
| 0. Road in the panel | A lazy-loaded `RoadView` in the place of the workout profile panel: Signal Valley, flat road, smoothed distance, zone-coloured edge lights, zone gates at block changes, reduced motion. Measures frame rate and bundle size on the real MacBook. | S | No |
| 1. Cockpit view | Full-screen first-person view with handlebars, stem and the HTML bike computer reusing the existing panels; V switches views; A changes the bars; quality presets. ERG and flat free ride. | M | No |
| 2. Routes and climbs in free ride | Route JSON and `routeAt`, Contour Lands, grade in the physics, `gradeAt` in the controller, difficulty setting, smoothed grade to the trainer. Workout terrain for ERG. | M | Yes, the whole phase |
| 3. Theme worlds | World tokens and styles for the dark theme, Insert Coin and Cryo; theme picker shows the world. | S | No |
| 4. Hand-authored routes | The Causeway world and two or three signature routes with glTF set pieces and licences. | L | No |
| 5. Share-ready | Route picker, performance check on a Windows laptop, onboarding note on motion sickness and the reduced motion setting. | S | No |

### Spike dependency

The spike decides how gears reach the trainer, and that decides how climbs do.

With the power method, the app computes the target watts from virtual speed (gear and cadence) and the route grade, and sends a plain power target. The app is in full control and the gravity term is one line. The cost: the trainer then behaves like ERG with a moving target, updated at most once per second (`GEAR_INTERVAL_MS`), so a sudden cadence change or the start of a ramp may feel like an ERG adjustment rather than a road. Grade smoothing helps, and the spike ride already tells whether shifting feels real this way.

With the grade method, the trainer gets FTMS simulation parameters and computes resistance itself from grade and flywheel speed, which feels most like a road. But today the gears are the grade (`(gear - 12) x 1 percent`), so a route grade has to be added to the gear offset: shifting becomes "make the hill steeper", not a ratio change, and on a 6 percent climb the easiest gear can only take 6 percentage points off. That is workable but less honest than real gearing.

My view: phase 2 should wait for the spike, and if the power method wins (which is the current default in `gears/config.ts`), climbs fit it cleanly. Phases 0 and 1 do not depend on it, and phase 0 ends with an indoor ride in which Bart can judge the feel of the view before any climb work.

### Risks

- Climb feel (biggest): if neither gear method makes a climb feel like a climb on the Hub One, phase 2 delivers a pretty picture with a trainer that does not agree. Mitigation: settle it in the spike, and prototype one climb right after phase 1 before building worlds.
- Motion sickness: some riders cannot use a moving first-person view at all. Mitigation: the measures in section 1, and the panel view one key away.
- Legibility: a 3D-looking computer tempts small text. Mitigation: HTML overlay, minimum sizes from section 1, checked from the saddle.
- Art scope: hand-authored worlds take far longer than code. Mitigation: two procedural worlds first, the Causeway only if the view earns its place on Thursday evenings.
- Trainer load safety: route grade must not drive the target above the trainer or rider limits. Mitigation: the existing 1000 W and grade clamps, the difficulty setting, and the existing rule that pause and disconnect drop the load.
- Main-thread contention: rendering competing with Bluetooth handling. Low likelihood, measured in phase 0, worker fallback available.

## 5. Recommendation

I would build phase 0 first: Signal Valley in the profile panel slot, with zone gates marking block changes. It is small, needs no change to the engine, the controller or the physics, does not wait for the spike, and answers the questions that decide everything after it: does a moving world help or distract during a hard interval, does it run smoothly next to Bluetooth on the MacBook, and does anyone feel sick. If Thursday rides with it feel better, phase 1 (the cockpit with the bike computer) is the step that delivers the actual idea, and phase 2 follows once the spike has picked the gear method.
