export type MarginState = 'in-range' | 'near' | 'out'

export function marginState(watts: number, targetW: number, marginPct: number): MarginState {
  const band = targetW * (marginPct / 100)
  const off = Math.abs(watts - targetW)
  if (off <= band) return 'in-range'
  if (off <= band * 2) return 'near'
  return 'out'
}
