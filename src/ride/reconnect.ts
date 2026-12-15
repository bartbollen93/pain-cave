import type { TrainerDevice } from '../devices/types'
import { getRide } from '../storage/rides'
import type { Settings } from '../storage/settings'
import { RideController } from './controller'

export type ReconnectDeps = {
  old: RideController
  connect: (rememberedId?: string) => Promise<TrainerDevice>
  trainerId?: string
  settings: Settings
  now?: () => number
}

// Call from a click: Chrome only lets a user gesture open the Bluetooth connection, so connect comes first.
// Then the old controller saves what it buffered, and a new one resumes the stored ride, paused
// until the rider presses Resume. A ride that never began has no record: it gets a fresh controller for the same workout.
export async function reconnectRide(d: ReconnectDeps): Promise<{ controller: RideController; trainer: TrainerDevice }> {
  const trainer = await d.connect(d.trainerId)
  // The strap the ride holds now, which may have been reconnected since the ride started.
  const hr = d.old.heartRate
  try {
    await d.old.dispose()
    if (!d.old.hasRecord) {
      const fresh = new RideController({ trainer, hr, settings: d.settings, workout: d.old.workout, now: d.now })
      await fresh.start({ paused: true })
      return { controller: fresh, trainer }
    }
    const ride = await getRide(d.old.rideId)
    if (!ride) throw new Error('The ride is not in storage')
    const controller = new RideController({
      trainer, hr, settings: d.settings, workout: null, resume: ride, now: d.now,
    })
    await controller.start({ paused: true })
    return { controller, trainer }
  } catch (e) {
    // Never awaited: a disconnect can take seconds.
    trainer.disconnect().catch(() => {})
    throw e
  }
}
