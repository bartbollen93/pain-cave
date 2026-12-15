import { BIKE_PRESETS, type BikeType, type Position } from '../physics/bikes'
import type { HrZoneBasis } from '../metrics/zones'
import { getDb } from './db'
import { normalizeTheme, type ThemeName } from '../theme/names'

// One FTP change: when, the new value, and whether an FTP test gave it or the rider typed it.
export type FtpEntry = { at: number; ftpW: number; source: 'test' | 'manual' }
export type Binding = { key: string; shift?: boolean }
export type Action = 'togglePause' | 'up' | 'down' | 'bigUp' | 'bigDown' | 'nextBlock' | 'prevBlock'
  | 'toggleErg' | 'cyclePosition' | 'lap' | 'fullscreen' | 'help' | 'cycleTheme'
export type Settings = {
  ftp: number; riderKg: number | null; maxHr: number
  bikeType: BikeType; bikeKg: number; cda: Record<Position, number | null>
  powerWindowSec: 1 | 3 | 10; marginPct: number; targetStepW: number; sessionStepPct: number
  keepAwake: boolean; blockSound: boolean; planUrl: string;
  // Hide the mouse pointer on the ride screen after hideCursorSec seconds without mouse movement.
  hideCursor: boolean; hideCursorSec: number;
  // Ease the trainer back to the ERG target over 10 seconds after every resume.
  softStart: boolean;
  // Ease the trainer off to half the ERG target when the cadence stays under 50 rpm.
  ergBailout: boolean;
  // Pause a workout when the rider stops pedalling in an ERG block, and resume it when they pedal again.
  autoPause: boolean; hrZones: HrZoneBasis; startGear: number
  shortcuts: Record<Action, Binding>; theme: ThemeName
  devices: { trainerId?: string; hrId?: string }
  // The rider's name, empty until they give one, and whether they went through the first-start welcome.
  name: string; welcomed: boolean
  // Every FTP change, oldest first, at most one per day.
  ftpHistory: FtpEntry[]
  // The simulated trainer and heart rate stand in for real devices (development builds only).
  simulateDevices: boolean
}

export function cdaForBike(bike: BikeType): Record<Position, number | null> {
  const p = BIKE_PRESETS[bike]
  return { hoods: p.hoods ?? null, drops: p.drops ?? null, aero: p.aero ?? null }
}

export const DEFAULT_SETTINGS: Settings = {
  ftp: 236,
  riderKg: null,
  maxHr: 192,
  bikeType: 'road-clipons',
  bikeKg: 9,
  cda: cdaForBike('road-clipons'),
  powerWindowSec: 3,
  marginPct: 5,
  targetStepW: 5,
  sessionStepPct: 1,
  keepAwake: true,
  blockSound: true,
  hideCursor: true,
  hideCursorSec: 5,
  softStart: true,
  ergBailout: true,
  autoPause: true,
  // The workdesk training plan endpoint, for example http://localhost:3000/api/training/ride. Empty: no plan card.
  planUrl: '',
  hrZones: { kind: 'max', maxHr: 192 },
  startGear: 12,
  shortcuts: {
    togglePause: { key: ' ' },
    up: { key: 'ArrowUp', shift: false },
    down: { key: 'ArrowDown', shift: false },
    bigUp: { key: 'ArrowUp', shift: true },
    bigDown: { key: 'ArrowDown', shift: true },
    nextBlock: { key: 'ArrowRight' },
    prevBlock: { key: 'ArrowLeft' },
    toggleErg: { key: 'e' },
    cyclePosition: { key: 'a' },
    lap: { key: 'l' },
    fullscreen: { key: 'f' },
    help: { key: '?' },
    cycleTheme: { key: 't' },
  },
  theme: 'dark',
  devices: {},
  name: '',
  welcomed: false,
  ftpHistory: [],
  simulateDevices: false,
}

// The seconds a rider can pick before the pointer hides.
export const HIDE_CURSOR_SEC_RANGE = [2, 60] as const

function validHideCursorSec(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= HIDE_CURSOR_SEC_RANGE[0] && v <= HIDE_CURSOR_SEC_RANGE[1]
}

export function mergeSettings(saved: Partial<Settings> | undefined): Settings {
  const d = DEFAULT_SETTINGS
  // Spoken cues were removed; older records still carry the flag.
  const { spokenCues: _gone, ...s } = (saved ?? {}) as Partial<Settings> & { spokenCues?: unknown }
  return {
    ...d,
    ...s,
    theme: normalizeTheme(s.theme),
    cda: { ...d.cda, ...s.cda },
    shortcuts: { ...d.shortcuts, ...s.shortcuts },
    devices: { ...d.devices, ...s.devices },
    ftpHistory: Array.isArray(s.ftpHistory) ? s.ftpHistory : [],
    hideCursorSec: validHideCursorSec(s.hideCursorSec) ? s.hideCursorSec : d.hideCursorSec,
  }
}

export async function loadSettings(): Promise<Settings> {
  const db = await getDb()
  return mergeSettings(await db.get('settings', 'settings'))
}

export async function saveSettings(s: Settings): Promise<void> {
  const db = await getDb()
  await db.put('settings', s, 'settings')
}
