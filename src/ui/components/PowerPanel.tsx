import type { BlockScore } from '../../metrics/blockScore'
import { powerZone } from '../../metrics/zones'
import type { RideSnapshot } from '../../ride/controller'
import type { Settings } from '../../storage/settings'
import { MarginBar } from './MarginBar'
import { useAdjustFeedback } from './useAdjustFeedback'
import { LABEL, MARGIN_TEXT, ZONE_BG } from './zoneClasses'

type Props = { snapshot: RideSnapshot; settings: Settings }

export function PowerPanel({ snapshot, settings }: Props) {
  const { session, wattsAvg, targetW, margin } = snapshot
  const warning = session?.warning ?? null
  const next = session?.next ?? null
  const nextZone = powerZone(next?.targetW != null ? next.targetW / settings.ftp : 0)
  const colour = margin ? MARGIN_TEXT[margin] : 'text-fg'
  // Theme hook: the zone of the shown average, for themes that draw a zone meter.
  const feedback = useAdjustFeedback(snapshot.adjust, 'target')
  const feedbackText = feedback.label
    ? feedback.label.size === 'block'
      ? `${feedback.label.dir === 'up' ? '+' : '-'}${settings.targetStepW} W`
      : `${feedback.label.dir === 'up' ? '+' : '-'}${settings.sessionStepPct}% session`
    : null
  const lastShown = shownScore(snapshot)
  const zone = wattsAvg !== null ? powerZone(wattsAvg / settings.ftp) : undefined

  return (
    <section
      data-power-zone={zone}
      className={`theme-card flex flex-col justify-between gap-5 rounded-[20px] bg-panel px-5 py-5 sm:gap-6 sm:px-8 sm:py-6 lg:px-10 lg:py-8 ${warning ? 'pulse' : ''}`}
      style={warning ? ({ '--pulse-color': `var(--zone-${nextZone})` } as React.CSSProperties) : undefined}
    >
      <div className="flex items-center justify-between gap-4">
        <span data-part="label" className={`text-base ${LABEL}`}>Power, {settings.powerWindowSec} s average</span>
        {warning ? (
          <span className={`rounded-[10px] px-3.5 py-1.5 text-[22px] font-bold text-on-zone ${ZONE_BG[nextZone]}`}>
            {warning.label}
          </span>
        ) : null}
      </div>
      <div data-part="power-row" className="flex flex-wrap items-baseline gap-x-2 gap-y-4 sm:gap-x-4">
        <span data-readout="power" className={`theme-big font-numeric text-[104px] font-bold leading-[0.9] sm:text-[180px] lg:text-[220px] ${colour}`}>{wattsAvg ?? '-'}</span>
        <span data-part="unit" className="text-[24px] font-semibold text-muted sm:text-[40px]">W</span>
        {targetW !== null ? (
          <span data-part="target" className="relative ml-2 flex flex-col gap-1 self-end border-l-2 border-border pl-4 sm:ml-6 sm:gap-2 sm:pl-8">
            <span data-part="label" className={`text-base ${LABEL}`}>Target</span>{' '}
            <span className="flex items-baseline gap-2 whitespace-nowrap">
              <strong
                key={feedback.label?.seq ?? 0}
                data-part="target-value"
                data-changed={feedback.flash ?? undefined}
                className={`theme-big font-numeric text-[48px] font-bold leading-[0.9] text-fg sm:text-[96px]${feedback.flash ? ' intensity-flash' : ''}`}
              >
                {targetW}
              </strong>{' '}
              <span className="text-[18px] font-semibold text-muted sm:text-[28px]">W</span>
            </span>
            {feedbackText ? (
              <span data-part="intensity-feedback" className="absolute bottom-full left-8 pb-1 text-base font-semibold text-accent">
                {feedbackText}
              </span>
            ) : null}
            {snapshot.blockOffsetW || snapshot.sessionPercent ? (
              <span className="flex gap-2">
                <Chip part="intensity-block" value={snapshot.blockOffsetW} text={w => `${signed(w)} W`} />
                <Chip part="intensity-session" value={snapshot.sessionPercent} text={p => `Session ${signed(p)}%`} />
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      {snapshot.loadReleaseFailed ? (
        <p className="text-lg font-semibold text-out">Load release failed, stop pedalling hard</p>
      ) : null}
      {targetW !== null ? (
        <MarginBar watts={margin === null ? null : wattsAvg} targetW={targetW} marginPct={settings.marginPct} />
      ) : null}
      <div data-part="figures" className="flex min-h-[4.25rem] flex-wrap content-start items-baseline gap-x-6 gap-y-2 text-base text-muted sm:gap-x-10 sm:text-lg">
        {settings.riderKg ? <WattsPerKg watts={wattsAvg} kg={settings.riderKg} /> : null}
        <Figure label="Session avg" watts={snapshot.sessionAvgW} />
        {snapshot.mode === 'erg' && session ? <Figure label="Interval avg" watts={snapshot.intervalAvgW} /> : null}
        {lastShown ? <LastInterval score={lastShown} /> : null}
      </div>
    </section>
  )
}

function Figure({ label, watts }: { label: string; watts: number | null }) {
  return (
    <span className="whitespace-nowrap">
      {label} <strong className="font-bold text-fg">{watts === null ? '-' : `${watts} W`}</strong>
    </span>
  )
}

// The shown average per kilogram of the rider, without the bike. Left out until the profile has a weight.
function WattsPerKg({ watts, kg }: { watts: number | null; kg: number }) {
  return (
    <span data-part="watts-per-kg" className="whitespace-nowrap">
      W/kg <strong className="font-bold text-fg">{watts === null ? '-' : (watts / kg).toFixed(1)}</strong>
    </span>
  )
}

// The score of the block just left, for the first seconds of the next one. Very short blocks are not scored.
const SCORE_SHOWN_MS = 20_000
const SCORE_MIN_SEC = 30
function shownScore({ session, lastBlock }: RideSnapshot): BlockScore | null {
  if (!session || !lastBlock || lastBlock.block === session.blockIndex || lastBlock.sec < SCORE_MIN_SEC) return null
  const into = session.block.durationSec * 1000 - session.blockLeftMs
  return into < SCORE_SHOWN_MS ? lastBlock : null
}

function scoreParts(s: BlockScore): string[] {
  const parts: string[] = []
  if (s.avgW !== null) parts.push(s.targetW !== null ? `${s.avgW} W of ${s.targetW}` : `${s.avgW} W`)
  if (s.onTargetPct !== null) parts.push(`${s.onTargetPct}% on target`)
  if (s.cadenceInRangePct !== null) parts.push(`${s.cadenceInRangePct}% in cadence range`)
  if (s.avgHr !== null) parts.push(`${s.avgHr} bpm`)
  if (s.driftPct !== null) parts.push(`HR drift ${s.driftPct}%`)
  return parts
}

function LastInterval({ score }: { score: BlockScore }) {
  const parts = scoreParts(score)
  if (parts.length === 0) return null
  return (
    <span data-part="last-interval" className="basis-full text-base">
      Last interval <strong className="font-semibold text-fg">{parts.join(', ')}</strong>
    </span>
  )
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

// An intensity adjustment next to the target: accent when above plan, near when below, nothing at 0.
function Chip({ part, value, text }: { part: string; value: number | null; text: (n: number) => string }) {
  if (!value) return null
  return (
    <span
      data-part={part}
      className={`rounded-full bg-panel-raised px-2.5 py-0.5 text-base font-semibold ${value > 0 ? 'text-accent' : 'text-near'}`}
    >
      {text(value)}
    </span>
  )
}
