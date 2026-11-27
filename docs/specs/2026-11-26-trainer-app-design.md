# Trainer app design

Date: 26 November 2026. Status: approved by Bart on 26 November 2026. This document lives in workdesk until the app has its own repository, then it moves there.

## Intent

Bart stopped using Join and wants to ride his structured indoor bike sessions in an app of his own instead of Join or Zwift. The app controls his Zwift Hub One (with Zwift Cog, so no physical gears) and rides the session block by block. It is a separate app, not part of workdesk, because he wants to use it on its own and later share it with friends. A virtual road is not needed now but may come later.

Success: on a Thursday evening Bart opens the app, connects the trainer and heart rate strap, picks the session, and rides it from start to finish with the keyboard only. The ride ends up in Strava, so the training history and coach review in workdesk pick it up.

## Goals

- Ride structured sessions in ERG mode on a smart trainer that speaks the Bluetooth fitness machine protocol (FTMS), starting with the Zwift Hub One.
- Free riding with ERG off, using virtual gears.
- Full control from the keyboard.
- Import sessions as `.zwo` files.
- Save each ride and export it as a `.fit` file for Strava.
- Usable by friends with nothing more than a link and Chrome or Edge.

## Non-goals for the first version

- A virtual road or 3D world (the design leaves room for it, see Structure).
- Accounts, a server, sharing rides between users, group rides.
- iPad, iPhone and Safari (Safari has no Web Bluetooth).
- ANT+ devices, power meters on the bike, trainers without FTMS.
- A workout editor in the app.
- Automatic Strava upload.

## Anti-goals

- The trainer staying on high resistance after a pause, a disconnect or a closed tab. Pausing and disconnecting always drop the load first. A closed or crashed tab cannot be guaranteed to send anything: the app makes a best effort on unload, and after that the trainer's own behaviour on a lost connection decides. Spike 3 checks what the Hub One does. (My call: this is acceptable, because Zwift and every other app have the same limit.)
- Losing a ride halfway because the tab reloaded or Bluetooth dropped. Ride data is saved while riding, and the session resumes where it was after one click to reconnect the devices (Chrome does not allow a silent reconnect).
- Anything a friend has to sign up for.

## Constraints

- Web Bluetooth runs only in Chromium browsers (Chrome, Edge) on macOS, Windows and Android, over https or on localhost.
- The trainer accepts one Bluetooth control connection at a time, so Zwift or MyWhoosh must be closed.
- Browsers throttle timers in background tabs. The session clock runs on timestamps, not on counting ticks, and the screen is kept awake with the Wake Lock API.
- Bart's FTP is 236 W. Each user sets their own FTP; `.zwo` targets are percentages of FTP.

## Approaches considered

1. A ride page inside workdesk. It would reuse the plan and history directly. Rejected by Bart: he wants the app separate and shareable.
2. A native macOS app (SwiftUI and CoreBluetooth). It has the most robust Bluetooth and easier access to the Zwift Click. Rejected because sharing needs a paid Apple developer account for notarisation, works only for friends with a Mac, and every update is a new download.
3. A separate static web app (chosen). One link for friends, instant updates, no install. The cost: Chrome or Edge only, and reading Zwift Click buttons from a browser is unproven.

## Decisions made with Bart

- A separate web app, shareable with friends later.
- No virtual road now, but possibly later.
- Keyboard shortcuts for every control during a ride.
- Virtual gears, active only when ERG is off.
- Sessions come in as `.zwo` files; an editor may come later. (My proposal, not contradicted.)
- Bart rides with the Mac and the keyboard within reach. The keyboard is the main input; the Zwift Click is a nice-to-have.
- Ride screen direction A (big numbers).
- No deadline: everything ships as one release.

## Shortcuts

