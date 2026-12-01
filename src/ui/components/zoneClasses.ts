import type { MarginState } from '../../metrics/margin'
import type { ZoneNumber } from '../../metrics/zones'

// Text colour of a value judged against its target or range.
export const MARGIN_TEXT: Record<MarginState, string> = {
  'in-range': 'text-in-range', near: 'text-near', out: 'text-out',
}

// Full class names, so Tailwind can see them.
export const ZONE_BG: Record<ZoneNumber, string> = {
  1: 'bg-zone-1', 2: 'bg-zone-2', 3: 'bg-zone-3', 4: 'bg-zone-4', 5: 'bg-zone-5',
}

export const LABEL = 'text-[13px] font-semibold uppercase tracking-[0.08em] text-muted'
