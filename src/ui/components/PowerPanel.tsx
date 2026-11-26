import { powerZone } from '../../metrics/zones'
import type { RideSnapshot } from '../../ride/controller'
import type { Settings } from '../../storage/settings'
import { MarginBar } from './MarginBar'
import { LABEL, ZONE_BG } from './zoneClasses'

type Props = { snapshot: RideSnapshot; settings: Settings }

const VALUE_COLOUR = { 'in-range': 'text-in-range', near: 'text-near', out: 'text-out' } as const

export function PowerPanel({ snapshot, settings }: Props) {
  const { session, wattsAvg, targetW, margin } = snapshot
  const warning = session?.warning ?? null
  const next = session?.next ?? null
  const nextZone = powerZone(next?.targetW != null ? next.targetW / settings.ftp : 0)
  const colour = margin ? VALUE_COLOUR[margin] : 'text-fg'
  // Theme hook: the zone of the shown average, for themes that draw a zone meter.
  const zone = wattsAvg !== null ? powerZone(wattsAvg / settings.ftp) : undefined

  return (
    <section
      data-power-zone={zone}
      className={`theme-card flex flex-col justify-between gap-6 rounded-[20px] bg-panel px-10 py-8 ${warning ? 'pulse' : ''}`}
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
      <div data-part="power-row" className="flex items-baseline gap-4">
        <span data-readout="power" className={`theme-big font-numeric text-[220px] font-bold leading-[0.9] ${colour}`}>{wattsAvg ?? '-'}</span>
        <span data-part="unit" className="text-[40px] font-semibold text-muted">W</span>
      </div>
      {snapshot.loadReleaseFailed ? (
        <p className="text-lg font-semibold text-out">Load release failed, stop pedalling hard</p>
      ) : null}
      {targetW !== null ? (
        <MarginBar watts={margin === null ? null : wattsAvg} targetW={targetW} marginPct={settings.marginPct} />
      ) : null}
      <div data-part="figures" className="flex gap-10 text-lg text-muted">
        {targetW !== null ? <Figure label="Target" watts={targetW} /> : null}
        <Figure label="Session avg" watts={snapshot.sessionAvgW} />
        {snapshot.mode === 'erg' && session ? <Figure label="Interval avg" watts={snapshot.intervalAvgW} /> : null}
      </div>
    </section>
  )
}

function Figure({ label, watts }: { label: string; watts: number | null }) {
  return (
    <span>
      {label} <strong className="font-bold text-fg">{watts === null ? '-' : `${watts} W`}</strong>
    </span>
  )
}
