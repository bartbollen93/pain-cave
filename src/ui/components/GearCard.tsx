import type { Gear } from '../../gears/gears'
import { LABEL } from './zoneClasses'

type Props = { gear: Gear; total: number }

export function GearCard({ gear, total }: Props) {
  return (
    <div className="theme-card flex flex-col justify-between gap-4 rounded-[20px] bg-panel px-7 py-6">
      <span className={LABEL}>Gear</span>
      <div className="flex items-baseline gap-3">
        <span className="theme-big font-numeric text-[104px] font-bold leading-none">{gear.index}</span>
        <span className="text-[22px] text-muted">of {total}</span>
      </div>
      <div aria-hidden="true" className="flex h-12 items-end gap-1">
        {Array.from({ length: total }, (_, i) => (
          <div
            key={i}
            className={`grow rounded-[2px] ${i < gear.index ? 'bg-accent' : 'bg-border'}`}
            style={{ height: `${20 + (i * 80) / Math.max(1, total - 1)}%` }}
          />
        ))}
      </div>
      <span className="text-[15px] text-muted">Virtual {gear.label}</span>
    </div>
  )
}
