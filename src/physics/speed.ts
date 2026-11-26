export type { BikeType, Position } from './bikes'
export { BIKE_PRESETS } from './bikes'

export type RiderParams = { riderKg: number; bikeKg: number; cda: number }

const EFFICIENCY = 0.97
const CRR = 0.004
const G = 9.81
const RHO = 1.225

function resistance(v: number, p: RiderParams): { rolling: number; aero: number } {
  const mass = p.riderKg + p.bikeKg
  return {
    rolling: CRR * mass * G,
    aero: 0.5 * RHO * p.cda * v * v,
  }
}

/** Power at the pedals (W) needed to hold speed v (m/s) on the flat. */
export function powerForSpeed(speedMs: number, p: RiderParams): number {
  const { rolling, aero } = resistance(speedMs, p)
  return ((rolling + aero) * speedMs) / EFFICIENCY
}

/** Steady-state flat-road speed (m/s) for a given power. */
export function steadySpeed(powerW: number, p: RiderParams): number {
  if (powerW <= 0) return 0
  let lo = 0
  let hi = 30
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (powerForSpeed(mid, p) < powerW) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Advance speed by dtSec with Euler integration, including momentum. */
export function stepSpeed(speedMs: number, powerW: number, dtSec: number, p: RiderParams): number {
  const { rolling, aero } = resistance(speedMs, p)
  const drive = (powerW * EFFICIENCY) / Math.max(speedMs, 0.5)
  const accel = (drive - rolling - aero) / (p.riderKg + p.bikeKg)
  return Math.max(0, speedMs + accel * dtSec)
}
