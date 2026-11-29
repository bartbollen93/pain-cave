# Stage mode for the ride screen

Stage mode puts a 3D arena stage behind the ride screen: trusses full of moving heads, hanging LED cubes with a rain of downlights, an LED wall with equaliser columns, lasers, haze, a glossy reflective floor and a crowd with phone lights. The lights react to the music in the room, picked up by the microphone, or to your cadence and power when the mic is off. It is a mode you switch on during a ride, not a theme: it works on top of Dark, Insert Coin, Cryo and Sleigh Ride and takes its light colours from the active theme.

Files: `stage-mode.html` (working prototype, ride screen at 1440 x 900 with the controls below the frame). The page runs a simulated beat with no setup; H hides the ride screen to see the whole stage. It loads Three.js from jsDelivr. For the audio file and the microphone it has to be served over localhost: run `npm run dev` and open `/docs/stage-mode/stage-mode.html`.

## Decisions so far

- A mode, not a theme. The show only makes sense during a ride, the mic belongs to a moment (on when the ride starts, off when it ends), and you keep the theme you picked.
- The music plays from another device than the one running the app. The mic only listens to the room, so the app's audio session and the music playback can't get in each other's way.
- Readability comes first. Lights are decoration only and never carry power, zone or interval state.
- Our own stage design, no festival or contest name, logo or stage copy. The reference pictures set the mood (hanging LED boxes, downlight rain, beams in haze, glossy floor), not the layout.

## Render engine

I use Three.js (0.187.0, MIT) with three of its own add-ons: `EffectComposer` with `UnrealBloomPass` for the glow around every light, `Reflector` for the glossy floor, and `BufferGeometryUtils` to merge the truss into one mesh. I looked at the alternatives:

| Option | Verdict |
|---|---|
| Three.js | pick: the largest community, small enough to load only on the ride screen, everything a stage needs is in the core or the official add-ons |
| Babylon.js | strong, has a built-in volumetric light scattering pass, but a much larger bundle for a backdrop |
| PixiJS | 2D only; good for the old flat version, no real depth, reflections or perspective |
| `postprocessing` (pmndrs) | nicer bloom and god rays than the Three.js add-ons, but one more dependency; worth adding later if the bloom looks cheap |

Real volumetric light (ray marching through fog) is too heavy for a tablet behind a live dashboard. The beams are cones with a custom shader instead: bright at the lens, fading along the length, soft at the edges by the angle to the camera, with slow haze moving through. Added together and blurred by the bloom, they read as light in smoke.

In the app, Three.js would be an npm dependency, loaded with a dynamic `import()` only when stage mode starts, so the rest of the app stays as small as it is now.

## Scene

The camera stands in the crowd, 25 m from the stage, at eye height, and drifts slowly sideways. It never moves on the beat.

| Element | Driven by | Notes |
|---|---|---|
| Front truss, 9 moving heads | beat, energy, drop | sweep the floor and the crowd when the track is calm, fan up into the roof when energy is high; every other head pulses on the kick; 5 of them are real spotlights that light the stage and the crowd |
| Back truss, 7 moving heads | energy | beams up and out behind the stage |
| Side towers, 8 heads | energy | fans across the arena towards the crowd |
| Three hanging LED cubes | beat, energy | LED faces with a colour fade from bottom to top, bright edges, slow turn |
| Downlight rain under the cubes | beat | 27 narrow white beams; a chase steps one light on per beat, all on during the drop |
| LED wall, 18 x 9 m | mids, beat, energy | rings and colour sweeps; a ring runs out from the centre on every kick |
| Equaliser columns, 3 per side | bass, mids, highs | LED bars like a spectrum display |
| Lasers, a fan of 14 | highs | from the stage front over the crowd; they show up with hi-hats, snare rolls and risers |
| Blinders on the front truss | drop | warm white, only on the drop |
| Stage deck and runway | energy, beat | glossy black, lit outline, footlights along the front |
| Floor | nothing | mirror reflection, darkened, so every light shows twice |
| Haze | energy | soft clouds low over the stage |
| Crowd, about 1,700 people | beat | instanced silhouettes, a third with hands up, phone lights, small bounce on the kick |

