import type { MarginState } from '../../metrics/margin'
import { TurningCrank } from './RateIcon'
import { LABEL, MARGIN_TEXT } from './zoneClasses'

type Props = { cadence: number | null; range: [number, number] | null; state: MarginState | null }

const VALUE = 'theme-big font-numeric text-[36px] font-bold leading-none sm:text-[52px]'

// The cadence stat card, with the block's cadence range under the value and the value coloured against it.
// Same shell and parts as StatCard, so every theme styles it the same way.
export function CadenceCard({ cadence, range, state }: Props) {
  return (
    <div className="theme-card flex flex-col gap-2 rounded-[20px] bg-panel px-4 py-4 sm:px-6 sm:py-5">
      <span className="flex items-center gap-2 text-muted">
        <TurningCrank perMin={cadence} />
        <span data-part="label" className={LABEL}>Cadence</span>
      </span>
      <span className="flex items-baseline gap-1.5">
        <span data-readout="stat" className={state ? `${VALUE} ${MARGIN_TEXT[state]}` : VALUE}>{cadence ?? '-'}</span>
      </span>
      {range ? <span data-part="cadence-range" className="text-base text-muted">{range[0]} to {range[1]} rpm</span> : null}
    </div>
  )
}
