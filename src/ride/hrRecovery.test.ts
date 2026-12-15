import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEmitter, createStateHolder } from '../devices/common'
import { createSimulatedTrainer } from '../devices/simulated'
import type { HeartRateDevice } from '../devices/types'
import { resetDb } from '../storage/db'
import { DEFAULT_SETTINGS } from '../storage/settings'
import { RideController } from './controller'
import { HR_RETRY_MS, watchHeartRate } from './hrRecovery'

function strap(id = 'hr-1') {
  const state = createStateHolder('connected')
  const device: HeartRateDevice = {
    id, name: id, onHr: cb => createEmitter<[number, number]>().on(cb), onState: state.on, disconnect: vi.fn(async () => {}),
  }
  return { device, setState: state.set }
}

// A promise the test settles by hand, for a reconnect attempt that is still in flight.
function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>(r => {
    resolve = r
  })
  return { promise, resolve }
}

const cleanup: (() => unknown)[] = []
beforeEach(async () => {
  await resetDb()
  vi.useFakeTimers()
})
afterEach(async () => {
  for (const f of cleanup.splice(0)) await f()
  vi.useRealTimers()
})

function ride(hr?: HeartRateDevice) {
  const c = new RideController({ trainer: createSimulatedTrainer(), hr, settings: DEFAULT_SETTINGS, workout: null })
  cleanup.push(() => c.dispose())
  return c
}

describe('watchHeartRate', () => {
  it('does nothing while the strap is connected', async () => {
    const s = strap()
    const c = ride(s.device)
    const reconnect = vi.fn(async () => null)
    cleanup.push(watchHeartRate(c, reconnect))
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS * 3)
    expect(reconnect).not.toHaveBeenCalled()
  })

  it('tries the dropped strap after the retry time and hands a found one to the ride', async () => {
    const s = strap('hr-1')
    const c = ride(s.device)
    const back = strap('hr-1')
    const reconnect = vi.fn(async () => back.device)
    cleanup.push(watchHeartRate(c, reconnect))
    s.setState('disconnected')
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS - 1)
    expect(reconnect).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(reconnect).toHaveBeenCalledWith('hr-1')
    expect(c.heartRate).toBe(back.device)
    expect(c.getSnapshot().hrConnection).toBe('connected')
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS * 3)
    expect(reconnect).toHaveBeenCalledTimes(1)
  })

  it('tries again a retry time after a miss, never two attempts at once', async () => {
    const s = strap()
    const c = ride(s.device)
    const first = deferred<HeartRateDevice | null>()
    const reconnect = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(null)
    cleanup.push(watchHeartRate(c, reconnect))
    s.setState('disconnected')
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS)
    expect(reconnect).toHaveBeenCalledTimes(1)
    // The first attempt takes long: no second one starts meanwhile.
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS * 2)
    expect(reconnect).toHaveBeenCalledTimes(1)
    first.resolve(null)
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS - 1)
    expect(reconnect).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(reconnect).toHaveBeenCalledTimes(2)
  })

  it('treats a failed attempt as a miss', async () => {
    const s = strap()
    const c = ride(s.device)
    const reconnect = vi.fn().mockRejectedValueOnce(new Error('gatt')).mockResolvedValue(null)
    cleanup.push(watchHeartRate(c, reconnect))
    s.setState('disconnected')
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS * 2)
    expect(reconnect).toHaveBeenCalledTimes(2)
  })

  it('stops: the pending attempt is cancelled and a late strap is let go', async () => {
    const s = strap()
    const c = ride(s.device)
    const late = strap('hr-1')
    const pending = deferred<HeartRateDevice | null>()
    const reconnect = vi.fn(() => pending.promise)
    const stop = watchHeartRate(c, reconnect)
    s.setState('disconnected')
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS)
    stop()
    pending.resolve(late.device)
    await vi.advanceTimersByTimeAsync(0)
    expect(late.device.disconnect).toHaveBeenCalledTimes(1)
    expect(c.heartRate).toBe(s.device)
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS * 3)
    expect(reconnect).toHaveBeenCalledTimes(1)
  })

  it('never tries in a ride without a strap', async () => {
    const c = ride()
    const reconnect = vi.fn(async () => null)
    cleanup.push(watchHeartRate(c, reconnect))
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS * 3)
    expect(reconnect).not.toHaveBeenCalled()
  })

  it('cancels the wait when a strap is connected by hand', async () => {
    const s = strap('hr-1')
    const c = ride(s.device)
    const reconnect = vi.fn(async () => null)
    cleanup.push(watchHeartRate(c, reconnect))
    s.setState('disconnected')
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS / 2)
    c.setHeartRate(strap('hr-2').device)
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS * 3)
    expect(reconnect).not.toHaveBeenCalled()
  })

  it('drops a strap found in the background once one was connected by hand', async () => {
    const s = strap('hr-1')
    const c = ride(s.device)
    const pending = deferred<HeartRateDevice | null>()
    cleanup.push(watchHeartRate(c, () => pending.promise))
    s.setState('disconnected')
    await vi.advanceTimersByTimeAsync(HR_RETRY_MS)
    const byHand = strap('hr-2')
    c.setHeartRate(byHand.device)
    const late = strap('hr-1')
    pending.resolve(late.device)
    await vi.advanceTimersByTimeAsync(0)
    expect(c.heartRate).toBe(byHand.device)
    expect(late.device.disconnect).toHaveBeenCalledTimes(1)
  })
})
