import { useState } from 'react'
import type { HeartRateDevice, TrainerDevice } from './devices/types'
import { RideController } from './ride/controller'
import { reconnectActiveRide, type ActiveRide } from './ride/activeRide'
import type { Ride } from './storage/rides'
import { loadSettings } from './storage/settings'
import type { Workout } from './workout/types'
import { RideScreen } from './ui/screens/RideScreen'
import { SettingsScreen } from './ui/screens/SettingsScreen'
import { StartScreen, type RideDevices } from './ui/screens/StartScreen'
import { ThemeShortcut } from './theme/ThemeShortcut'
import { SummaryScreen } from './ui/screens/SummaryScreen'

type Route =
  // fresh: the first start screen after the page loaded, where remembered devices reconnect on their own.
  | { name: 'start'; fresh?: boolean }
  | { name: 'settings' }
  | { name: 'activity'; ride: Ride }
  | { name: 'ride'; active: ActiveRide }
  | { name: 'summary'; ride: Ride; loadReleaseFailed: boolean; devices: { trainer: TrainerDevice; hr?: HeartRateDevice } }

// Never awaited on the UI path: a Bluetooth disconnect can take seconds.
function release(d: { trainer: TrainerDevice; hr?: HeartRateDevice }) {
  d.trainer.disconnect().catch(() => {})
  d.hr?.disconnect().catch(() => {})
}

function Screens() {
  const [route, setRoute] = useState<Route>({ name: 'start', fresh: true })
  const toStart = () => setRoute({ name: 'start' })

  if (route.name === 'settings') return <SettingsScreen onBack={toStart} />
  if (route.name === 'activity') return <SummaryScreen ride={route.ride} onDone={toStart} />
  if (route.name === 'summary') {
    const { devices } = route
    const onDone = () => {
      release(devices)
      toStart()
    }
    return <SummaryScreen ride={route.ride} loadReleaseFailed={route.loadReleaseFailed} showFtpResult onDone={onDone} />
  }
  if (route.name === 'ride') {
    const { active } = route
    // Called straight from the click, so connect() inside reconnectRide still has the user gesture.
    const onReconnect = async () => {
      const next = await reconnectActiveRide(active)
      setRoute(r => (r.name === 'ride' && r.active.controller === active.controller ? { name: 'ride', active: next } : r))
    }
    return (
      <RideScreen
        controller={active.controller}
        settings={active.settings}
        onFinish={(ride, loadReleaseFailed) =>
          setRoute({ name: 'summary', ride, loadReleaseFailed, devices: { trainer: active.trainer, hr: active.hr } })
        }
        onReconnect={onReconnect}
        onCancel={() => {
          // The ride never began, so the controller stores nothing; the devices go as they do after a summary.
          active.controller.dispose().catch(() => {})
          release({ trainer: active.trainer, hr: active.hr })
          toStart()
        }}
      />
    )
  }
  // Builds the controller from the devices the start screen connected. Every ride loads paused: the trainer
  // carries no load until the rider presses Start in the ride popup.
  const onRide = async (workout: Workout | null, resume: Ride | undefined, devices: RideDevices) => {
    const settings = await loadSettings()
    const controller = new RideController({ trainer: devices.trainer, hr: devices.hr, settings, workout, resume })
    try {
      await controller.start({ paused: true })
    } catch (e) {
      // The start screen keeps the devices and shows the error.
      controller.dispose().catch(() => {})
      throw e
    }
    setRoute({
      name: 'ride',
      active: {
        controller, settings, connect: devices.connect, trainerId: devices.trainer.id, rememberTrainer: devices.rememberTrainer,
        trainer: devices.trainer, hr: devices.hr,
      },
    })
  }
  return <StartScreen autoReconnect={route.fresh === true} onRide={onRide} onSettings={() => setRoute({ name: 'settings' })} onOpenRide={(ride) => setRoute({ name: 'activity', ride })} />
}

export default function App() {
  return (
    <>
      <ThemeShortcut />
      <Screens />
    </>
  )
}