| Key | ERG on | ERG off |
|---|---|---|
| Space | Pause or resume, load drops while paused | Same |
| Up / Down | Target plus or minus 5 W for the current block | Shift one gear up or down |
| Shift + Up / Down | Whole session plus or minus 1 percent | Shift three gears |
| Right / Left | Next or previous block | Not used |
| E | Switch ERG off | Switch ERG on |
| A | Switch riding position (hoods, drops, aero bars) | Same |
| L | Lap | Lap |
| F | Full screen | Full screen |
| ? | Shortcut list | Shortcut list |

## Screens

Design proposals: https://claude.ai/artifact/1jxMuojS3TW43bvXhhjBdi (private until shared).

- Start screen: devices (trainer, heart rate, shifters), workout list with a mini profile per session, `.zwo` import, FTP and settings, free ride.
- Ride screen: direction A. Power in large digits, averaged as set in Settings and labelled with that window ("Power, 3 s average"), a margin bar under the power number (asked for by Bart: a band of the target plus or minus the margin from Settings, default 5 percent, with a marker for the current power; the marker and label are green inside the band, amber just outside, red more than twice the margin away), block time left, cadence, speed and distance (asked for by Bart; in ERG mode the speed is a virtual flat-road speed computed from power and rider weight, the same physics as free ride), and heart rate in a block coloured by its zone with the zone label (Z1 to Z5) in it (asked for by Bart), plus the workout profile with a progress marker below, and a shortcut hint bar. (B and C were considered and dropped.)
- Block change warning (asked for by Bart): in the last 3 seconds of a block the power panel pulses once per second (three pulses in total) in the zone colour of the next block (blue when it gets easier, yellow or orange when it gets harder), and a label in the panel names the next block with a countdown ("Easy 140 W in 2"). With the system setting for reduced motion on, the panel shows the colour steadily instead of pulsing.
- Free ride: the ride screen with ERG off, the same zone-coloured heart rate block, a gear indicator (gear 12 of 24, virtual 34 x 17) and virtual speed.
- Settings (asked for by Bart; the contents are my proposal): rider (FTP, weight, max heart rate), bike (asked for by Bart: bike type, bike weight default 9 kg, and a CdA per riding position filled in from the type and editable; see Virtual speed), during a ride (power display averaged over 1, 3 or 10 seconds with 3 as the default, power margin plus or minus 5 percent, target step 5 W, session step 1 percent, metric units, keep screen awake), heart rate zones (five zones based on max heart rate, threshold heart rate or custom boundaries; with max 192 the defaults are Z1 under 115, Z2 115 to 134, Z3 135 to 153, Z4 154 to 172, Z5 173 and up), virtual gears (24 gears from 34 x 34 to 50 x 11, start gear 12), remembered devices with Forget, shortcuts that can be rebound with a reset to defaults, and data (export and import a backup file, delete all rides). Saved automatically in the browser.
- After the ride: summary (time, average and normalised power, heart rate) with `.fit` export, plus the FTP test result after an FTP test (see FTP test).

## Virtual speed

Speed and distance in both ERG and free ride come from a flat-road model without wind: power times drivetrain efficiency (97 percent) equals speed times the sum of rolling resistance (0.004 times total weight times 9.81) and air resistance (0.5 times 1.225 times CdA times speed squared). Total weight is rider plus bike. The app solves this for speed every second; in free ride it also carries momentum, so speed does not jump with short surges. Distance is speed summed over time. On the flat, weight barely changes speed; CdA decides it.

CdA presets per bike type, in m², rough estimates from typical values (the rider makes up most of the drag, so the bike model alone cannot give an exact number):

| Bike type | Hoods or base bar | Drops | Aero bars |
|---|---|---|---|
| Road bike | 0.32 | 0.29 | none |
| Road bike with clip-ons | 0.32 | 0.29 | 0.26 |
| Gravel or cyclocross | 0.36 | 0.32 | none |
| Triathlon or time trial | 0.30 | none | 0.23 |

The rider picks the position during a ride with A; the ride screen shows the current position next to the speed.

## FTP test

Added on 26 November 2026 at Bart's request. The app ships a built-in 45 minute FTP test, "FTP test (20 min)", modelled on the structure of the shorter Zwift FTP test. It sits at the top of the workout list on the start screen and cannot be deleted.

