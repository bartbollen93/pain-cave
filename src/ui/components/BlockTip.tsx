export type TipAlign = 'start' | 'center' | 'end'

// Keep the label inside the profile: blocks near an edge anchor the label to that edge.
export function tipAlign(centerPct: number): TipAlign {
  if (centerPct < 25) return 'start'
  if (centerPct > 75) return 'end'
  return 'center'
}

const ALIGN_CLASS: Record<TipAlign, string> = {
  start: 'left-0',
  center: '-translate-x-1/2',
  end: 'right-0',
}

// Floating label above a hovered block. Render it inside a relative wrapper that does not clip.
export function BlockTip({ text, centerPct }: { text: string; centerPct: number }) {
  const align = tipAlign(centerPct)
  return (
    <div
      role="tooltip"
      data-align={align}
      className={`pointer-events-none absolute bottom-full z-10 mb-1.5 w-max max-w-[90vw] whitespace-nowrap rounded-lg border border-border bg-panel-raised px-2.5 py-1 text-[13px] text-fg ${ALIGN_CLASS[align]}`}
      style={align === 'center' ? { left: `${centerPct}%` } : undefined}
    >
      {text}
    </div>
  )
}
