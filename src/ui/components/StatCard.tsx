import { LABEL } from './zoneClasses'

type Props = { label: string; value: string | number | null; unit?: string }

export function StatCard({ label, value, unit }: Props) {
  return (
    <div className="theme-card flex flex-col gap-2 rounded-[20px] bg-panel px-6 py-5">
      <span data-part="label" className={LABEL}>{label}</span>
      <span className="flex items-baseline gap-1.5">
        <span data-readout="stat" className="theme-big font-numeric text-[52px] font-bold leading-none">{value ?? '-'}</span>
        {unit ? <span data-part="unit" className="text-base text-muted">{unit}</span> : null}
      </span>
    </div>
  )
}
