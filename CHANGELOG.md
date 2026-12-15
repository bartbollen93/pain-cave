# Changelog

All notable changes to pain-cave are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version numbers follow [Semantic Versioning](https://semver.org/).

## Unreleased

## 1.7.0 (2026-12-15)

### Added

- Soft start: after Start, Resume or an automatic resume the trainer eases from half the ERG target to the full target over 10 seconds, so a hard interval does not hit at once after a break. The ERG chip reads "ERG easing in" meanwhile. Settings has a switch for it under During a ride.
- When your cadence stays under 50 rpm for 3 seconds in ERG, the trainer eases off to half the target and a banner asks you to spin up, so a tired moment does not lock up the pedals. At 70 rpm or more for 2 seconds it eases back in. Settings has a switch for it under During a ride.
- Auto-pause: in a workout, 5 seconds without pedalling pauses the ride and releases the load, and pedalling at 40 rpm or more for 2 seconds resumes it with a soft start. A pause you make yourself never resumes on its own. Settings has a switch for it under During a ride.
- On a phone or tablet the ride screen has its controls pinned to the bottom, so a ride needs no keyboard. In ERG you raise or lower the target and the session, in gears you shift one or three gears, and in a workout you skip a block and switch ERG on or off. More holds lap, riding position and fullscreen. A tap on the controls never pauses the ride.

### Changed

- Every theme shows the power zone ladder next to the power number: five columns that light up to your current zone, with a ZONE caption, in the theme's own zone colours. Before, only Insert Coin had it.
- The plus and minus buttons on the gear card moved into the controls at the bottom of the screen, which also show the current gear.

## 1.6.0 (2026-12-15)

### Added

- During a ride the mouse pointer hides after 5 seconds without mouse movement and comes back on any move, click or scroll. Settings has a switch for it and the number of seconds, from 2 to 60, under During a ride.
- A heart rate strap that drops during a ride, for example when you walk away during a pause, reconnects on its own: the app tries it every 5 seconds while it is gone. The pause popup also has a Reconnect heart rate button, or Connect heart rate in a ride without a strap, and while riding the red heart rate chip in the header reconnects it with a click.
- The cadence card shows the block's cadence range as a bar, like the power bar, with the range as a band and your cadence as a marker in its colour.
- An exported .fit names the activity after the ride and labels it Indoor fietsen, so Garmin Connect and Strava show the same tag as a ride recorded on a Dutch Garmin.

### Changed

- Elapsed and Left under the stats are large numbers with a small label, easier to read from the saddle.
- The heart rate chip in the header and the device list in the ride popup show when the strap is disconnected, instead of always saying connected.
- Heart rate and cadence each take a full row on the ride screen, with speed and distance side by side below them.
- The crank icon on the cadence card stands still.

## 1.5.0 (2026-12-02)

### Added

- Chrome and Edge can install the app. It then opens in its own window, with its own icon in the Dock and in Cmd-Tab, and keeps the rides you already have.
- The app also opens without internet, once it has been opened online. A new version downloads in the background and takes over the next time you start the app after closing every window of it, never during a ride.
- Settings has a save folder under Data. Pick a folder, for example in Documents or iCloud Drive, and after each ride the summary saves the .fit and a fresh backup there. When Chrome wants permission again, the summary shows a button to give it. Needs Chrome or Edge.
- The app asks the browser to protect its storage, so Chrome does not clear your rides when the disk runs full. Settings shows under Data whether it is protected.

### Changed

- A slash or another character a file system refuses in a workout name becomes a dash in the name of the .fit file.

## 1.4.0 (2026-12-02)

### Added

- The ride summary has a Strava and a Garmin button, in each brand's colours and logo. They open the Strava upload page and the Garmin Connect import page in a new tab, where you pick the .fit you downloaded.
- On a touch screen, a tap anywhere on the ride screen pauses the ride, like Space on a keyboard. Scrolling does not pause, and Resume in the popup carries on.
- The footer of the start screen shows the release date next to the version, taken from this changelog.
- On a touch screen the gear card has a minus and a plus button that shift to a lighter or heavier virtual gear, like the down and up arrow keys.
- During a ride the power panel shows W/kg next to the session average: the shown power divided by your weight from the profile, to one decimal. Without a weight on the profile it stays hidden.

### Changed

- The buttons at the bottom of the ride summary line up with the stat cards: Download .fit, Strava and Garmin in one row of three, Done across the full width below.
- Opening an activity shows it in a popup over the list, the same popup as a workout's details, instead of on a page of its own. It has the stats, the records and the intervals, the .fit download, the Strava and Garmin links, and closes with Close, the cross, Escape or a click beside it.
- In the workout popup, the block under the mouse lights up in the list and in the profile at the same time, with its tooltip above the profile. A block hovered in the profile scrolls its row into view.
- The profile opens in a popup over the start screen, from the badge or from Settings, instead of on a page of its own. A name or FTP changed there shows on the start screen once the popup closes.
- Settings opens in a popup over the start screen instead of on a page of its own, with the section list beside the sections on a wide screen. Closing it, also with Escape, saves a plan address that was still being typed. After a change such as an imported backup or deleted rides, the start screen reads its data again when the popup closes.
- The ride screen fits phones and tablets. On a phone the cards stack in one column, on a tablet the power panel runs across the top with the interval card and the stats side by side below it. Desktop is unchanged.
- On a phone, Settings, Profile and the welcome screen put each field under its label and explanation instead of squeezing the explanation into a narrow column.
- On a touch screen the ride screen no longer shows the keyboard shortcuts.

## 1.3.0 (2026-12-02)

### Added

- A cross at the top right of the workout details popup closes it.
- The workout details popup fades and grows in when it opens and fades out when it closes. With reduced motion set on the system, it opens and closes at once.

### Changed

- The start screen heading and the browser tab say Pain Cave instead of Trainer, the name the app has everywhere else.
- In the Cryo theme, cards are nearly square with the corner brackets on their corners, instead of brackets inside rounded corners that ran into the content.

### Fixed

- Asking to delete an activity no longer shifts the stats and the sparkline of that row: Delete keeps its place, hidden, while the question is open.

## 1.2.0 (2026-12-02)

### Changed

- The Simulated devices switch is available in the live version, so you can try the app without a trainer or in a browser without Web Bluetooth. Before, it only existed in development builds, although the 1.0.0 readme already described it.

## 1.1.0 (2026-12-02)

### Added

- The start screen footer shows the app version.
- Workout cards on the start screen light up on hover. A click on a card, or its Details button, opens a popup with the profile, the description and every block with its duration, target in watts and percent of FTP, and cadence range, with a Ride button.

### Changed

- Deleting an imported workout moved from its card to its details popup, so a card holds only Details and Ride.
- Without a training plan, the free ride is the first card among the workouts and this week is a compact strip at the top, instead of a large, mostly empty free ride card.

### Fixed

- A lone workout card on the start screen keeps its normal width instead of stretching across the whole page.

## 1.0.0 (2026-12-02)

The first release, and the first one published on GitHub Pages so friends can ride with nothing more than a link.

### Added

- Trainer control over Bluetooth FTMS, tested on the Zwift Hub One, with a heart rate strap next to it. The app reconnects the remembered trainer and strap after a page refresh.
- Simulated trainer and heart rate, switched on and off from the start screen header, to try the app without devices.
- ERG workouts with a margin bar, block progress, a warning before every block change and a three second countdown with a beep before the ride starts.
- Target and intensity adjustments during the ride, per block or for the whole workout.
- Free ride with ERG off, virtual gears, riding positions and a virtual speed from power, weight, bike type and position.
- `.zwo` import, including cadence targets, an example workout and a built-in 20 minute FTP test that measures and proposes a new FTP.
- An up next list of the coming blocks with their targets and durations.
- Heart rate shown in zones, cadence ranges, and a score per block for time in the power and cadence range.
- Ride summary with distance, average speed, scores and a `.fit` export with a lap per block and heart rate zone data.
- Start screen that leads with the next ride and this week, an activity overview, a rider profile with personal records, an FTP history and an activities screen.
- An optional training plan endpoint that shows the next planned ride on the start screen.
- Dark, Insert Coin, Cryo and Sleigh Ride themes, picked from a dropdown or with the T key.
- Keyboard shortcuts for every ride control, with bindings you can change in Settings.
- Settings, workouts and rides stored in the browser, with backup export and import.
- Automatic deployment to GitHub Pages on every push to `main`.

### Safety

- Pausing and disconnecting drop the trainer load first, and the app makes a best effort to release the load when the tab closes.
