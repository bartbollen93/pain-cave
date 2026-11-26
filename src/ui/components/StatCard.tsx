import type { ReactNode } from 'react'
import { LABEL } from './zoneClasses'

type Props = { label: string; value: string | number | null; unit?: string; badge?: ReactNode }

export function StatCard({ label, value, unit, badge }: Props) {
  return (
    <div className="theme-card flex flex-col gap-2 rounded-[20px] bg-panel px-6 py-5">
      <div className="flex items-center justify-between">
        <span data-part="label" className={LABEL}>{label}</span>
        {badge ? (
          <span className="rounded-md bg-panel-raised px-2 py-0.5 text-[13px] font-semibold text-fg">{badge}</span>
        ) : null}
      </div>
      <span className="flex items-baseline gap-1.5">
        <span data-readout="stat" className="theme-big font-numeric text-[52px] font-bold leading-none">{value ?? '-'}</span>
        {unit ? <span data-part="unit" className="text-base text-muted">{unit}</span> : null}
      </span>
    </div>
  )
}
