# pain-cave

Smart trainer app for people who suffer voluntarily. ERG workouts, virtual gears, .fit export. Your data stays home, just like you.

Open the app at https://bartbollen93.github.io/pain-cave/

## Requirements

- Chrome or Edge on macOS, Windows, Linux or Android. The app talks to the trainer over Web Bluetooth, which Safari and every browser on iPhone and iPad lack.
- A smart trainer that speaks the Bluetooth fitness machine protocol (FTMS). The app was built and tested on a Zwift Hub One. Most current trainers from Wahoo, Tacx, Elite and Zwift support FTMS, but I have not tested them.
- Optionally a Bluetooth heart rate strap.

The trainer accepts one control connection at a time, so close Zwift, MyWhoosh or any other trainer app before you connect.

## Getting started

1. Open the link above in Chrome or Edge.
2. Set your FTP, weight and maximum heart rate in Settings. Workout targets are percentages of your FTP.
3. Connect the trainer and, if you have one, the heart rate strap from the start screen. Chrome shows a list of nearby devices to pick from.
4. Pick a workout, or import your own `.zwo` file, and start the ride.
5. After the ride, download the `.fit` file from the summary and upload it to Strava, Garmin Connect or intervals.icu.

To use it as an app, click the install icon at the right of Chrome's address bar, or choose Cast, save and share, then Install page as app. On a Mac it then sits in Launchpad and the Dock like any other app. After the first start it also opens without internet, and a new version takes over the next time you start it. In Settings, under Data, you can pick a save folder: after each ride the `.fit` and a backup are written there, so you can skip the download.

No trainer at hand? Switch on Simulated devices in the header of the start screen. A simulated trainer and heart rate strap then take the place of real ones, so you can try every screen, also in a browser without Web Bluetooth. Rides you do this way are saved like any other ride. Switch it off again before you ride your real trainer.

## Features

- ERG workouts block by block, with a margin bar that shows how close you ride to the target.
- ERG assists: a soft start after every pause, an easier load when your cadence drops under 50 rpm, and an auto-pause when you stop pedalling in a workout that resumes when you pedal again. Each has a switch in Settings.
- Free ride with ERG off and virtual gears, with a virtual speed based on power, rider weight, bike type and riding position.
- `.zwo` import, including cadence targets, and a built-in 20 minute FTP test that proposes your new FTP.
- An up next list of the coming blocks, a warning before every block change and a countdown beep.
- Heart rate in zones, cadence ranges, and a score per block for time in the power and cadence range.
- A ride summary with distance, average speed, scores and a `.fit` export with laps per block.
- A rider profile with personal records, an FTP history and an activities screen.
- Four themes: Dark, Insert Coin, Cryo and Sleigh Ride.
- Full keyboard control. Press `?` during a ride for the list.

## Keyboard shortcuts

| Key | ERG on | ERG off |
|---|---|---|
| Space | Pause or resume | Pause or resume |
| Up, Down | Target 5 W up or down for this block | One gear up or down |
| Shift + Up, Down | Whole workout 1 percent up or down | Three gears up or down |
| Right, Left | Next or previous block | Not used |
| E | Switch ERG off | Switch ERG on |
| A | Change riding position | Change riding position |
| L | Lap | Lap |
| F | Full screen | Full screen |
| T | Next theme | Next theme |
| ? | Shortcut list | Shortcut list |

You can change every binding in Settings.

## Your data

There are no accounts and no server. Settings, workouts and rides live in your browser's storage (IndexedDB) on your own computer. Clearing the site data in your browser deletes them, so export a backup from Settings now and then. The same backup moves your data to another computer or browser.

## Safety

Pausing or disconnecting always drops the trainer load first. When the tab closes or crashes, the app tries to release the load, but after that the trainer's own behaviour decides. Keep your feet ready to unclip, as with any trainer app.

## Development

```bash
npm install
npm run dev      # http://localhost:5173/pain-cave/
npm test
npm run lint
npm run build
```

Web Bluetooth also works on `localhost`, so the dev server can connect to a real trainer.

Every push to `main` runs the tests, builds the app and publishes it to GitHub Pages through `.github/workflows/deploy.yml`.

Design notes and build plans are in `docs/`. Changes per release are in `CHANGELOG.md`.
