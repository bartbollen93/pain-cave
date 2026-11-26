import { useEffect, useState } from 'react'
import { connectTrainer } from './devices/ftms'
import { createSimulatedTrainer } from './devices/simulated'
import type { HeartRateDevice, TrainerDevice } from './devices/types'
import { RideController } from './ride/controller'
import { reconnectRide } from './ride/reconnect'
import type { Ride } from './storage/rides'
import { loadSettings, type Settings } from './storage/settings'
import { RideScreen } from './ui/screens/RideScreen'
import { SettingsScreen } from './ui/screens/SettingsScreen'
import { SummaryScreen } from './ui/screens/SummaryScreen'

type Connect = (rememberedId?: string) => Promise<TrainerDevice>

export type ActiveRide = {
  controller: RideController
  settings: Settings
  connect: Connect
  trainerId?: string
  hr?: HeartRateDevice
}

type Route =
  | { name: 'start' }
  | { name: 'settings' }
  | { name: 'ride'; active: ActiveRide }
  | { name: 'summary'; ride: Ride }

const simulated: Connect = async () => createSimulatedTrainer()

// Placeholder until Task 13 builds the real start screen; replace this component, keep the routes.
function StartPlaceholder({ onRide, onSettings }: { onRide: (a: ActiveRide) => void; onSettings: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void loadSettings().then(s => {
      if (live) setSettings(s)
    })
    return () => {
      live = false
    }
  }, [])

  function freeRide(connect: Connect) {
    if (!settings) return
    setError(null)
    connect(settings.devices.trainerId)
      .then(async trainer => {
        const controller = new RideController({ trainer, settings, workout: null })
        await controller.start()
        onRide({ controller, settings, connect, trainerId: trainer.id })
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not start the ride'))
  }

  const button = 'rounded-xl border border-border px-4 py-2 text-fg disabled:opacity-50'
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-bg text-fg">
      <h1 className="text-2xl font-semibold">Trainer</h1>
      <div className="flex gap-3">
        <button type="button" className={button} disabled={!settings} onClick={() => freeRide(connectTrainer)}>
          Free ride
        </button>
        {import.meta.env.DEV ? (
          <button type="button" className={button} disabled={!settings} onClick={() => freeRide(simulated)}>
            Simulated free ride
          </button>
        ) : null}
        <button type="button" className={button} onClick={onSettings}>
          Settings
        </button>
      </div>
      {error ? <p role="alert" className="text-out">{error}</p> : null}
    </main>
  )
}

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'start' })
  const toStart = () => setRoute({ name: 'start' })

  if (route.name === 'settings') return <SettingsScreen onBack={toStart} />
  if (route.name === 'summary') return <SummaryScreen ride={route.ride} onDone={toStart} />
  if (route.name === 'ride') {
    const { active } = route
    // Called straight from the click, so connect() inside reconnectRide still has the user gesture.
    const onReconnect = async () => {
      const { controller } = await reconnectRide({
        old: active.controller, connect: active.connect, trainerId: active.trainerId,
        settings: active.settings, hr: active.hr,
      })
      setRoute(r =>
        r.name === 'ride' && r.active.controller === active.controller
          ? { name: 'ride', active: { ...active, controller } }
          : r,
      )
    }
    return (
      <RideScreen
        controller={active.controller}
        settings={active.settings}
        onFinish={ride => setRoute({ name: 'summary', ride })}
        onReconnect={onReconnect}
      />
    )
  }
  return (
    <StartPlaceholder
      onRide={active => setRoute({ name: 'ride', active })}
      onSettings={() => setRoute({ name: 'settings' })}
    />
  )
}
