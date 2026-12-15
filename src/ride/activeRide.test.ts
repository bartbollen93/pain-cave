import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createSimulatedTrainer } from '../devices/simulated'
import { createEmitter, createStateHolder } from '../devices/common'
import type { HeartRateDevice, TrainerDevice } from '../devices/types'
import { resetDb } from '../storage/db'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../storage/settings'
import { connectActiveHeartRate, reconnectActiveRide, type ActiveRide } from './activeRide'
import { RideController } from './controller'

let clock = 0
const now = () => clock
const settings: Settings = { ...DEFAULT_SETTINGS, ftp: 200, devices: { trainerId: 'trainer-a' } }

function trainerWithId(id: string): TrainerDevice & { failNow(): void } {
  return { ...createSimulatedTrainer({ now }), id }
}

const cleanup: (() => Promise<unknown>)[] = []
beforeEach(async () => {
  await resetDb()
  await saveSettings(settings)
  clock = 0
})
afterEach(async () => {
  for (const f of cleanup.splice(0)) await f()
})

async function activeOn(trainer: TrainerDevice & { failNow(): void }, connect: ActiveRide['connect'], rememberTrainer: boolean) {
  const controller = new RideController({ trainer, settings, workout: null, now })
  cleanup.push(() => controller.dispose(), () => trainer.disconnect())
  await controller.start()
  trainer.failNow()
  return { controller, settings, connect, trainerId: trainer.id, rememberTrainer, trainer } satisfies ActiveRide
}

it('follows a different trainer picked on reconnect and remembers it', async () => {
  const b = trainerWithId('trainer-b')
  const connect = vi.fn(async () => b)
  const active = await activeOn(trainerWithId('trainer-a'), connect, true)

  const next = await reconnectActiveRide(active)
  cleanup.push(() => next.controller.dispose(), () => b.disconnect())
  expect(connect).toHaveBeenLastCalledWith('trainer-a')
  expect(next.trainer.id).toBe('trainer-b')
  expect(next.trainerId).toBe('trainer-b')
  expect((await loadSettings()).devices.trainerId).toBe('trainer-b')

  // The next reconnect asks for the trainer now in use.
  b.failNow()
  const c = trainerWithId('trainer-b')
  connect.mockResolvedValueOnce(c)
  const again = await reconnectActiveRide(next)
  cleanup.push(() => again.controller.dispose(), () => c.disconnect())
  expect(connect).toHaveBeenLastCalledWith('trainer-b')
})

it('does not remember a trainer from a connection that is not remembered', async () => {
  const sim = trainerWithId('simulated')
  const active = await activeOn(trainerWithId('trainer-a'), async () => sim, false)
  const next = await reconnectActiveRide(active)
  cleanup.push(() => next.controller.dispose(), () => sim.disconnect())
  expect(next.trainerId).toBe('simulated')
  expect((await loadSettings()).devices.trainerId).toBe('trainer-a')
})

function strap(id: string): HeartRateDevice {
  const state = createStateHolder('connected')
  return { id, name: id, onHr: cb => createEmitter<[number, number]>().on(cb), onState: state.on, disconnect: vi.fn(async () => {}) }
}

async function riding(rememberTrainer: boolean, hr?: HeartRateDevice, rideSettings: Settings = settings) {
  const trainer = trainerWithId('trainer-a')
  const controller = new RideController({ trainer, hr, settings: rideSettings, workout: null, now })
  cleanup.push(() => controller.dispose(), () => trainer.disconnect())
  await controller.start()
  return { controller, settings: rideSettings, connect: async () => trainer, trainerId: trainer.id, rememberTrainer, trainer } satisfies ActiveRide
}

it('hands a strap connected by hand to the ride and remembers a new one', async () => {
  const active = await riding(true, strap('hr-old'))
  const fresh = strap('hr-new')
  const connect = vi.fn(async () => fresh)
  const next = await connectActiveHeartRate({ ...active, rememberTrainer: false }, connect)
  expect(connect).toHaveBeenCalledWith('hr-old')
  expect(active.controller.heartRate).toBe(fresh)
  expect(next.settings.devices.hrId).toBe('hr-new')
  expect((await loadSettings()).devices.hrId).toBe('hr-new')
})

it('asks for the remembered strap in a ride that started without one', async () => {
  const active = await riding(true, undefined, { ...settings, devices: { ...settings.devices, hrId: 'hr-saved' } })
  const connect = vi.fn(async () => strap('hr-saved'))
  await connectActiveHeartRate(active, connect)
  expect(connect).toHaveBeenCalledWith('hr-saved')
})

it('does not save the settings again for the strap already remembered', async () => {
  const active = await riding(false, undefined, { ...settings, devices: { ...settings.devices, hrId: 'hr-saved' } })
  await saveSettings({ ...settings, ftp: 321 })
  const next = await connectActiveHeartRate(active, async () => strap('hr-saved'))
  expect(next).toBe(active)
  expect((await loadSettings()).devices.hrId).toBeUndefined()
})

it('keeps the strap the ride had when connecting fails', async () => {
  const old = strap('hr-old')
  const active = await riding(true, old)
  await expect(connectActiveHeartRate(active, async () => {
    throw new Error('cancelled')
  })).rejects.toThrow('cancelled')
  expect(active.controller.heartRate).toBe(old)
})
