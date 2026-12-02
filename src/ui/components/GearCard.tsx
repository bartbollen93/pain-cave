import type { Gear } from '../../gears/gears'
import type { Adjustment } from '../../ride/controller'
import type { SessionView } from '../../engine/session'
import { BUTTON_SECONDARY } from './buttons'
import { BlockProgress } from './BlockProgress'
import { UpNextList } from './UpNextList'
import { clockText } from './profileBars'
import { useAdjustFeedback } from './useAdjustFeedback'
import { LABEL } from './zoneClasses'

// session: the workout view, set when a free block replaces the time-left card.
type Props = {
  gear: Gear; total: number; session?: SessionView | null; adjust?: Adjustment | null
  // Set (null until the first reading) only in an FTP test block; undefined elsewhere.
  testAvgW?: number | null
  // Shift buttons for touch screens, where there are no arrow keys. Hidden when the pointer is a mouse.
  onLighter?: () => void; onHeavier?: () => void
}

const SHIFT = `${BUTTON_SECONDARY} flex size-16 items-center justify-center rounded-2xl`

export function GearCard({ gear, total, session, adjust = null, testAvgW, onLighter, onHeavier }: Props) {
  const { flash } = useAdjustFeedback(adjust, 'gear')
  return (
    <div className="theme-card flex flex-col justify-between gap-4 rounded-[20px] bg-panel px-5 py-5 sm:px-7 sm:py-6">
      <span data-part="label" className={LABEL}>Gear</span>
      <div className="flex items-baseline gap-3">
        <span
          data-readout="gear"
          data-changed={flash ?? undefined}
          className={`theme-big font-numeric text-[72px] font-bold leading-none sm:text-[104px]${flash ? ' intensity-flash' : ''}`}
        >{gear.index}</span>
        <span data-part="unit" className="text-[22px] text-muted">of {total}</span>
        {onLighter && onHeavier ? (
          <span data-part="shift" className="ml-auto hidden gap-3 self-center pointer-coarse:flex">
            <button type="button" aria-label="Lighter gear" className={SHIFT} disabled={gear.index <= 1} onClick={onLighter}>
              <ShiftIcon plus={false} />
            </button>
            <button type="button" aria-label="Heavier gear" className={SHIFT} disabled={gear.index >= total} onClick={onHeavier}>
              <ShiftIcon plus />
            </button>
          </span>
        ) : null}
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
      {testAvgW !== undefined ? (
        <div className="flex items-baseline justify-between gap-3">
          <span data-part="label" className={LABEL}>Test average</span>
          <span data-readout="test-avg" className="font-numeric text-[32px] font-bold leading-none">
            {testAvgW === null ? '--' : `${Math.round(testAvgW)} W`}
          </span>
        </div>
      ) : null}
      {session ? (
        <div className="flex flex-col gap-2">
          <BlockProgress block={session.block} blockLeftMs={session.blockLeftMs} />
          <span className="text-[15px] text-muted">Block left {clockText(Math.ceil(session.blockLeftMs / 1000))}</span>
          <UpNextList upcoming={session.upcoming} max={2} />
        </div>
      ) : null}
    </div>
  )
}

function ShiftIcon({ plus }: { plus: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
      <path d={plus ? 'M5 12h14M12 5v14' : 'M5 12h14'} />
    </svg>
  )
}
