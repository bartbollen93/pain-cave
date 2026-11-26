import { bindingLabel } from '../../keys/shortcuts'
import type { Action, Binding } from '../../storage/settings'
import type { RideMode } from '../../ride/controller'

// `gears`: the gears drive the trainer (ERG off, no workout, or a free block in the workout).
// `hasWorkout`: without a workout E does nothing, so its hint is left out.
type Props = { bindings: Record<Action, Binding>; mode: RideMode; gears: boolean; hasWorkout: boolean }

const ERG: [Action[], string][] = [
  [['togglePause'], 'Pause'], [['up', 'down'], 'Target'], [['prevBlock', 'nextBlock'], 'Block'],
  [['toggleErg'], 'ERG'], [['help'], 'All shortcuts'],
]
// In a free block of an ERG workout E switches ERG off; with ERG off it switches it back on.
function gearItems(mode: RideMode, hasWorkout: boolean): [Action[], string][] {
  const erg: [Action[], string][] = hasWorkout ? [[['toggleErg'], mode === 'free' ? 'Back to ERG' : 'ERG off']] : []
  return [
    [['up', 'down'], 'Shift one gear'], [['bigUp', 'bigDown'], 'Three gears'],
    ...erg, [['togglePause'], 'Pause'], [['help'], 'All shortcuts'],
  ]
}

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="rounded-md border border-border bg-panel-raised px-2 py-0.5 font-sans text-fg">{children}</kbd>
  )
}

export function ShortcutBar({ bindings, mode, gears, hasWorkout }: Props) {
  const items = gears ? gearItems(mode, hasWorkout) : ERG
  return (
    <footer data-part="shortcuts" className="flex flex-wrap gap-5 text-[13px] text-muted">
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
