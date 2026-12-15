import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createEmitter, createStateHolder } from '../devices/common'
import type { HeartRateDevice } from '../devices/types'
import { createSimulatedTrainer } from '../devices/simulated'
import { resetDb } from '../storage/db'
import { getSamples } from '../storage/rides'
import { DEFAULT_SETTINGS, type Settings } from '../storage/settings'
import type { Workout } from '../workout/types'
import { RideController } from './controller'
import { reconnectRide } from './reconnect'

let clock = 0
const now = () => clock
const settings: Settings = { ...DEFAULT_SETTINGS, ftp: 200 }
const workout: Workout = {
  id: 'w', name: 'Two blocks', description: '', totalSec: 120,
  blocks: [
    { kind: 'steady', durationSec: 60, power: 0.5 },
    { kind: 'steady', durationSec: 60, power: 0.8 },
  ],
}

const cleanup: (() => Promise<unknown>)[] = []
beforeEach(async () => {
  await resetDb()
  clock = 0
})
afterEach(async () => {
  for (const f of cleanup.splice(0)) await f()
})

it('rebuilds the controller from the stored ride and stays paused until resumed', async () => {
  const sim1 = createSimulatedTrainer({ now })
  const old = new RideController({ trainer: sim1, settings, workout, now })
  cleanup.push(() => old.dispose())
  await old.start()
  for (let s = 0; s <= 3; s++) {
    clock = s * 1000
    await old.tick()
  }
  sim1.failNow()
  expect(old.getSnapshot().connection).toBe('disconnected')

  const sim2 = createSimulatedTrainer({ now })
  const connect = vi.fn(async () => sim2)
  clock = 50_000
  const { controller } = await reconnectRide({ old, connect, trainerId: 'remembered', settings, now })
  cleanup.push(() => controller.dispose(), () => sim2.disconnect())

  expect(connect).toHaveBeenCalledWith('remembered')
  expect(controller.rideId).toBe(old.rideId)
  expect(controller.name).toBe('Two blocks')
  const snap = controller.getSnapshot()
  expect(snap.paused).toBe(true)
  expect(snap.connection).toBe('connected')
  expect(snap.rideSec).toBe(3)
  expect(snap.session?.elapsedMs).toBe(3000)
  expect(await getSamples(old.rideId)).toHaveLength(3)

  clock = 60_000
  await controller.tick()
  expect(controller.getSnapshot().rideSec).toBe(3)
  await controller.togglePause()
  clock = 62_000
  await controller.tick()
  expect(controller.getSnapshot().rideSec).toBe(5)
})

it('leaves the old controller alone when the trainer cannot be reached', async () => {
  const sim1 = createSimulatedTrainer({ now })
  const old = new RideController({ trainer: sim1, settings, workout, now })
  cleanup.push(() => old.dispose())
  await old.start()
  sim1.failNow()
  const dispose = vi.spyOn(old, 'dispose')
  const connect = vi.fn(async () => {
    throw new Error('No device chosen')
  })
  await expect(reconnectRide({ old, connect, settings, now })).rejects.toThrow('No device chosen')
  expect(dispose).not.toHaveBeenCalled()
})

it('keeps ERG off, the gear and the position across a reconnect', async () => {
  const sim1 = createSimulatedTrainer({ now })
  const old = new RideController({ trainer: sim1, settings, workout, now })
  cleanup.push(() => old.dispose())
  await old.start()
  clock = 1000
  await old.tick()
  old.toggleErg()
  old.up()
  old.up()
  old.up()
  old.cyclePosition()
  expect(old.getSnapshot()).toMatchObject({ mode: 'free', position: 'drops' })
  expect(old.getSnapshot().gear.index).toBe(15)
  clock = 2000
  await old.tick()
  sim1.failNow()

  const sim2 = createSimulatedTrainer({ now })
  clock = 50_000
  const { controller } = await reconnectRide({ old, connect: async () => sim2, settings, now })
  cleanup.push(() => controller.dispose(), () => sim2.disconnect())

  const snap = controller.getSnapshot()
  expect(snap.mode).toBe('free')
  expect(snap.gear.index).toBe(15)
  expect(snap.position).toBe('drops')
  expect(snap.paused).toBe(true)
})

it('builds a fresh paused controller when the trainer drops before the first Start', async () => {
  const sim1 = createSimulatedTrainer({ now })
  const old = new RideController({ trainer: sim1, settings, workout, now })
  cleanup.push(() => old.dispose())
  await old.start({ paused: true })
  sim1.failNow()
  const sim2 = createSimulatedTrainer({ now })
  const { controller } = await reconnectRide({ old, connect: async () => sim2, settings, now })
  cleanup.push(() => controller.dispose(), () => sim2.disconnect())
  expect(controller.restored).toBe(false)
  expect(controller.hasRecord).toBe(false)
  expect(controller.workout?.name).toBe('Two blocks')
  expect(controller.getSnapshot().paused).toBe(true)
  expect(controller.getSnapshot().begun).toBe(false)
})

it('hands the strap the old controller holds now to the new controller', async () => {
  const strap = (id: string): HeartRateDevice => {
    const state = createStateHolder('connected')
    return { id, name: id, onHr: cb => createEmitter<[number, number]>().on(cb), onState: state.on, disconnect: async () => {} }
  }
  const sim1 = createSimulatedTrainer({ now })
  const old = new RideController({ trainer: sim1, hr: strap('dead'), settings, workout, now })
  cleanup.push(() => old.dispose())
  await old.start()
  const fresh = strap('fresh')
  old.setHeartRate(fresh)
  sim1.failNow()

  const sim2 = createSimulatedTrainer({ now })
  const { controller } = await reconnectRide({ old, connect: async () => sim2, settings, now })
  cleanup.push(() => controller.dispose(), () => sim2.disconnect())
  expect(controller.heartRate).toBe(fresh)
})
