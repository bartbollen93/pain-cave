import { useEffect, useState } from 'react'

const ACTIVITY = ['mousemove', 'mousedown', 'wheel'] as const

// True while the mouse has been still for idleMs, so the ride screen can hide the pointer. Any mouse movement,
// click or scroll shows it again. The state only changes on a switch between shown and hidden, so a moving mouse
// does not re-render the screen.
export function useIdleCursor(enabled: boolean, idleMs: number): boolean {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let timer = setTimeout(() => setIdle(true), idleMs)
    const onActivity = () => {
      clearTimeout(timer)
      setIdle(false)
      timer = setTimeout(() => setIdle(true), idleMs)
    }
    for (const type of ACTIVITY) document.addEventListener(type, onActivity, { passive: true })
    return () => {
      clearTimeout(timer)
      for (const type of ACTIVITY) document.removeEventListener(type, onActivity)
      // A new delay or switching it off starts from a shown pointer.
      setIdle(false)
    }
  }, [enabled, idleMs])
  return enabled && idle
}
