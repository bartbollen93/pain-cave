import { useState } from 'react'
import { powerZone } from '../../metrics/zones'
import type { Workout } from '../../workout/types'
import { BlockTip } from './BlockTip'
import { barHeight, blockFraction, blockLabel } from './profileBars'
import { ZONE_BG } from './zoneClasses'

// Without `elapsedMs` (a workout not ridden yet) the profile shows no progress marker.
// `active` and `onActive` link the bars to a block list next to the profile (the workout popup): the parent holds
// the block under the mouse, and the other bars dim. Without them the profile keeps its own hover for the tooltip.
type Props = { workout: Workout; ftp: number; elapsedMs?: number; active?: number | null; onActive?: (i: number | null) => void }

export function WorkoutProfile({ workout, ftp, elapsedMs, active: linkedActive, onActive }: Props) {
  const elapsed = elapsedMs ?? 0
  const total = workout.totalSec
  const progress = total > 0 ? Math.min(100, Math.max(0, (elapsed / (total * 1000)) * 100)) : 0
  const [ownActive, setOwnActive] = useState<number | null>(null)
  const linked = onActive !== undefined
  const active = linked ? (linkedActive ?? null) : ownActive
  const setActive = linked ? onActive : setOwnActive
  const starts = workout.blocks.reduce<number[]>((acc, _b, i) => [...acc, i === 0 ? 0 : acc[i - 1] + workout.blocks[i - 1].durationSec], [])
  const activeBlock = active === null ? null : workout.blocks[active]
  const centerPct = activeBlock && total > 0 ? ((starts[active as number] + activeBlock.durationSec / 2) / total) * 100 : 0
  return (
    <div className="relative">
      <div role="list" aria-label="Workout profile" data-part="profile" className="relative flex h-[120px] items-end overflow-hidden rounded-xl bg-panel">
        {workout.blocks.map((b, i) => {
          const f = blockFraction(b)
          const zone = powerZone(f ?? 0)
          const height = barHeight(f)
          const label = blockLabel(b, ftp)
          return (
            <div
              key={i}
              data-testid="profile-bar"
              data-part="profile-bar"
              data-done={elapsedMs !== undefined && (starts[i] + b.durationSec) * 1000 <= elapsedMs ? 'true' : undefined}
              data-active={linked && active === i ? 'true' : undefined}
              role="listitem"
              tabIndex={0}
              aria-label={label}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className={`box-border border-r-[3px] border-panel last:border-r-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fg ${ZONE_BG[zone]}${
                linked ? ` transition-opacity duration-150 motion-reduce:transition-none${active !== null && active !== i ? ' opacity-40' : ''}` : ''}`}
              style={{ width: `${(b.durationSec / total) * 100}%`, height: `${height}%` }}
            />
          )
        })}
        {elapsedMs === undefined ? null : <div
          data-testid="profile-marker"
          data-part="profile-marker"
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-[3px] bg-fg"
          style={{ left: `${progress}%` }}
        />}
      </div>
      {activeBlock ? <BlockTip text={blockLabel(activeBlock, ftp)} centerPct={centerPct} /> : null}
    </div>
  )
}
