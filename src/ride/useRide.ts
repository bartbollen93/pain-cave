import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { RideController, RideSnapshot } from './controller'

export const TICK_MS = 250

const noop = () => {}

// Subscribes to the controller and drives it with a 250 ms tick. The clock lives in the controller,
// so a throttled background tab only delays the tick, it does not slow the session down.
export function useRide(c: RideController | null): RideSnapshot | null {
  const subscribe = useCallback((cb: () => void) => (c ? c.subscribe(cb) : noop), [c])
  const getSnapshot = useCallback(() => (c ? c.getSnapshot() : null), [c])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot)

  useEffect(() => {
    if (!c) return
    const id = setInterval(() => {
      c.tick().catch(e => console.warn('Ride tick failed', e))
    }, TICK_MS)
    return () => clearInterval(id)
  }, [c])

  return snapshot
}
