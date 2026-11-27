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

export const BUILTIN_WORKOUTS: Workout[] = [FTP_TEST_WORKOUT]

export function isBuiltin(id: string): boolean {
  return BUILTIN_WORKOUTS.some(w => w.id === id)
}