The workout is a 5 minute ramp from 30 to 70 percent, openers of 20 seconds at 80, 100 and 120 percent, 3 minutes at 50 percent, 3 minutes at 110 percent, 2 minutes at 120 percent, 6 minutes at 50 percent, the 20 minute test as a free block, and a 5 minute ramp down from 50 to 30 percent. The test block always runs on virtual gears, whatever the ERG toggle says.

During the test the ride screen shows the running average power of the test block. Only ridden seconds with power count, so a pause does not dilute the average, and the counted power survives a reload or a trainer reconnect. The measured FTP is 95 percent of the 20 minute average, rounded to whole watts. The test counts as complete when at least 1140 seconds (95 percent of the block) were counted, and only the latest attempt in a ride is measured.

After the ride the summary opens a dialog with the measured FTP and an option to save it to Settings; a failed save leaves the dialog usable. An incomplete test gets a dialog that says so and offers no FTP, and a ride that ends before the test block starts gets no dialog. A past ride shows the result as a stat card instead of the dialog.

## Structure

- Static single page app: Vite, React and TypeScript. No server.
- Styling with Tailwind CSS (asked for by Bart), built for themes from the start because Bart wants to add themes later. Every colour is a semantic token defined once as a CSS variable in the Tailwind theme: surfaces (`bg`, `panel`, `panel-raised`), text (`fg`, `muted`), `accent`, `border`, the power margin states (`in-range`, `near`, `out`), and `zone-1` to `zone-5` (used for both the workout profile and the heart rate block). Components only use these tokens (`bg-panel`, `text-muted`, `bg-zone-3`), never a raw colour or a Tailwind palette colour. A theme is a set of values for those variables under `[data-theme="<name>"]` on the root element. The first version ships one theme, the dark look from the mockups, and keeps the theme choice in settings storage so a theme picker in Settings is only a small addition later. The pulse and the margin bar take their colours from the same tokens.
- Devices layer: a small module per device type (FTMS trainer, heart rate, shifters) behind one interface that emits power, cadence, speed and heart rate, and accepts target power or resistance. The ride logic never talks to Bluetooth directly, so a simulated trainer can stand in for tests and development without a bike.
- Session engine: pure TypeScript that turns a parsed `.zwo` into blocks and, given the time, returns the current block, target and time left. Pause, skip and the percentage offset live here. Fully unit tested.
- Virtual gears: a gear table (for example 24 gears) and a function from cadence and gear to a target load for the trainer.
- Storage: IndexedDB in the browser for settings, imported workouts and rides, with one-second samples written while riding.
- Export: `.fit` activity file with power, cadence, heart rate and laps.
- Room for a virtual road later: the ride screen is a layout with panels, so a 3D view can take the place of the profile panel without touching the engine.

## Open risks, settled by a spike before the build

1. Virtual gears on the Hub One. Two ways to compare on the real trainer: send a target power computed from a flat-road physics model at the virtual speed (cadence times gear ratio), or use the FTMS simulation mode and shift by adjusting the simulated grade. The spike decides which one feels like real shifting.
2. Zwift Click and Zwift Play from a browser. They use Zwift's own Bluetooth protocol, which open source projects have reverse engineered. The spike checks whether Chrome can connect and read the buttons. If not, shifting is keyboard only in the first version.
3. Basic ERG control: request control, set target power, read indoor bike data, and drop the load on disconnect.

## Left to the builder

- App name, colours and type beyond the chosen ride screen direction.
- Gear table values and the physics constants.
- Library choices for `.zwo` parsing and `.fit` writing.
- Hosting for friends (any static host with https). The first version runs on localhost.

## Related work in workdesk, separate from this app

The Thursday sessions in `data/training/maastriathlon-2027-07-04.json` exist only as text. To ride them in the app they need structured steps and a `.zwo` export. That is a small workdesk change, planned on its own.
