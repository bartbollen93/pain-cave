import type { ZoneNumber } from '../../metrics/zones'
import { ZONE_BG } from './zoneClasses'

type Props = { hr: number | null; zone: ZoneNumber | null }

export function HeartRateCard({ hr, zone }: Props) {
  const active = hr !== null && zone !== null
  return (
    <div
      data-zone={active ? zone : undefined}
      className={`theme-card flex flex-col gap-2 rounded-[20px] px-6 py-5 ${active ? `${ZONE_BG[zone]} text-on-zone` : 'bg-panel text-fg'}`}
    >
      <div className="flex items-center justify-between">
        <span
          data-part="label"
          className={`text-[13px] font-bold uppercase tracking-[0.08em] ${active ? '' : 'text-muted'}`}
        >
          Heart rate
        </span>
        {active ? (
          <span className="rounded-md bg-on-zone/15 px-2 py-0.5 text-[15px] font-extrabold">Z{zone}</span>
        ) : null}
      </div>
      <span data-readout="stat" className="theme-big font-numeric text-[52px] font-bold leading-none">{hr ?? '-'}</span>
    </div>
  )
}
