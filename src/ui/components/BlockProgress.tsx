import { powerZone } from '../../metrics/zones'
import type { Block } from '../../workout/types'
import { blockFraction } from './profileBars'
import { ZONE_BG } from './zoneClasses'

type Props = { block: Block; blockLeftMs: number }

// Thin bar under the block time left: fills as the current block runs, in the block's zone colour.
export function BlockProgress({ block, blockLeftMs }: Props) {
  const totalMs = block.durationSec * 1000
  const fill = totalMs > 0 ? Math.min(1, Math.max(0, 1 - blockLeftMs / totalMs)) : 1
  const pct = Math.round(fill * 100)
  const zone = powerZone(blockFraction(block) ?? 0)
  return (
    <div
      role="progressbar"
      aria-label="Block progress"
      data-part="block-progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="h-1.5 w-full overflow-hidden rounded-full bg-bg"
    >
      <div
        data-part="block-progress-fill"
        className={`h-full rounded-full transition-[width] duration-300 ease-linear motion-reduce:transition-none ${ZONE_BG[zone]}`}
        style={{ width: `${fill * 100}%` }}
      />
    </div>
  )
}
