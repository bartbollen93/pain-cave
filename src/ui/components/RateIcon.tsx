import { periodMs } from './ratePeriod'

// Small icons that move at the rate they stand for: the heart beats once per heartbeat, the crank turns once per pedal
// revolution. The number on the card carries the reading, so the icons are decorative. Without a rate they stand
// still; the animations in tokens.css also stand still for riders who ask for reduced motion.

type Props = { perMin: number | null }

const SVG = { 'aria-hidden': true, focusable: false, viewBox: '0 0 24 24', className: 'size-5 shrink-0' } as const

export function BeatingHeart({ perMin }: Props) {
  const ms = periodMs(perMin)
  return (
    <span data-part="hr-beat" className={ms ? 'inline-flex heartbeat' : 'inline-flex'} style={ms ? { animationDuration: `${ms}ms` } : undefined}>
      <svg {...SVG} fill="currentColor">
        <path d="M12 20.5 C5.2 15.6 2.5 12 2.5 8.4 A4.6 4.6 0 0 1 12 6.4 A4.6 4.6 0 0 1 21.5 8.4 C21.5 12 18.8 15.6 12 20.5 Z" />
      </svg>
    </span>
  )
}

export function TurningCrank({ perMin }: Props) {
  const ms = periodMs(perMin)
  return (
    <span data-part="cadence-spin" className={ms ? 'inline-flex crank-spin' : 'inline-flex'} style={ms ? { animationDuration: `${ms}ms` } : undefined}>
      <svg {...SVG} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
        {/* chainring, crank arm and pedal */}
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
        <path d="M12 12 L12 3 M8.5 3 H15.5" />
      </svg>
    </span>
  )
}
