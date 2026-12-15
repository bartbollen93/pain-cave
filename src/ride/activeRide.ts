import type { TrainerDevice } from '../devices/types'
import { loadSettings, saveSettings, type Settings } from '../storage/settings'
import type { RideController } from './controller'
import { reconnectRide } from './reconnect'

export type ConnectTrainer = (rememberedId?: string) => Promise<TrainerDevice>

export type ActiveRide = {
  controller: RideController
  settings: Settings
  connect: ConnectTrainer
  trainerId?: string
  // The trainer was connected through the remembered-device flow, so a newly picked one is remembered too.
  rememberTrainer: boolean
  // App owns the trainer while riding and disconnects it when the rider leaves the summary.
  // The heart rate strap lives in the controller (controller.heartRate), which can swap it during the ride.
  trainer: TrainerDevice
}

// Call straight from the click, so connect() inside reconnectRide still has the user gesture.
export async function reconnectActiveRide(active: ActiveRide): Promise<ActiveRide> {
  const { controller, trainer } = await reconnectRide({
    old: active.controller, connect: active.connect, trainerId: active.trainerId,
    settings: active.settings,
  })
  // A different trainer was picked: let the old one go. The same device shares its GATT server
  // with the new connection, so disconnecting the old object would cut the new one.
  if (trainer.id !== active.trainer.id) active.trainer.disconnect().catch(() => {})
  let settings = active.settings
  if (active.rememberTrainer && trainer.id !== active.trainerId) {
    settings = { ...settings, devices: { ...settings.devices, trainerId: trainer.id } }
    try {
      const stored = await loadSettings()
      await saveSettings({ ...stored, devices: { ...stored.devices, trainerId: trainer.id } })
    } catch (e) {
      // The ride goes on; the start screen asks for the trainer again next time.
      console.warn('Could not remember the trainer', e)
    }
  }
  return { ...active, controller, trainer, trainerId: trainer.id, settings }
}
