import { useEffect, useRef, useState } from 'react'
import type { HeartRateDevice, TrainerDevice } from './devices/types'
import { RideController } from './ride/controller'
import { connectHeartRate } from './devices/heartRate'
import { connectActiveHeartRate, reconnectActiveRide, type ActiveRide } from './ride/activeRide'
import type { Ride } from './storage/rides'
import { DEFAULT_SETTINGS, loadSettings, type Settings } from './storage/settings'
import type { Workout } from './workout/types'
import { RideScreen } from './ui/screens/RideScreen'
import { ActivitiesScreen } from './ui/screens/ActivitiesScreen'
import { ProfileDialog } from './ui/components/ProfileDialog'
import { SettingsDialog } from './ui/components/SettingsDialog'
import { StartScreen, type RideDevices } from './ui/screens/StartScreen'
import { ThemeShortcut } from './theme/ThemeShortcut'
import { SummaryScreen } from './ui/screens/SummaryScreen'
import { WelcomeScreen } from './ui/screens/WelcomeScreen'
import { ActivityDialog } from './ui/components/ActivityDialog'

type Route =
  // fresh: the first start screen after the page loaded, where remembered devices reconnect on their own.
  | { name: 'start'; fresh?: boolean }
  | { name: 'activities' }
  // from: the screen the ride was opened on, where Done goes back to.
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
  // A finished ride opened from an activity list shows in a popup over the screen it was opened from.
  const [openRide, setOpenRide] = useState<Ride | null>(null)
  const activity = openRide ? <ActivityDialog key={openRide.id} ride={openRide} onClose={() => setOpenRide(null)} /> : null
  // Settings and the profile are popups over the start screen. The start screen stays mounted under them, so after a
  // change (a new name or FTP, a backup imported, rides deleted) it is mounted again on close to read everything anew.
  const [popup, setPopup] = useState<'settings' | 'profile' | null>(null)
  const popupChanged = useRef(false)
  const [startKey, setStartKey] = useState(0)
  const closePopup = () => {
    setPopup(null)
    if (popupChanged.current) setStartKey((k) => k + 1)
    popupChanged.current = false
  }
  const markChanged = () => { popupChanged.current = true }
  const startPopup = popup === 'settings'
    // Profile from Settings swaps the popup; a change made in Settings still counts when the profile closes.
    ? <SettingsDialog onClose={closePopup} onChanged={markChanged} onProfile={() => setPopup('profile')} />
    : popup === 'profile' ? <ProfileDialog onClose={closePopup} onChanged={markChanged} /> : null

  if (route.name === 'activities') {
    return (
      <>
        <ActivitiesScreen onBack={toStart} onOpenRide={setOpenRide} />
        {activity}
      </>
    )
  }
  if (route.name === 'summary') {
    const { devices } = route
    const onDone = () => {
      release(devices)
      toStart()
    }
    return <SummaryScreen ride={route.ride} loadReleaseFailed={route.loadReleaseFailed} showFtpResult saveToFolder onDone={onDone} />
  }
  if (route.name === 'ride') {
    const { active } = route
    // Called straight from the click, so connect() inside reconnectRide still has the user gesture.
    const onReconnect = async () => {
      const next = await reconnectActiveRide(active)
      setRoute(r => (r.name === 'ride' && r.active.controller === active.controller ? { name: 'ride', active: next } : r))
    }
    // Also straight from the click: the strap may need the Bluetooth picker.
    const onConnectHr = async () => {
      const next = await connectActiveHeartRate(active, connectHeartRate)
      setRoute(r => (r.name === 'ride' && r.active.controller === active.controller ? { name: 'ride', active: next } : r))
    }
    return (
      <RideScreen
        controller={active.controller}
        settings={active.settings}
        onFinish={(ride, loadReleaseFailed) =>
          setRoute({ name: 'summary', ride, loadReleaseFailed, devices: { trainer: active.trainer, hr: active.controller.heartRate } })
        }
        onReconnect={onReconnect}
        onConnectHr={onConnectHr}
        onCancel={() => {
          // The ride never began, so the controller stores nothing; the devices go as they do after a summary.
          active.controller.dispose().catch(() => {})
          release({ trainer: active.trainer, hr: active.controller.heartRate })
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
        trainer: devices.trainer,
      },
    })
  }
  return (
    <>
      <StartScreen key={startKey} autoReconnect={route.fresh === true && startKey === 0} onRide={onRide} onSettings={() => setPopup('settings')} onProfile={() => setPopup('profile')} onOpenRide={setOpenRide}
        onShowAllRides={() => setRoute({ name: 'activities' })} />
      {activity}
      {startPopup}
    </>
  )
}

// The settings are read once before the first screen: a rider who has not been welcomed yet sees the welcome first.
function FirstStart() {
  const [settings, setSettings] = useState<Settings | null>(null)
  useEffect(() => {
    let live = true
    loadSettings().then(
      (s) => { if (live) setSettings(s) },
      // Without stored settings the app still works on its defaults; the welcome waits for a next start.
      () => { if (live) setSettings({ ...DEFAULT_SETTINGS, welcomed: true }) },
    )
    return () => { live = false }
  }, [])
  if (!settings) return null
  if (!settings.welcomed) return <WelcomeScreen settings={settings} onDone={setSettings} />
  return <Screens />
}

export default function App() {
  return (
    <>
      <ThemeShortcut />
      <FirstStart />
    </>
  )
}