A look uses two colours at a time, the way a real lighting designer works, taken from the theme tokens `accent`, `zone-2`, `zone-5`, `zone-4` and `zone-3`. Every drop moves to the next pair. Under Insert Coin that starts as magenta and blue, under Cryo as cyan and ice blue, under Sleigh Ride as gold and blue.

The theme backdrops (snow, scanlines, HUD grid) stay on top of the stage: the canvas sits at `z-index: -2`, the theme backdrops at `-1`.

## Panels in stage mode

Panels go from opaque to 88 percent panel colour with a 10 px backdrop blur. The blur turns every beam into a soft glow, so nothing sharp moves behind a number. Each panel gets a rim light along its top edge in the accent colour, which brightens on the kick. The rim is a pseudo element that only changes opacity, so it stays on the compositor. Zone tiles stay fully opaque.

## Light engine

One module, `src/stage/engine.ts`, owns a `requestAnimationFrame` loop while stage mode is on. Every frame it asks the active driver for raw levels and events, smooths them and hands six values to the scene:

| Value | Range | Meaning |
|---|---|---|
| bass | 0 to 1 | kick drum band, 40 to 150 Hz |
| mid | 0 to 1 | snare and synth band, 300 to 2000 Hz |
| high | 0 to 1 | hats and risers, 4 to 12 kHz |
| beat | 0 to 1 | jumps to 1 on a detected kick, decays in about 0.16 s |
| energy | 0 to 1 | slow loudness of the last seconds, the build and drop curve |
| drop | 0 to 1 | jumps to 1 on a drop, decays in about 0.5 s |

The same loop writes `--stage-rim` on `<html>` for the panel rim light. Nothing else in the app reads these values.

## Drivers

A driver is an object with `sample(now, dt)` and `stop()`. Four of them, all in the prototype:

- Microphone. `getUserMedia` with `echoCancellation`, `noiseSuppression` and `autoGainControl` set to false, because those three treat music as noise. The stream goes into an `AnalyserNode` (FFT size 2048). Each band has its own adaptive gain, a peak that falls slowly over about 8 s, so a quiet speaker and a loud one both fill the range. A beat is bass clearly above its own last second (mean plus 1.3 standard deviations and at least 12 percent above the mean), with a 280 ms lockout, which allows up to 214 BPM. A drop is a kick that comes after at least 2 s without one: the breakdown before an EDM drop usually has no kick, and the drop brings it back.
- Cadence and power. One pulse per pedal stroke from the trainer cadence. Energy follows power against target: 50 percent of target is calm, 110 percent is full energy, and lasers come in above 95 percent. A drop fires when a work interval starts. This needs no permission and works on every device.
- Simulated beat. A 64 beat phrase at 128 BPM (house, four on the floor) or 174 BPM (drum and bass, kick on 1 and the and of 3): 32 beats of groove, 16 beats of build where the kick stops halfway and a snare roll speeds up, then the drop. Used for the demo, for tests and for trying the look without music.
- Audio file. The analyser driver fed from a track instead of the mic. Only in the prototype, for tuning detection on real music before the home test.

In the app, the mic driver falls back to cadence and power when permission is refused or when it detects no beat for 10 s, and goes back to the mic as soon as beats return.

## Flashing and reduced motion

- The drop wash is the only change that covers the whole screen. The engine allows at most one every 4 s, far under the limit of 3 flashes per second (WCAG 2.3.1). Per-beat changes are local (beams, LED ring, rim light) and the haze moves by at most 5 percent on a beat.
- Intensity Low, Medium and High scale every light by 0.5, 0.75 and 1. Medium is the default.
- With reduced motion, from the OS or the in-app setting: beams stand still, no beat pulse, no drop wash, no crowd bounce, lasers at 40 percent. The haze and LED wall still follow energy, smoothed over 4 s, so the room still gets brighter in a hard section.

## Contrast checks

Worst case behind a panel: pure white (a blinder or the LED wall in a drop seen straight through the panel), with the panel at 88 percent on top. WCAG 2 contrast ratios against the panel, computed from the hex values:

