import type { HeartRateDevice } from '../devices/types'
import type { RideController } from './controller'

// The wait before each background attempt, counted from the drop or from the end of the last attempt.
export const HR_RETRY_MS = 5000

// Brings a dropped heart rate strap back without a click: while the ride's strap is disconnected it asks
// `reconnect` for the same strap every HR_RETRY_MS, one attempt at a time, and hands a found one to the ride.
// A strap swapped in by hand ends the wait. Returns the function that stops watching.
export function watchHeartRate(
  controller: RideController,
  reconnect: (id: string) => Promise<HeartRateDevice | null>,
  opts: { retryMs?: number } = {},
): () => void {
  const retryMs = opts.retryMs ?? HR_RETRY_MS
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  // The strap an attempt is for; an attempt whose strap is no longer the ride's is stale.
  let pendingFor: HeartRateDevice | null = null

  const cancelWait = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  const attempt = async (dropped: HeartRateDevice) => {
    timer = null
    pendingFor = dropped
    let found: HeartRateDevice | null = null
    try {
      found = await reconnect(dropped.id)
    } catch {
      found = null
    }
    pendingFor = null
    const current = controller.heartRate
    if (stopped || current !== dropped) {
      // Not wanted any more. The same strap as the ride's current one shares its connection, so leave that one be.
      if (found && (stopped || found.id !== current?.id)) found.disconnect().catch(() => {})
      if (!stopped) check()
      return
    }
    if (found) controller.setHeartRate(found)
    else check()
  }

  const check = () => {
    if (stopped || pendingFor) return
    const device = controller.heartRate
    if (!device || controller.getSnapshot().hrConnection !== 'disconnected') {
      cancelWait()
      return
    }
    if (timer === null) timer = setTimeout(() => void attempt(device), retryMs)
  }

  // A strap swapped in by hand: the wait for the old one ends.
  let watched = controller.heartRate
  const off = controller.subscribe(() => {
    if (controller.heartRate !== watched) {
      watched = controller.heartRate
      cancelWait()
    }
    check()
  })
  check()

  return () => {
    stopped = true
    cancelWait()
    off()
  }
}
