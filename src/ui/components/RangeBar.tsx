import type { MarginState } from '../../metrics/margin'

// A track from scaleLo to scaleHi with the target range as a band and the reading as a marker coloured by its state.
// The power and the cadence bar share it, so every theme styles both through the same data-part names.
type Props = {
  name: string
  unit: string
  value: number | null
  state: MarginState | null
  lo: number
  hi: number
  scaleLo: number
  scaleHi: number
}

const MARKER: Record<MarginState, string> = {
  'in-range': 'bg-in-range', near: 'bg-near', out: 'bg-out',
}
const TEXT: Record<MarginState, string> = {
  'in-range': 'text-in-range', near: 'text-near', out: 'text-out',
}
const STATUS: Record<MarginState, string> = {
  'in-range': 'In range', near: 'Near the range', out: 'Out of range',
}

export function RangeBar({ name, unit, value, state, lo, hi, scaleLo, scaleHi }: Props) {
  const pos = (v: number) => Math.min(100, Math.max(0, ((v - scaleLo) / (scaleHi - scaleLo)) * 100))
  const shown = value !== null && state !== null ? state : null
  const range = `${lo} to ${hi} ${unit}`
  const label =
    value === null || shown === null
      ? `No ${name.toLowerCase()} reading, target range ${range}`
      : `${name} ${Math.round(value)} ${unit}, ${STATUS[shown].toLowerCase()} ${range}`

  return (
    <div role="img" aria-label={label} className="flex flex-col gap-2">
      <div data-part="margin-track" className="relative h-[18px] rounded-[9px] bg-bg">
        <div
          data-testid="margin-band"
          data-part="margin-band"
          className="absolute inset-y-0 box-border border-x-2 border-in-range bg-in-range/25"
          style={{ left: `${pos(lo)}%`, width: `${pos(hi) - pos(lo)}%` }}
        />
        <div className="absolute inset-y-[3px] w-0.5 bg-fg/50" style={{ left: `${pos((lo + hi) / 2)}%` }} />
        {value !== null && shown !== null ? (
          <div
            data-testid="margin-marker"
            data-part="margin-marker"
            className={`absolute -top-[5px] h-7 w-3.5 rounded-[7px] ring-[3px] ring-panel ${MARKER[shown]}`}
            style={{ left: `calc(${pos(value)}% - 7px)` }}
          />
        ) : null}
      </div>
      <div className="flex justify-between text-[15px] text-muted">
        <span>{Math.round(scaleLo)}</span>
        <span className={`font-bold ${shown ? TEXT[shown] : ''}`}>
          {shown ? `${STATUS[shown]}, ${range}` : `Target ${range}`}
        </span>
        <span>{Math.round(scaleHi)}</span>
      </div>
    </div>
  )
}
