import type { UpcomingBlock } from '../../engine/session'
import { powerZone, type ZoneNumber } from '../../metrics/zones'
import type { Block } from '../../workout/types'
import { clockText } from './profileBars'

// One row of the up next list: "1:00 @ 265 W", "5:00 150 to 250 W", "2:00 free" or "20:00 FTP test".
export function upNextLabel({ block, targetW, endW }: UpcomingBlock): string {
  const dur = clockText(block.durationSec)
  if (block.kind === 'free') return block.ftpTest ? `${dur} FTP test` : `${dur} free`
  if (block.kind === 'ramp') return `${dur} ${targetW} to ${endW} W`
  return `${dur} @ ${targetW} W`
}

// The zone colour of a row. A ramp takes its higher end, so a hard finish shows; a free block has none.
export function upNextZone(block: Block): ZoneNumber | null {
  if (block.kind === 'free') return null
  return powerZone(block.kind === 'ramp' ? Math.max(block.powerLow, block.powerHigh) : block.power)
}
