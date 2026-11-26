import { useState } from 'react'
import type { HeartRateDevice, TrainerDevice } from './devices/types'
import { RideController } from './ride/controller'
import { reconnectRide } from './ride/reconnect'
import type { Ride } from './storage/rides'
import { loadSettings, type Settings } from './storage/settings'
import type { Workout } from './workout/types'
import { RideScreen } from './ui/screens/RideScreen'
import { SettingsScreen } from './ui/screens/SettingsScreen'
import { StartScreen, type RideDevices } from './ui/screens/StartScreen'
import { SummaryScreen } from './ui/screens/SummaryScreen'

type Connect = (rememberedId?: string) => Promise<TrainerDevice>

export type ActiveRide = {
  controller: RideController
  settings: Settings
  connect: Connect
  trainerId?: string
  // App owns the devices while riding and disconnects them when the rider leaves the summary.
  trainer: TrainerDevice
  hr?: HeartRateDevice
}

type Route =
  | { name: 'start' }
  | { name: 'settings' }
  | { name: 'ride'; active: ActiveRide }
  | { name: 'summary'; ride: Ride; loadReleaseFailed: boolean; devices: { trainer: TrainerDevice; hr?: HeartRateDevice } }

// Never awaited on the UI path: a Bluetooth disconnect can take seconds.
function release(d: { trainer: TrainerDevice; hr?: HeartRateDevice }) {
  d.trainer.disconnect().catch(() => {})
  d.hr?.disconnect().catch(() => {})
}

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'start' })
  const toStart = () => setRoute({ name: 'start' })

  if (route.name === 'settings') return <SettingsScreen onBack={toStart} />
  if (route.name === 'summary') {
    const { devices } = route
    const onDone = () => {
      release(devices)
      toStart()
    }
    return <SummaryScreen ride={route.ride} loadReleaseFailed={route.loadReleaseFailed} onDone={onDone} />
  }
  if (route.name === 'ride') {
    const { active } = route
    // Called straight from the click, so connect() inside reconnectRide still has the user gesture.
    const onReconnect = async () => {
      const { controller, trainer } = await reconnectRide({
        old: active.controller, connect: active.connect, trainerId: active.trainerId,
        settings: active.settings, hr: active.hr,
      })
      // A different trainer was picked: let the old one go. The same device shares its GATT server
      // with the new connection, so disconnecting the old object would cut the new one.
      if (trainer.id !== active.trainer.id) active.trainer.disconnect().catch(() => {})
      setRoute(r =>
        r.name === 'ride' && r.active.controller === active.controller
          ? { name: 'ride', active: { ...active, controller, trainer } }
          : r,
      )
    }
    return (
      <RideScreen
        controller={active.controller}
        settings={active.settings}
        onFinish={(ride, loadReleaseFailed) =>
          setRoute({ name: 'summary', ride, loadReleaseFailed, devices: { trainer: active.trainer, hr: active.hr } })
        }
        onReconnect={onReconnect}
      />
    )
  }
  // Builds the controller from the devices the start screen connected; a resumed ride stays paused until Space.
  const onRide = async (workout: Workout | null, resume: Ride | undefined, devices: RideDevices) => {
    const settings = await loadSettings()
    const controller = new RideController({ trainer: devices.trainer, hr: devices.hr, settings, workout, resume })
    try {
      await controller.start(resume ? { paused: true } : {})
    } catch (e) {
      // The start screen keeps the devices and shows the error.
      controller.dispose().catch(() => {})
      throw e
    }
    setRoute({
      name: 'ride',
      active: {
        controller, settings, connect: devices.connect, trainerId: devices.trainer.id,
        trainer: devices.trainer, hr: devices.hr,
      },
    })
  }
  return <StartScreen onRide={onRide} onSettings={() => setRoute({ name: 'settings' })} />
}
