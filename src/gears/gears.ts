import { powerForSpeed, type RiderParams } from '../physics/speed'
import { GEAR_METHOD, GRADE_STEP_PERCENT, type GearMethod } from './config'

export type Gear = { index: number; ratio: number; label: string }

export type TrainerCommand =
  | { kind: 'power'; watts: number }
  | { kind: 'simulation'; gradePercent: number; crr: number; cw: number }

const WHEEL_M = 2.105
const GEAR_COUNT = 24
const MAX_RATIO = 50 / 11
const MAX_WATTS = 1000
const MAX_CADENCE = 150
const MIN_GRADE = -10
const MAX_GRADE = 20

export const START_GEAR = 12

function makeGear(index: number): Gear {
  const ratio = Math.pow(MAX_RATIO, (index - 1) / (GEAR_COUNT - 1))
  const chainring = 34 / ratio >= 14 ? 34 : 50
  const cog = Math.round(chainring / ratio)
  return { index, ratio, label: `${chainring} x ${cog}` }
}

export const GEARS: Gear[] = Array.from({ length: GEAR_COUNT }, (_, i) => makeGear(i + 1))

/** Virtual speed in m/s for a gear and cadence. */
export function virtualSpeed(gear: Gear, cadenceRpm: number): number {
  return (cadenceRpm / 60) * gear.ratio * WHEEL_M
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function gearCommand(
  gear: Gear,
  cadenceRpm: number,
  rider: RiderParams,
  method: GearMethod = GEAR_METHOD,
  gradeStepPercent: number = GRADE_STEP_PERCENT,
): TrainerCommand {
  if (method === 'grade') {
    return {
      kind: 'simulation',
      gradePercent: clamp((gear.index - START_GEAR) * gradeStepPercent, MIN_GRADE, MAX_GRADE),
      crr: 0.004,
      cw: 0.51,
    }
  }
  const cadence = clamp(cadenceRpm, 0, MAX_CADENCE)
  const watts = Math.round(powerForSpeed(virtualSpeed(gear, cadence), rider))
  return { kind: 'power', watts: clamp(watts, 0, MAX_WATTS) }
}
