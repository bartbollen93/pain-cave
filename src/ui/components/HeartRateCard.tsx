import type { ZoneNumber } from '../../metrics/zones'
import { BeatingHeart } from './RateIcon'
import { ZONE_BG } from './zoneClasses'

// zoneFill: where the heart rate sits in its zone, 0 to 1. Without it the card shows no bar.
type Props = { hr: number | null; zone: ZoneNumber | null; zoneFill?: number | null }

export function HeartRateCard({ hr, zone, zoneFill = null }: Props) {
  const active = hr !== null && zone !== null
  return (
    <div
      data-zone={active ? zone : undefined}
      className={`theme-card flex flex-col gap-2 rounded-[20px] px-4 py-4 sm:px-6 sm:py-5 ${active ? `${ZONE_BG[zone]} text-on-zone` : 'bg-panel text-fg'}`}
    >
      <div className="flex items-center justify-between">
        <span className={active ? 'flex items-center gap-2' : 'flex items-center gap-2 text-muted'}>
          <BeatingHeart perMin={hr} />
          <span data-part="label" className="text-[13px] font-bold uppercase tracking-[0.08em]">
            Heart rate
          </span>
        </span>
        {active ? (
          <span className="rounded-md bg-on-zone/15 px-2 py-0.5 text-[15px] font-extrabold">Z{zone}</span>
        ) : null}
      </div>
      <span data-readout="stat" className="theme-big font-numeric text-[36px] font-bold leading-none sm:text-[52px]">{hr ?? '-'}</span>
      {active && zoneFill !== null ? (
        <div
          role="progressbar"
          aria-label={`Place in heart rate zone ${zone}`}
          data-part="hr-zone-fill"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(zoneFill * 100)}
          className="h-1.5 w-full overflow-hidden rounded-full bg-on-zone/20"
        >
          <div
            className="h-full rounded-full bg-on-zone transition-[width] duration-300 ease-linear motion-reduce:transition-none"
            style={{ width: `${zoneFill * 100}%` }}
          />
        </div>
      ) : null}
    </div>
  )
}
