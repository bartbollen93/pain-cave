import { useEffect, useRef } from 'react'
import type { Action, Binding } from '../storage/settings'
import { matchAction } from './shortcuts'

const REPEATABLE: Action[] = ['up', 'down', 'bigUp', 'bigDown']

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
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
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
