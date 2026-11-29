# Rider profile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the one rider of an install a name, a first-start welcome, a greeting with an initials badge on home, and a profile screen.

**Architecture:** Two new fields on the existing `Settings` record, no database migration. Pure helpers for greeting and initials. The Settings form components move to a shared module so a new Profile screen and a Welcome screen use the same rows. App loads the settings once and shows the Welcome screen until `welcomed` is true.

**Tech Stack:** React 19, Vite, Tailwind v4, IndexedDB via idb, vitest and testing-library.

**Spec:** docs/specs/2026-11-27-rider-profile-design.md

## Global Constraints

- No raw colours outside theme CSS (no-raw-colours.test); every button carries a shared kind from buttons.ts (buttons.test).
- Run tests with `npx vitest run --exclude '.claude/**'`; also `npx tsc -b` and `npx oxlint` must be clean.
- No commits unless the user asks.
- Copy: "Good morning" before 12:00, "Good afternoon" before 18:00, otherwise "Good evening"; ", Name" appended when a name is set.

## Review Focus

- A name of only spaces counts as no name: no ", " in the greeting and the person icon on the badge.
- A one-word name gives one initial; "anne marie de vries" gives "AV" (first and last word, upper case).
- An existing install (record without `welcomed`) sees the welcome once with its saved FTP, weight and max HR filled in.
- Changing max HR on Welcome or Profile moves the zones only when zones are based on max HR, as Settings does today.
- "I don't know yet" keeps the current FTP even if the FTP field was edited before ticking it.

---

### Task 1: Profile fields and helpers

**Files:**
- Modify: `src/storage/settings.ts` (type, DEFAULT_SETTINGS)
- Create: `src/profile/rider.ts`, `src/profile/rider.test.ts`

**Interfaces:**
- Produces: `Settings.name: string` (default `''`), `Settings.welcomed: boolean` (default `false`); `greeting(name: string, now: Date): string`; `initials(name: string): string` (empty string for no name); `withMaxHr(s: Settings, maxHr: number): Partial<Settings>` returning `{ maxHr, hrZones? }` by the Settings rule.

- [ ] Step 1: Tests: `greeting('Sam', new Date(2026,10,27,9))` is `Good morning, Sam`; hour 12 gives `Good afternoon, Sam`; hour 18 gives `Good evening, Sam`; `greeting('  ', ...)` at hour 9 is `Good morning`. `initials('sam')` is `S`, `initials('anne marie de vries')` is `AV`, `initials('  ')` is `''`. `mergeSettings({ ftp: 250 })` has `name: ''` and `welcomed: false`. `withMaxHr` with `hrZones.kind 'max'` returns zones `{ kind:'max', maxHr }`, with `'threshold'` returns only `{ maxHr }`.
- [ ] Step 2: Run, expect FAIL (module missing).
- [ ] Step 3: Implement; Settings' max HR field uses `withMaxHr`.
- [ ] Step 4: Run, expect PASS.

### Task 2: Shared fields, Profile screen and route

**Files:**
- Create: `src/ui/components/settingsFields.tsx` (Section, RowText, Row, ReadOnly, Select, Toggle, NumberField, UrlField, TextField, and the ROW/field/FOCUS/button constants, moved from SettingsScreen)
- Create: `src/ui/screens/ProfileScreen.tsx`, `src/ui/screens/ProfileScreen.test.tsx`
- Modify: `src/ui/screens/SettingsScreen.tsx` (Rider section out, a "Profile" pointer at the top, prop `onProfile`), `SettingsScreen.test.tsx`, `src/App.tsx` (route `{ name: 'profile' }`)

**Interfaces:**
- Consumes: Task 1.
- Produces: `TextField({ label, hint?, value, onCommit: (v: string) => void })` saving trimmed text on blur or Enter; `ProfileScreen({ onBack })`; `SettingsScreen({ onBack, onProfile })`.

- [ ] Step 1: Tests: Profile shows heading `Profile` and fields Name, FTP, Weight, Max heart rate; typing a name and blurring saves it (`loadSettings().name`); FTP 250 saves; the `Home` button calls onBack. Settings has no `Rider` heading and its `Profile` button calls onProfile; existing FTP and max HR tests move to the Profile test.
- [ ] Step 2: Run, expect FAIL.
- [ ] Step 3: Move the components, build the screen, wire the route (Settings' Profile button and home badge both go to it; back goes home).
- [ ] Step 4: Run all tests, tsc and oxlint; expect PASS.

### Task 3: Welcome screen and the first-start gate

**Files:**
- Create: `src/ui/screens/WelcomeScreen.tsx`, `src/ui/screens/WelcomeScreen.test.tsx`
- Modify: `src/App.tsx`, `src/App.test.tsx`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces: `WelcomeScreen({ settings: Settings, onDone: (next: Settings) => void })`. It saves before calling onDone.

- [ ] Step 1: Tests: with empty storage App shows heading `Welcome to the pain cave` and no `Trainer`; filling Name `Sam`, FTP `210`, then `Let's ride` lands on home and stores `{ name:'Sam', ftp:210, welcomed:true }`; `Skip` stores only `welcomed: true` and keeps FTP 236; ticking `I don't know yet` after typing 300 stores FTP 236 and shows the hint about the FTP test; a reload after either never shows the welcome again. Existing App tests seed `saveSettings({ ...DEFAULT_SETTINGS, welcomed: true })` in beforeEach and use findByText for the first screen.
- [ ] Step 2: Run, expect FAIL.
- [ ] Step 3: App loads settings once (render nothing while loading), shows Welcome while `welcomed` is false, then the screens.
- [ ] Step 4: Run all tests, tsc and oxlint; expect PASS.

### Task 4: Greeting and badge on home

**Files:**
- Modify: `src/ui/screens/StartScreen.tsx` (header, prop `onProfile`), `src/ui/screens/StartScreen.test.tsx`, `src/App.tsx`

**Interfaces:**
- Consumes: `greeting`, `initials` from Task 1; profile route from Task 2.

- [ ] Step 1: Tests: with name `Sam Bike` the header shows the greeting text for the current hour ending in `, Sam Bike` and a button `Profile` with text `SB`; with no name the badge has no text but an svg icon; clicking it calls onProfile.
- [ ] Step 2: Run, expect FAIL.
- [ ] Step 3: Badge left of the title (round, accent tinted with color-mix, theme tokens only, a `btn` kind), greeting in muted text above the h1; the h1 keeps `data-part="app-title"` and the text `Trainer`.
- [ ] Step 4: Run all tests, tsc and oxlint, and take a screenshot of home and welcome against the dev server; expect PASS.
