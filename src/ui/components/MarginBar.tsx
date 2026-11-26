import { marginState, type MarginState } from '../../metrics/margin'

type Props = { watts: number | null; targetW: number; marginPct: number }

const SCALE_PCT = 20

const MARKER: Record<MarginState, string> = {
  'in-range': 'bg-in-range', near: 'bg-near', out: 'bg-out',
}
const TEXT: Record<MarginState, string> = {
  'in-range': 'text-in-range', near: 'text-near', out: 'text-out',
}
const STATUS: Record<MarginState, string> = {
  'in-range': 'In range', near: 'Near the range', out: 'Out of range',
}

export function MarginBar({ watts, targetW, marginPct }: Props) {
  const scaleLo = targetW * (1 - SCALE_PCT / 100)
  const scaleHi = targetW * (1 + SCALE_PCT / 100)
  const pos = (w: number) => Math.min(100, Math.max(0, ((w - scaleLo) / (scaleHi - scaleLo)) * 100))
  const lo = Math.round(targetW * (1 - marginPct / 100))
  const hi = Math.round(targetW * (1 + marginPct / 100))
  const state: MarginState | null = watts === null ? null : marginState(watts, targetW, marginPct)
  const range = `${lo} to ${hi} W`
  const label =
    watts === null || state === null
      ? `No power reading, target range ${range}`
      : `Power ${Math.round(watts)} W, ${STATUS[state].toLowerCase()} ${range}`

  return (
    <div role="img" aria-label={label} className="flex flex-col gap-2">
      <div data-part="margin-track" className="relative h-[18px] rounded-[9px] bg-bg">
        <div
          data-testid="margin-band"
          data-part="margin-band"
          className="absolute inset-y-0 box-border border-x-2 border-in-range bg-in-range/25"
          style={{ left: `${pos(lo)}%`, width: `${pos(hi) - pos(lo)}%` }}
        />
        <div className="absolute inset-y-[3px] w-0.5 bg-fg/50" style={{ left: '50%' }} />
        {watts !== null && state !== null ? (
          <div
            data-testid="margin-marker"
            data-part="margin-marker"
            className={`absolute -top-[5px] h-7 w-3.5 rounded-[7px] ring-[3px] ring-panel ${MARKER[state]}`}
            style={{ left: `calc(${pos(watts)}% - 7px)` }}
          />
        ) : null}
      </div>
      <div className="flex justify-between text-[15px] text-muted">
        <span>{Math.round(scaleLo)}</span>
        <span className={`font-bold ${state ? TEXT[state] : ''}`}>
          {state ? `${STATUS[state]}, ${range}` : `Target ${range}`}
        </span>
        <span>{Math.round(scaleHi)}</span>
      </div>
    </div>
  )
}
