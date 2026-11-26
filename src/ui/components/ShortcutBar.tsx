import { bindingLabel } from '../../keys/shortcuts'
import type { Action, Binding } from '../../storage/settings'
import type { RideMode } from '../../ride/controller'

// `gears`: the gears drive the trainer (ERG off, no workout, or a free block in the workout).
type Props = { bindings: Record<Action, Binding>; mode: RideMode; gears: boolean }

const ERG: [Action[], string][] = [
  [['togglePause'], 'Pause'], [['up', 'down'], 'Target'], [['prevBlock', 'nextBlock'], 'Block'],
  [['toggleErg'], 'ERG'], [['help'], 'All shortcuts'],
]
// In a free block of an ERG workout E switches ERG off; with ERG off it switches it back on.
function gearItems(mode: RideMode): [Action[], string][] {
  return [
    [['up', 'down'], 'Shift one gear'], [['bigUp', 'bigDown'], 'Three gears'],
    [['toggleErg'], mode === 'free' ? 'Back to ERG' : 'ERG off'], [['togglePause'], 'Pause'], [['help'], 'All shortcuts'],
  ]
}

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="rounded-md border border-border bg-panel-raised px-2 py-0.5 font-sans text-fg">{children}</kbd>
  )
}

export function ShortcutBar({ bindings, mode, gears }: Props) {
  const items = gears ? gearItems(mode) : ERG
  return (
    <footer className="flex flex-wrap gap-5 text-[13px] text-muted">
      {items.map(([actions, text]) => (
        <span key={text} className="flex items-center gap-1.5">
          {actions.map((a) => (
            <Kbd key={a}>{bindingLabel(bindings[a])}</Kbd>
          ))}
          {text}
        </span>
      ))}
    </footer>
  )
}
