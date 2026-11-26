import { powerZone } from '../../metrics/zones'
import type { Block, Workout } from '../../workout/types'
import { ZONE_BG } from './zoneClasses'

type Props = { workout: Workout; ftp: number; elapsedMs: number }

function fraction(b: Block): number | null {
  if (b.kind === 'steady') return b.power
  if (b.kind === 'ramp') return (b.powerLow + b.powerHigh) / 2
  return null
}

export function WorkoutProfile({ workout, elapsedMs }: Props) {
  const total = workout.totalSec
  const progress = total > 0 ? Math.min(100, Math.max(0, (elapsedMs / (total * 1000)) * 100)) : 0
  return (
    <div
      role="img"
      aria-label="Workout profile"
      className="relative flex h-[120px] items-end overflow-hidden rounded-xl bg-panel"
    >
      {workout.blocks.map((b, i) => {
        const f = fraction(b)
        const zone = powerZone(f ?? 0)
        const height = f === null ? 40 : Math.min(100, Math.max(15, (f / 1.3) * 100))
        return (
          <div
            key={i}
            data-testid="profile-bar"
            className={`box-border border-r-[3px] border-panel last:border-r-0 ${ZONE_BG[zone]}`}
            style={{ width: `${(b.durationSec / total) * 100}%`, height: `${height}%` }}
          />
        )
      })}
      <div
        data-testid="profile-marker"
        className="absolute inset-y-0 w-[3px] bg-fg"
        style={{ left: `${progress}%` }}
      />
    </div>
  )
}
