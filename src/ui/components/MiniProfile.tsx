import { useState } from 'react'
import { powerZone } from '../../metrics/zones'
import type { Workout } from '../../workout/types'
import { BlockTip } from './BlockTip'
import { barHeight, blockFraction, blockLabel } from './profileBars'
import { ZONE_BG } from './zoneClasses'

// A small profile for the workout list: one bar per block, coloured by its power zone.
export function MiniProfile({ workout, ftp }: { workout: Workout; ftp: number }) {
  const total = workout.totalSec
  const [active, setActive] = useState<number | null>(null)
  let start = 0
  const starts = workout.blocks.map(b => {
    const s = start
    start += b.durationSec
    return s
  })
  const activeBlock = active === null ? null : workout.blocks[active]
  const centerPct = activeBlock && total > 0 ? ((starts[active as number] + activeBlock.durationSec / 2) / total) * 100 : 0
  return (
    <div className="relative w-44 shrink-0">
      <div role="list" aria-label={`${workout.name} profile`} className="flex h-11 w-full items-end gap-0.5">
        {workout.blocks.map((b, i) => {
          const f = blockFraction(b)
          const height = barHeight(f)
          return (
            <div
              key={i}
              role="listitem"
              data-testid="mini-bar"
              aria-label={blockLabel(b, ftp)}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              className={f === null ? 'bg-muted' : ZONE_BG[powerZone(f)]}
              style={{ width: `${total > 0 ? (b.durationSec / total) * 100 : 0}%`, height: `${height}%` }}
            />
          )
        })}
      </div>
      {activeBlock ? <BlockTip text={blockLabel(activeBlock, ftp)} centerPct={centerPct} /> : null}
    </div>
  )
}
