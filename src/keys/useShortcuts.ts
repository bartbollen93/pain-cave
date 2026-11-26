import { useEffect, useRef } from 'react'
import type { Action, Binding } from '../storage/settings'
import { matchAction } from './shortcuts'

const REPEATABLE: Action[] = ['up', 'down', 'bigUp', 'bigDown']

// Space and Enter belong to a focused button or link, and to anything inside a dialog.
function activatesTarget(e: KeyboardEvent): boolean {
  if (e.key !== ' ' && e.key !== 'Enter') return false
  const t = e.target
  if (!(t instanceof Element)) return false
  return t.closest('button, a[href], [role="button"], [role="dialog"]') !== null
}

function isTyping(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)
}

export function useShortcuts(
  bindings: Record<Action, Binding>,
  handlers: Partial<Record<Action, () => void>>,
): void {
  const ref = useRef({ bindings, handlers })
  ref.current = { bindings, handlers }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || activatesTarget(e)) return
      const action = matchAction(e, ref.current.bindings)
      const handler = action && ref.current.handlers[action]
      if (!handler) return
      e.preventDefault()
      if (e.repeat && !REPEATABLE.includes(action)) return
      handler()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
