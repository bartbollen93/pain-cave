import { marginState } from '../../metrics/margin'
import { RangeBar } from './RangeBar'

type Props = { watts: number | null; targetW: number; marginPct: number }

const SCALE_PCT = 20

export function MarginBar({ watts, targetW, marginPct }: Props) {
  return (
    <RangeBar
      name="Power"
      unit="W"
      value={watts}
      state={watts === null ? null : marginState(watts, targetW, marginPct)}
      lo={Math.round(targetW * (1 - marginPct / 100))}
      hi={Math.round(targetW * (1 + marginPct / 100))}
      scaleLo={targetW * (1 - SCALE_PCT / 100)}
      scaleHi={targetW * (1 + SCALE_PCT / 100)}
    />
  )
}
