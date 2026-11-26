import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createSimulatedTrainer } from '../devices/simulated'
import type { TrainerDevice } from '../devices/types'
import { resetDb } from '../storage/db'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../storage/settings'
import { reconnectActiveRide, type ActiveRide } from './activeRide'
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
