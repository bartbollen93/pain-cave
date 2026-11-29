# Rider profile

## Intent

The app should feel like it belongs to the person on the bike. There is one rider per install. A friend who installs the app today starts with the author's own numbers (FTP 236 W, max HR 192 bpm) and has to find the Settings page to fix them, so zones and targets are wrong on the first ride.

## Goals

- A first start asks for the rider's name, FTP, weight and max heart rate, and can be skipped.
- The home screen greets the rider by name and shows a badge with their initials that opens the profile.
- A profile screen holds name, FTP, weight and max heart rate. Settings keeps everything else.

Non-goals: several riders on one install, photo upload, changing the default numbers.

## Approaches

1. Profile fields in the existing settings record (picked). A `name` and a `welcomed` flag join `Settings`. `mergeSettings` fills them for older records, so there is no database migration, and backup and restore carry them as they are.
2. A separate profile store in IndexedDB (database version 2). Only pays off with several riders, which is a non-goal.

## Design

Storage: `Settings` gets `name: string` (default empty) and `welcomed: boolean` (default false). An existing install has no `welcomed`, so its rider sees the welcome once, with their saved values filled in.

Welcome: App loads the settings once before the first screen. When `welcomed` is false it shows the welcome screen: name, FTP with "I don't know yet" (keeps the current FTP and points to the FTP test on the home screen), weight and max HR, prefilled from the settings. "Let's ride" saves the values and `welcomed: true`; "Skip" saves only `welcomed: true`. Max HR follows the Settings rule: with zones based on max HR, the zones move with it.

Home: the header shows a round badge with the rider's initials (first letter of the first and last word of the name, a person icon when there is no name), labelled "Profile", and a greeting by time of day above the app title: "Good morning" before 12:00, "Good afternoon" before 18:00, otherwise "Good evening", followed by ", Name" when there is a name.

Profile screen: a new route with the Home back button, the name field and the three numbers, built from the same row and field components as Settings, which move to a shared module. The Rider section leaves Settings; Settings shows one line at the top that points to the profile.

## Left to the builder

Exact copy on the welcome screen, field order and the badge colour (accent based, theme tokens only).
