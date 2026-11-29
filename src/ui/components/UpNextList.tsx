import type { UpcomingBlock } from '../../engine/session'
import { upNextLabel, upNextZone } from './upNext'
import { LABEL, ZONE_BG } from './zoneClasses'

type Props = { upcoming: UpcomingBlock[]; max: number }

// The next blocks of the workout under the block timer, so the rider sees what comes in the next minutes.
export function UpNextList({ upcoming, max }: Props) {
  if (upcoming.length === 0) return <span className="text-[15px] text-muted">Last block</span>
  const more = upcoming.length - max
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span data-part="label" className={LABEL}>Up next</span>
        {more > 0 ? <span className="text-[13px] text-muted">+{more} more</span> : null}
      </div>
      <ul aria-label="Up next" className="flex flex-col gap-0.5">
        {upcoming.slice(0, max).map((item, i) => {
          const zone = upNextZone(item.block)
          return (
            <li key={i} className="flex items-center gap-3 font-numeric text-[16px] font-semibold leading-5">
              <span aria-hidden="true" data-part="zone-strip"
                className={`h-4 w-1.5 shrink-0 rounded-full ${zone === null ? 'border border-border' : ZONE_BG[zone]}`} />
              {upNextLabel(item)}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
