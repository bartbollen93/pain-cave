export type ZoneNumber = 1 | 2 | 3 | 4 | 5

export type HrZoneBasis =
  | { kind: 'max'; maxHr: number }
  | { kind: 'threshold'; lthr: number }
  | { kind: 'custom'; upper: [number, number, number, number] }

type Uppers = [number, number, number, number]

// Inclusive upper bound of Z1..Z4.
export function hrZoneUppers(b: HrZoneBasis): Uppers {
  switch (b.kind) {
    case 'max':
      return [
        Math.floor(0.6 * b.maxHr) - 1,
        Math.floor(0.7 * b.maxHr),
        Math.floor(0.8 * b.maxHr),
        Math.floor(0.9 * b.maxHr),
      ]
    case 'threshold':
      return [
        Math.floor(0.8 * b.lthr),
        Math.floor(0.89 * b.lthr),
        Math.floor(0.93 * b.lthr),
        Math.floor(0.99 * b.lthr),
      ]
    case 'custom':
      return b.upper
  }
}

export function hrZone(bpm: number, uppers: Uppers): ZoneNumber {
  if (bpm <= uppers[0]) return 1
  if (bpm <= uppers[1]) return 2
  if (bpm <= uppers[2]) return 3
  if (bpm <= uppers[3]) return 4
  return 5
}

// Where bpm sits in its zone: 0 at the bottom, 1 at the top. Z1 and Z5 have an open end, so they get the width of
// the zone next to them.
export function hrZoneFill(bpm: number, uppers: Uppers): number {
  const zone = hrZone(bpm, uppers)
  const lo = zone === 1 ? 2 * uppers[0] - uppers[1] : uppers[zone - 2]
  const hi = zone === 5 ? 2 * uppers[3] - uppers[2] : uppers[zone - 1]
  return Math.min(1, Math.max(0, (bpm - lo) / (hi - lo)))
}

export function powerZone(fractionOfFtp: number): ZoneNumber {
  if (fractionOfFtp <= 0.55) return 1
  if (fractionOfFtp <= 0.75) return 2
  if (fractionOfFtp <= 0.9) return 3
  if (fractionOfFtp <= 1.05) return 4
  return 5
}
