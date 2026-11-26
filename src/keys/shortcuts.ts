import type { Action, Binding } from '../storage/settings'

function sameKey(a: string, b: string): boolean {
  return a.length === 1 && b.length === 1 ? a.toLowerCase() === b.toLowerCase() : a === b
}

// Shift is only compared for non-character keys (arrows, space). For printable
// characters such as "?" or "E" the produced key already encodes shift.
function usesShift(key: string): boolean {
  return key.length > 1 || key === ' '
}

export function matchAction(
  e: Pick<KeyboardEvent, 'key' | 'shiftKey'>,
  bindings: Record<Action, Binding>,
): Action | null {
  for (const action of Object.keys(bindings) as Action[]) {
    const b = bindings[action]
    if (!sameKey(e.key, b.key)) continue
    if (usesShift(b.key) && !!b.shift !== e.shiftKey) continue
    return action
  }
  return null
}

const NAMES: Record<string, string> = {
  ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
}

export function bindingLabel(b: Binding): string {
  const name = NAMES[b.key] ?? (b.key.length === 1 ? b.key.toUpperCase() : b.key)
  return b.shift ? `Shift + ${name}` : name
}

export function findConflict(
  bindings: Record<Action, Binding>,
  action: Action,
  b: Binding,
): Action | null {
  for (const other of Object.keys(bindings) as Action[]) {
    if (other === action) continue
    const o = bindings[other]
    if (sameKey(o.key, b.key) && (!usesShift(b.key) || !!o.shift === !!b.shift)) return other
  }
  return null
}
