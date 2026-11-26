import type { Block } from '../../workout/types'

// Fraction of FTP a block asks for; ramps use their midpoint, free blocks have none.
export function blockFraction(b: Block): number | null {
  if (b.kind === 'steady') return b.power
  if (b.kind === 'ramp') return (b.powerLow + b.powerHigh) / 2
  return null
}

// Bar height in percent of the profile; free blocks get a fixed low bar.
export function barHeight(fraction: number | null): number {
  return fraction === null ? 40 : Math.min(100, Math.max(15, (fraction / 1.3) * 100))
}
