import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEmitter } from '../devices/common'
import type { HeartRateDevice } from '../devices/types'
import { createSimulatedTrainer } from '../devices/simulated'
import { resetDb } from '../storage/db'
import { getSamples, listRides } from '../storage/rides'
import { DEFAULT_SETTINGS } from '../storage/settings'
import { RideController } from './controller'

let clock = 0
const now = () => clock
const settings = { ...DEFAULT_SETTINGS, ftp: 200 }

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  clock = 1_000_000
  await resetDb()
})
afterEach(() => {
  vi.useRealTimers()
})

// Rides `sec` whole seconds: the clock moves one second at a time and the simulated trainer reports in between.
async function ride(c: RideController, sec: number) {
  for (let i = 0; i < sec; i++) {
    clock += 1000
    vi.advanceTimersByTime(1000)
    await c.tick()
  }
}

describe('saving a ride end to end', () => {
  it('keeps one done ride of 120 moving seconds across a pause and a reload', async () => {
    const trainer = createSimulatedTrainer({ now })
    const a = new RideController({ trainer, settings, workout: null, now })
    await a.start()
    await ride(a, 60)
    a.lap()
    await a.togglePause()
    clock += 45_000 // a break: not moving time
    await a.togglePause()
    await ride(a, 30)
    a.lap()

    // The tab reloads: dispose, then rebuild from what storage holds.
    await a.dispose()
    clock += 20_000
    const [saved] = await listRides()
    expect(saved.status).toBe('active')
    const b = new RideController({ trainer, settings, workout: null, now, resume: saved })
    await b.start()
    await ride(b, 30)
    await b.finish()

    const rides = await listRides()
    expect(rides).toHaveLength(1)
    expect(rides[0].status).toBe('done')
    expect(rides[0].durationSec).toBe(120)
    expect(rides[0].laps).toEqual([60, 90])
    const ts = (await getSamples(rides[0].id)).map((s) => s.t)
    expect(ts).toEqual(Array.from({ length: 120 }, (_, i) => i))
    trainer.disconnect().catch(() => {})
  })

  it('caches the overview statistics on the ride at finish', async () => {
    const trainer = createSimulatedTrainer({ now })
    const hr = createEmitter<[number, number]>()
    const hrDevice: HeartRateDevice = { id: 'hr', name: 'HR', onHr: (cb) => hr.on(cb), onState: () => () => {}, disconnect: async () => {} }
    const c = new RideController({ trainer, hr: hrDevice, settings, workout: null, now })
    await c.start()
    hr.emit(140, 0)
    await ride(c, 90)
    const finished = await c.finish()
    const [stored] = await listRides()
    for (const r of [finished, stored]) {
      expect(r.avgPowerW).toBeGreaterThan(0)
      expect(r.avgHr).toBe(140)
      expect(r.distanceM).toBeGreaterThan(0)
      expect(r.powerPerMin).toHaveLength(2)
      expect(r.bestPowers?.[60]).toBeGreaterThan(0)
    }
    const samples = await getSamples(stored.id)
    expect(stored.distanceM).toBe(samples.at(-1)!.distanceM)
    trainer.disconnect().catch(() => {})
  })
})
