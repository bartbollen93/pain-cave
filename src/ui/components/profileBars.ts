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

// m:ss, or h:mm:ss from one hour.
export function clockText(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

// Hover and focus text for one block of the profile.
export function blockLabel(b: Block, ftp: number): string {
  const dur = clockText(b.durationSec)
  if (b.kind === 'free') return `${dur} free ride`
  if (b.kind === 'ramp') return `${dur}, ${Math.round(b.powerLow * ftp)} to ${Math.round(b.powerHigh * ftp)} W`
  return `${dur} at ${Math.round(b.power * ftp)} W (${Math.round(b.power * 100)}%)`
}
