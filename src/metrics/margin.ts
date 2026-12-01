export type MarginState = 'in-range' | 'near' | 'out'

export function marginState(watts: number, targetW: number, marginPct: number): MarginState {
  const band = targetW * (marginPct / 100)
  const off = Math.abs(watts - targetW)
  if (off <= band) return 'in-range'
  if (off <= band * 2) return 'near'
  return 'out'
}

// A cadence range is already a band, so near is a fixed distance outside it rather than a percentage.
export const CADENCE_NEAR_RPM = 5

// No cadence (not pedalling, or no reading) is out: the block asked for a cadence and did not get it.
export function cadenceState(rpm: number | null, low: number, high: number): MarginState {
  if (!rpm) return 'out'
  if (rpm >= low && rpm <= high) return 'in-range'
  if (rpm >= low - CADENCE_NEAR_RPM && rpm <= high + CADENCE_NEAR_RPM) return 'near'
  return 'out'
}
