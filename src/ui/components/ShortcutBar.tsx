import { bindingLabel } from '../../keys/shortcuts'
import type { Action, Binding } from '../../storage/settings'
import type { RideMode } from '../../ride/controller'

type Props = { bindings: Record<Action, Binding>; mode: RideMode }

const ERG: [Action[], string][] = [
  [['togglePause'], 'Pause'], [['up', 'down'], 'Target'], [['prevBlock', 'nextBlock'], 'Block'],
  [['toggleErg'], 'ERG'], [['help'], 'All shortcuts'],
]
const FREE: [Action[], string][] = [
  [['up', 'down'], 'Shift one gear'], [['bigUp', 'bigDown'], 'Three gears'],
  [['toggleErg'], 'Back to ERG'], [['togglePause'], 'Pause'], [['help'], 'All shortcuts'],
]

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="rounded-md border border-border bg-panel-raised px-2 py-0.5 font-sans text-fg">{children}</kbd>
  )
}

export function ShortcutBar({ bindings, mode }: Props) {
  const items = mode === 'erg' ? ERG : FREE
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
