import { powerZone } from '../../metrics/zones'
import type { Workout } from '../../workout/types'
import { barHeight, blockFraction } from './profileBars'
import { ZONE_BG } from './zoneClasses'

// A small profile for the workout list: one bar per block, coloured by its power zone.
export function MiniProfile({ workout }: { workout: Workout }) {
  const total = workout.totalSec
  return (
    <div role="img" aria-label={`${workout.name} profile`} className="flex h-11 w-44 shrink-0 items-end gap-0.5">
      {workout.blocks.map((b, i) => {
        const f = blockFraction(b)
        const height = barHeight(f)
        return (
          <div
            key={i}
            className={f === null ? 'bg-muted' : ZONE_BG[powerZone(f)]}
            style={{ width: `${total > 0 ? (b.durationSec / total) * 100 : 0}%`, height: `${height}%` }}
          />
        )
      })}
    </div>
  )
}
