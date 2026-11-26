import { bindingLabel } from '../../keys/shortcuts'
import type { Action, Binding } from '../../storage/settings'
import { Kbd } from './ShortcutBar'

type Props = { bindings: Record<Action, Binding>; open: boolean; onClose: () => void }

const ACTIONS: [Action, string][] = [
  ['togglePause', 'Pause or resume'], ['up', 'Target up, or gear up'], ['down', 'Target down, or gear down'],
  ['bigUp', 'Session up, or three gears up'], ['bigDown', 'Session down, or three gears down'],
  ['nextBlock', 'Next block'], ['prevBlock', 'Previous block'], ['toggleErg', 'Toggle ERG'],
  ['cyclePosition', 'Cycle riding position'], ['lap', 'Lap'], ['fullscreen', 'Fullscreen'],
  ['help', 'Show shortcuts'],
]

export function ShortcutHelp({ bindings, open, onClose }: Props) {
  if (!open) return null
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-bg/80" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="w-[420px] rounded-[20px] bg-panel p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 font-numeric text-2xl font-semibold">Shortcuts</h2>
        <ul className="flex flex-col gap-2">
          {ACTIONS.map(([action, text]) => (
            <li key={action} className="flex items-center justify-between text-fg">
              <span>{text}</span>
              <Kbd>{bindingLabel(bindings[action])}</Kbd>
            </li>
          ))}
        </ul>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="mt-6 rounded-[10px] bg-panel-raised px-4 py-2 text-fg"
        >
          Close
        </button>
      </div>
    </div>
  )
}
