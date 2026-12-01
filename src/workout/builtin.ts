import type { Workout } from './types'

export const FTP_TEST_WORKOUT: Workout = {
  id: 'builtin-ftp-test',
  name: 'FTP test (20 min)',
  description: 'Warm up, two openers, then 20 minutes as hard as you can hold. Your FTP is 95 % of that average.',
  blocks: [
    { kind: 'ramp', durationSec: 300, powerLow: 0.3, powerHigh: 0.7 },
    { kind: 'steady', durationSec: 20, power: 0.8 },
    { kind: 'steady', durationSec: 20, power: 1.0 },
    { kind: 'steady', durationSec: 20, power: 1.2 },
    { kind: 'steady', durationSec: 180, power: 0.5 },
    { kind: 'steady', durationSec: 180, power: 1.1 },
    { kind: 'steady', durationSec: 120, power: 1.2 },
    { kind: 'steady', durationSec: 360, power: 0.5 },
    { kind: 'free', durationSec: 1200, ftpTest: true },
    { kind: 'ramp', durationSec: 300, powerLow: 0.5, powerHigh: 0.3 },
  ],
  totalSec: 2700,
}

// A short, easy ride to check the app against a trainer: ERG holds a target, follows a step up and down and a ramp,
// lets go for the virtual gears in the free block, and the ride saves and exports. Short blocks bring the countdown
// beeps and the up next list round quickly.
export const TEST_RIDE_WORKOUT: Workout = {
  id: 'builtin-test-ride',
  name: 'Test ride',
  description: 'Under five easy minutes to check that ERG, the virtual gears, saving and the .fit export work with your trainer.',
  blocks: [
    { kind: 'steady', durationSec: 60, power: 0.5 },
    { kind: 'steady', durationSec: 30, power: 0.75 },
    { kind: 'steady', durationSec: 30, power: 0.5 },
    { kind: 'ramp', durationSec: 60, powerLow: 0.5, powerHigh: 0.9 },
    { kind: 'free', durationSec: 60 },
    { kind: 'steady', durationSec: 30, power: 0.4 },
  ],
  totalSec: 270,
}

// The test ride is a development tool, so production builds leave it out.
export const BUILTIN_WORKOUTS: Workout[] = import.meta.env.DEV ? [FTP_TEST_WORKOUT, TEST_RIDE_WORKOUT] : [FTP_TEST_WORKOUT]

export function isBuiltin(id: string): boolean {
  return BUILTIN_WORKOUTS.some(w => w.id === id)
}
