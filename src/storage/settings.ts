import { BIKE_PRESETS, type BikeType, type Position } from '../physics/bikes'
import type { HrZoneBasis } from '../metrics/zones'
import { getDb } from './db'
import { normalizeTheme, type ThemeName } from '../theme/names'

export type Binding = { key: string; shift?: boolean }
export type Action = 'togglePause' | 'up' | 'down' | 'bigUp' | 'bigDown' | 'nextBlock' | 'prevBlock'
  | 'toggleErg' | 'cyclePosition' | 'lap' | 'fullscreen' | 'help' | 'cycleTheme'
export type Settings = {
  ftp: number; riderKg: number | null; maxHr: number
  bikeType: BikeType; bikeKg: number; cda: Record<Position, number | null>
  powerWindowSec: 1 | 3 | 10; marginPct: number; targetStepW: number; sessionStepPct: number
  keepAwake: boolean; blockSound: boolean; spokenCues: boolean; planUrl: string; hrZones: HrZoneBasis; startGear: number
  shortcuts: Record<Action, Binding>; theme: ThemeName
  devices: { trainerId?: string; hrId?: string }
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
  spokenCues: false,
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
}

export function mergeSettings(saved: Partial<Settings> | undefined): Settings {
  const d = DEFAULT_SETTINGS
  const s = saved ?? {}
  return {
    ...d,
    ...s,
    theme: normalizeTheme(s.theme),
    cda: { ...d.cda, ...s.cda },
    shortcuts: { ...d.shortcuts, ...s.shortcuts },
    devices: { ...d.devices, ...s.devices },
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
