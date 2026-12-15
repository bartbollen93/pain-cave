import { CADENCE_NEAR_RPM, type MarginState } from '../../metrics/margin'
import { CrankIcon } from './RateIcon'
import { RangeBar } from './RangeBar'
import { LABEL, MARGIN_TEXT } from './zoneClasses'

type Props = { cadence: number | null; range: [number, number] | null; state: MarginState | null }

const VALUE = 'theme-big font-numeric text-[36px] font-bold leading-none sm:text-[52px]'

// The bar reaches this far past the range on both sides, so near (CADENCE_NEAR_RPM outside it) sits well inside the track.
const SCALE_RPM = CADENCE_NEAR_RPM * 3

// The cadence stat card. With a block cadence range it colours the value against it and shows a bar like the power
// panel's. Same shell and parts as StatCard, so every theme styles it the same way.
export function CadenceCard({ cadence, range, state }: Props) {
  return (
    <div className="theme-card flex flex-col gap-2 rounded-[20px] bg-panel px-4 py-4 sm:px-6 sm:py-5">
      <span className="flex items-center gap-2 text-muted">
        <CrankIcon />
        <span data-part="label" className={LABEL}>Cadence</span>
      </span>
      <span className="flex items-baseline gap-1.5">
        <span data-readout="stat" className={state ? `${VALUE} ${MARGIN_TEXT[state]}` : VALUE}>{cadence ?? '-'}</span>
      </span>
      {range ? (
        <RangeBar
          name="Cadence"
          unit="rpm"
          value={cadence}
          state={state}
          lo={range[0]}
          hi={range[1]}
          scaleLo={Math.max(0, range[0] - SCALE_RPM)}
          scaleHi={range[1] + SCALE_RPM}
        />
      ) : null}
    </div>
  )
}
