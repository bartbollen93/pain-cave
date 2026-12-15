import type { HeartRateDevice, TrainerDevice } from '../devices/types'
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

// Call straight from the click: connect() may open the Bluetooth picker, which needs the user gesture.
// Tries the ride's strap (or the remembered one) first, hands the strap to the ride, and remembers a newly
// picked one, like the start screen does. A failed connect leaves the ride's strap as it was.
export async function connectActiveHeartRate(
  active: ActiveRide,
  connect: (rememberedId?: string) => Promise<HeartRateDevice>,
): Promise<ActiveRide> {
  const hr = await connect(active.controller.heartRate?.id ?? active.settings.devices.hrId)
  active.controller.setHeartRate(hr)
  if (hr.id === active.settings.devices.hrId) return active
  const settings = { ...active.settings, devices: { ...active.settings.devices, hrId: hr.id } }
  try {
    const stored = await loadSettings()
    await saveSettings({ ...stored, devices: { ...stored.devices, hrId: hr.id } })
  } catch (e) {
    // The ride goes on; the start screen asks for the strap again next time.
    console.warn('Could not remember the heart rate strap', e)
  }
  return { ...active, settings }
}