| Theme | muted, opaque panel | muted, worst case | fg, worst case | out, opaque | out, worst case |
|---|---|---|---|---|---|
| Dark | 6.84 | 4.78 | 11.01 | 6.20 | 4.34 |
| Insert Coin | 8.57 | 6.28 | 13.19 | 5.32 | 3.89 |
| Cryo | 7.22 | 5.22 | 12.03 | 6.31 | 4.57 |
| Sleigh Ride | 9.62 | 6.67 | 10.74 | 5.40 | 3.75 |

Main text and labels stay above 4.5:1 in every theme. The out colour drops to 3.75 at worst, which still passes for large text (3:1); it only appears on the power number and bar. The blur spreads any bright spot over the panel, so in practice the background behind a label is an average of the stage, not its brightest point.

## Performance

Measured in headless Chrome on this Mac with the GPU: 60 frames per second on both quality levels, at 1440 x 900, with the ride screen on top.

- High: reflections at half resolution, full bloom, pixel ratio up to 1.5.
- Low: no reflections, pixel ratio 0.75, lighter bloom.

The reflection renders the scene a second time, so it is the first thing to drop on a tablet. I have not measured on an iPad yet.

## Integration in the app

- `src/stage/engine.ts`: the loop, the smoothing and the flash limit. Pure functions for the smoothing and beat detection, so they can be tested with recorded level series.
- `src/stage/drivers/mic.ts`, `cadence.ts`, `simulated.ts`.
- `src/stage/scene.ts`: the Three.js scene, built once and disposed when stage mode turns off.
- `src/ui/components/StageBackdrop.tsx`: the canvas, mounted by `RideScreen` while stage mode is on. It loads `three` with a dynamic import, reads the palette from the computed tokens and again on `THEME_EVENT`.
- Stage mode CSS (panel translucency and rim light) in `tokens.css`, under `[data-stage="on"]`, so every theme gets it.
- Settings: `stage: { autoStart: boolean; driver: 'mic' | 'cadence' | 'simulated'; intensity: 'low' | 'medium' | 'high'; quality: 'high' | 'low'; reducedMotion: boolean }`, defaults off, mic, medium, high, false. A new section in Settings.
- Shortcut: `toggleStage` on `s`, which is free. A pill in the ride header shows the state and toggles it too.
- Permission: the browser asks for the mic the first time you switch stage mode on with the mic driver. The stream opens when the ride starts and closes on pause, on the summary screen and when stage mode is turned off.
- Privacy: the audio goes into the analyser only. Nothing is recorded, stored or sent.
- Spoken cues keep working. On an iPhone or iPad an open mic can move speech into call routing, which makes the cues quieter. To check on the device you ride with.

## Open points

- Home test. Open the prototype on the ride device, choose Microphone, start the music and the trainer and ride for ten minutes. The tempo readout under Levels should match the track (128 for house, 174 or 87 for drum and bass), and the drop counter should go up at the real drops and not in between. If the trainer hum triggers beats, the 40 Hz lower edge of the bass band moves up and the threshold goes up.
- iPad performance. The scene, the bloom and four blurred panels all cost GPU time on every frame. On a tablet I would start on Low and drop the panel blur (keep the 88 percent panel) if the frame rate falls under 50.
- Offline. The prototype loads Three.js from a CDN. In the app it is bundled, so stage mode works offline like the rest of the app.
- The crowd sits mostly behind the workout profile at 1440 x 900 and is dark against the floor. The crowd only picks up light when the moving heads sweep over it. A rim light from behind (a custom shader on the about 4,500 instances) would make the silhouettes read against the stage all the time; I left it for a next round.

## Compromises

- With the ride screen on, the stage mostly shows above the panels (the trusses, cubes and beams) and as glow through them. Readability wins. H shows the whole stage, which could become a full-screen view in recovery blocks later.
- Drum and bass detection may count the tempo as 87 instead of 174, because the kick often lands on every other beat. That does not change how the lights look, only the tempo readout.
- The drop rule (a kick after at least 2 s of silence in the bass) misses drops that keep the kick running through the build, and can fire after a long breakdown in a track that has no real drop. The energy curve still carries those tracks.
