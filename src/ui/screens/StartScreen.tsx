import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { DANGER, GHOST, LABEL, LIST_CARD, LIST_ROW, PRIMARY, RIDE, SECONDARY, THEME_FIELD, TITLE_ROW } from './startStyles'
import { ActivityOverview } from '../components/ActivityOverview'
import { connectTrainer as connectFtms, reconnectTrainer as reconnectFtms } from '../../devices/ftms'
import { connectHeartRate as connectHrm, reconnectHeartRate as reconnectHrm } from '../../devices/heartRate'
import { createSimulatedTrainer } from '../../devices/simulated'
import { createSimulatedHeartRate, SIMULATED_HR_ID } from '../../devices/simulatedHeartRate'
import type { ConnectionState, HeartRateDevice, TrainerDevice } from '../../devices/types'
import { activeRide, finishRide, type Ride, listRides } from '../../storage/rides'
import { ThemeSelect } from '../../theme/ThemeSelect'
import { greeting, initials } from '../../profile/rider'
import { weekLine, weekTotals } from '../../metrics/week'
import { BUTTON_SECONDARY } from '../components/buttons'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../../storage/settings'
import { deleteWorkout, listWorkouts, saveWorkout } from '../../storage/workouts'
import { BUILTIN_WORKOUTS, isBuiltin } from '../../workout/builtin'
import type { Workout } from '../../workout/types'
import { parseZwo, ZwoError } from '../../workout/zwo'
import { fetchPlannedRide, localDay, type PlannedRide } from '../../workout/plan'
import { formatDay } from '../../metrics/rideStats'
import { DeviceIcon, type DeviceIconKind } from '../components/DeviceIcon'
import { MiniProfile, PROFILE_SIZE } from '../components/MiniProfile'

// Built-ins first, then the stored workouts by name.
function withBuiltins(stored: Workout[]): Workout[] {
  return [...BUILTIN_WORKOUTS, ...[...stored].sort((a, b) => a.name.localeCompare(b.name))]
}

export type ConnectTrainer = (rememberedId?: string) => Promise<TrainerDevice>
export type ConnectHeartRate = (rememberedId?: string) => Promise<HeartRateDevice>
// Reconnects a remembered device without the picker; null when it cannot be reached.
export type Reconnect<T> = (rememberedId: string) => Promise<T | null>

// The connected devices, handed to the ride. From then on the caller owns them and disconnects them.
// rememberTrainer: the trainer came through the remembered-device flow (not the simulated one).
export type RideDevices = { trainer: TrainerDevice; hr?: HeartRateDevice; connect: ConnectTrainer; rememberTrainer: boolean }

type Props = {
  // Rejecting keeps the start screen, with its devices, and shows the error.
  onRide: (workout: Workout | null, resume: Ride | undefined, devices: RideDevices) => void | Promise<void>
  onSettings: () => void
  // Opens the rider's profile from the badge in the header.
  onProfile?: () => void
  // Opens the summary of a finished ride.
  onOpenRide?: (ride: Ride) => void
  // Opens the Activities screen with every ride.
  onShowAllRides?: () => void
  connectTrainer?: ConnectTrainer
  connectHeartRate?: ConnectHeartRate
  // True on the first start screen after the page loads: the remembered trainer and strap reconnect without a click.
  autoReconnect?: boolean
  reconnectTrainer?: Reconnect<TrainerDevice>
  reconnectHeartRate?: Reconnect<HeartRateDevice>
}

const simulated: ConnectTrainer = async () => createSimulatedTrainer()

// The simulated heart rate comes and goes with the simulated trainer and is never remembered.
function isSimulatedHr(device: HeartRateDevice | null): device is HeartRateDevice {
  return device?.id === SIMULATED_HR_ID
}

// Only development builds offer simulated devices, so a flag saved there never takes over a real ride.
function simulating(s: Settings): boolean {
  return import.meta.env.DEV && s.simulateDevices
}

// One framed control like the theme field next to it: the label first, the switch on the right, so it is clear they belong together.
function SimulateSwitch({ on, disabled, onChange }: { on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-[10px] border bg-panel-raised px-3 text-sm font-semibold text-fg hover:border-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 ${on ? 'border-accent' : 'border-border'}`}>
      Simulated devices
      <input type="checkbox" role="switch" className="sr-only" checked={on} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span aria-hidden="true" className={`relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${on ? 'bg-accent' : 'bg-border'}`}>
        <span className={`absolute top-0.5 left-0.5 size-4 rounded-full transition-transform motion-reduce:transition-none ${on ? 'translate-x-4 bg-bg' : 'bg-muted'}`} />
      </span>
    </label>
  )
}

function message(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}

// The Bluetooth picker rejects with NotFoundError when the rider closes it; that is not an error to show.
function cancelled(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'NotFoundError'
}

function DeviceCard(props: {
  title: string
  icon: DeviceIconKind
  disconnecting: boolean
  locked: boolean
  onDisconnect: () => void
  device: { name: string } | null
  state: ConnectionState
  idle: string
  canConnect: boolean
  onConnect: () => void
  error: string | null
  // Stands in for the real device while simulated devices are on: greyed out, without buttons.
  simulated?: boolean
}) {
  const connected = props.device !== null && props.state === 'connected'
  const status = props.disconnecting
    ? 'Disconnecting'
    : connected
    ? `${props.device?.name}, connected`
    : props.state === 'connecting' ? 'Connecting' : props.idle
  return (
    <div role="group" aria-label={props.title} data-simulated={props.simulated || undefined}
      className={`flex min-h-24 flex-col justify-center gap-3 px-5 py-4${props.simulated ? ' opacity-50' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex items-center gap-3">
          <DeviceIcon kind={props.icon} connected={connected} />
          <div className="flex flex-col gap-1">
            <span className="text-[17px] font-semibold">{props.title}</span>
            <span className="text-sm text-muted">{status}</span>
          </div>
        </div>
        {props.simulated ? null : connected || props.disconnecting ? (
          <button type="button" className={SECONDARY} disabled={props.disconnecting || props.locked} onClick={props.onDisconnect}>
            Disconnect
          </button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={PRIMARY} disabled={!props.canConnect || props.locked || props.state === 'connecting'} onClick={props.onConnect}>
              Connect
            </button>
          </div>
        )}
      </div>
      {props.error ? <p role="alert" className="text-sm text-out">{props.error}</p> : null}
    </div>
  )
}

type PlanState = { status: 'off' | 'loading' | 'error' | 'ready'; ride: PlannedRide | null }

// The next open session of the training plan; off without a plan address.
function usePlannedRide(url: string | undefined): PlanState {
  const [state, setState] = useState<PlanState & { url: string }>({ status: 'off', ride: null, url: '' })
  useEffect(() => {
    if (!url) return
    const abort = new AbortController()
    fetchPlannedRide(url, abort.signal).then(
      (ride) => setState({ status: 'ready', ride, url }),
      () => { if (!abort.signal.aborted) setState({ status: 'error', ride: null, url }) },
    )
    return () => abort.abort()
  }, [url])
  if (!url) return { status: 'off', ride: null }
  return state.url === url ? state : { status: 'loading', ride: null }
}

function planDay(date: string): string {
  const today = localDay(new Date())
  const day = formatDay(new Date(`${date}T12:00:00`).getTime())
  return date === today ? 'Today' : date < today ? `Planned ${day}` : day
}

function useDeviceState(device: { onState(cb: (s: ConnectionState) => void): () => void } | null): ConnectionState {
  const [state, setState] = useState<ConnectionState>('disconnected')
  useEffect(() => (device ? device.onState(setState) : undefined), [device])
  return device ? state : 'disconnected'
}

export function StartScreen({
  onRide, onSettings, onProfile = () => {}, onOpenRide, onShowAllRides, connectTrainer = connectFtms, connectHeartRate = connectHrm,
  autoReconnect = false, reconnectTrainer = reconnectFtms, reconnectHeartRate = reconnectHrm,
}: Props) {
  const [settings, setSettings] = useState<Settings | null>(null)
  // The greeting follows the time the home screen opened.
  const [openedAt] = useState(() => new Date())
  const [week, setWeek] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    listRides().then((rides) => { if (live) setWeek(weekLine(weekTotals(rides, openedAt))) }, () => {})
    return () => { live = false }
  }, [openedAt])
  const [workouts, setWorkouts] = useState<Workout[]>([])
  const [resumable, setResumable] = useState<Ride | null>(null)
  const [trainer, setTrainer] = useState<{ device: TrainerDevice; connect: ConnectTrainer; remember: boolean } | null>(null)
  const [hr, setHr] = useState<HeartRateDevice | null>(null)
  const [connecting, setConnecting] = useState<{ trainer: boolean; hr: boolean }>({ trainer: false, hr: false })
  const [deviceError, setDeviceError] = useState<{ trainer: string | null; hr: string | null }>({ trainer: null, hr: null })
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [rideError, setRideError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const [disconnecting, setDisconnecting] = useState<{ trainer: boolean; hr: boolean }>({ trainer: false, hr: false })

  const plan = usePlannedRide(settings?.planUrl)
  const trainerState = useDeviceState(trainer?.device ?? null)
  const hrState = useDeviceState(hr)
  const trainerReady = trainer !== null && trainerState === 'connected'
  const hasBluetooth = typeof navigator !== 'undefined' && Boolean(navigator.bluetooth)

  // Devices still here when the screen goes away (to Settings, say) are disconnected; handed-off ones are not.
  const owned = useRef<{ trainer: TrainerDevice | null; hr: HeartRateDevice | null }>({ trainer: null, hr: null })
  useEffect(() => {
    owned.current = { trainer: trainer?.device ?? null, hr }
  }, [trainer, hr])
  const handedOff = useRef(false)
  useEffect(() => () => {
    if (handedOff.current) return
    owned.current.trainer?.disconnect().catch(() => {})
    owned.current.hr?.disconnect().catch(() => {})
  }, [])

  // Saves run one after the other, so the trainer and heart rate ids never overwrite each other.
  const saving = useRef<Promise<void>>(Promise.resolve())
  const saveSettingsPatch = (patch: (s: Settings) => Partial<Settings>) => {
    saving.current = saving.current
      .then(async () => {
        const s = await loadSettings()
        const next = { ...s, ...patch(s) }
        await saveSettings(next)
        setSettings(next)
      })
      .catch((e: unknown) => console.warn('Could not save the settings', e))
  }
  const remember = (patch: Settings['devices']) => saveSettingsPatch(s => ({ devices: { ...s.devices, ...patch } }))

  // Lets the current heart rate go unless it is the same strap: that one shares its GATT server with the new link.
  const replaceHr = useCallback((device: HeartRateDevice) => {
    const current = owned.current.hr
    if (current && current !== device && (current.id !== device.id || isSimulatedHr(current))) current.disconnect().catch(() => {})
    owned.current.hr = device
    setHr(device)
  }, [])

  // Simulated devices replace whatever is connected: real devices are let go, not forgotten.
  function startSimulation(s: Settings) {
    const { trainer: oldTrainer, hr: oldHr } = owned.current
    oldTrainer?.disconnect().catch(() => {})
    oldHr?.disconnect().catch(() => {})
    const device = createSimulatedTrainer()
    const simHr = createSimulatedHeartRate({ trainer: device, maxHr: s.maxHr, ftp: s.ftp })
    owned.current = { trainer: device, hr: simHr }
    setTrainer({ device, connect: simulated, remember: false })
    setHr(simHr)
    setDeviceError({ trainer: null, hr: null })
  }

  function stopSimulation() {
    const { trainer: simTrainer, hr: simHr } = owned.current
    simTrainer?.disconnect().catch(() => {})
    simHr?.disconnect().catch(() => {})
    owned.current = { trainer: null, hr: null }
    setTrainer(null)
    setHr(null)
  }

  function onSimulate(on: boolean) {
    setSettings(s => (s ? { ...s, simulateDevices: on } : s))
    saveSettingsPatch(() => ({ simulateDevices: on }))
    if (on) startSimulation(settings ?? DEFAULT_SETTINGS)
    else stopSimulation()
  }

  const reloadWorkouts = useCallback(async () => {
    const all = await listWorkouts()
    setWorkouts(withBuiltins(all))
  }, [])

  useEffect(() => {
    let live = true
    void Promise.all([loadSettings(), listWorkouts(), activeRide()]).then(([s, all, ride]) => {
      if (!live) return
      setSettings(s)
      // Simulated devices left on stay on, on every visit to this screen and after a reload.
      if (simulating(s)) startSimulation(s)
      setWorkouts(withBuiltins(all))
      setResumable(ride)
    })
    return () => {
      live = false
    }
  }, [])

  // After a page load the browser has dropped every Bluetooth connection. Devices this site already used can
  // connect again without the picker, so no click is needed. It runs once, as soon as the settings are in.
  // A device that cannot be reached leaves its card on Connect without an error: the rider did not ask for anything yet.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const autoTried = useRef(false)
  useEffect(() => {
    if (!autoReconnect || !settings || autoTried.current) return
    autoTried.current = true
    if (simulating(settings)) return
    const attempt = <T extends { disconnect(): Promise<void> }>(
      which: 'trainer' | 'hr', id: string | undefined, reconnect: Reconnect<T>, use: (device: T) => void,
    ) => {
      if (!id) return
      setConnecting(c => ({ ...c, [which]: true }))
      reconnect(id)
        .then(device => {
          if (!device) return
          // The screen went away meanwhile, so nobody owns this connection: let it go.
          if (!mounted.current) {
            device.disconnect().catch(() => {})
            return
          }
          use(device)
        })
        .catch(() => {})
        .finally(() => {
          if (mounted.current) setConnecting(c => ({ ...c, [which]: false }))
        })
    }
    // The Connect buttons stay disabled while an attempt runs, so no other device can be connected meanwhile.
    attempt('trainer', settings.devices.trainerId, reconnectTrainer, device => setTrainer({ device, connect: connectTrainer, remember: true }))
    attempt('hr', settings.devices.hrId, reconnectHeartRate, replaceHr)
  }, [autoReconnect, settings, reconnectTrainer, reconnectHeartRate, connectTrainer, replaceHr])

  // Runs straight from the click: Chrome only opens Bluetooth inside a user gesture.
  function onConnectTrainer(connect: ConnectTrainer, rememberId: boolean) {
    setConnecting(c => ({ ...c, trainer: true }))
    setDeviceError(e => ({ ...e, trainer: null }))
    connect(rememberId ? settings?.devices.trainerId : undefined)
      .then(device => {
        // The same device shares its GATT server with the new connection: only let a different one go.
        if (trainer && trainer.device.id !== device.id) trainer.device.disconnect().catch(() => {})
        setTrainer({ device, connect, remember: rememberId })
        if (rememberId) remember({ trainerId: device.id })
      })
      .catch((e: unknown) => {
        if (!cancelled(e)) setDeviceError(x => ({ ...x, trainer: message(e, 'Could not connect the trainer') }))
      })
      .finally(() => setConnecting(c => ({ ...c, trainer: false })))
  }

  function onConnectHr() {
    setConnecting(c => ({ ...c, hr: true }))
    setDeviceError(e => ({ ...e, hr: null }))
    connectHeartRate(settings?.devices.hrId)
      .then(device => {
        replaceHr(device)
        remember({ hrId: device.id })
      })
      .catch((e: unknown) => {
        if (!cancelled(e)) setDeviceError(x => ({ ...x, hr: message(e, 'Could not connect the heart rate monitor') }))
      })
      .finally(() => setConnecting(c => ({ ...c, hr: false })))
  }

  // Runs in the background so the screen stays usable while the trainer releases its load.
  // The card goes back to Connect when the promise settles, whether it resolved or not.
  function onDisconnect(which: 'trainer' | 'hr') {
    const device = which === 'trainer' ? trainer?.device : hr
    if (!device) return
    setDisconnecting(d => ({ ...d, [which]: true }))
    void device
      .disconnect()
      .catch((e: unknown) => console.warn('Could not disconnect cleanly', e))
      .finally(() => {
        if (which === 'trainer') {
          setTrainer(t => (t?.device === device ? null : t))
        } else setHr(h => (h === device ? null : h))
        setDisconnecting(d => ({ ...d, [which]: false }))
      })
  }

  async function ride(workout: Workout | null, resume?: Ride) {
    if (!trainer || !trainerReady || starting || disconnecting.trainer) return
    setRideError(null)
    setStarting(true)
    handedOff.current = true
    try {
      // A fresh ride ends the stale one first, so only one ride is ever active.
      if (!resume && resumable) {
        await finishRide(resumable.id)
        setResumable(null)
      }
      await onRide(workout, resume, {
        trainer: trainer.device,
        hr: hr && hrState === 'connected' ? hr : undefined,
        connect: trainer.connect,
        rememberTrainer: trainer.remember,
      })
    } catch (e) {
      handedOff.current = false
      setRideError(message(e, 'Could not start the ride'))
      setStarting(false)
    }
  }

  async function onDiscard(id: string) {
    setConfirmDiscard(false)
    try {
      await finishRide(id)
      setResumable(null)
    } catch (e) {
      setRideError(message(e, 'Could not discard the ride'))
    }
  }

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget
    const files = Array.from(input.files ?? [])
    input.value = ''
    const errors: string[] = []
    for (const file of files) {
      try {
        const workout = parseZwo(await file.text(), crypto.randomUUID())
        await saveWorkout({ ...workout, name: workout.name || file.name.replace(/\.zwo$/i, '') })
      } catch (err) {
        errors.push(`${file.name}: ${err instanceof ZwoError ? err.message : message(err, 'Could not read this file')}`)
      }
    }
    setImportErrors(errors)
    await reloadWorkouts()
  }

  async function onDelete(id: string) {
    setConfirmDelete(null)
    await deleteWorkout(id)
    await reloadWorkouts()
  }

  const rideDisabled = !trainerReady || starting || disconnecting.trainer
  const simOn = settings !== null && simulating(settings)

  return (
    <main className="flex min-h-screen flex-col gap-8 bg-bg px-6 py-10 text-fg lg:px-14">
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button type="button" aria-label="Profile" onClick={onProfile}
            className={`${BUTTON_SECONDARY} inline-flex size-12 shrink-0 items-center justify-center rounded-full text-base font-bold`}>
            {settings && initials(settings.name) ? initials(settings.name) : (
              <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5">
                <circle cx="10" cy="7" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                <path d="M3.5 17c.8-3.3 3.4-5 6.5-5s5.7 1.7 6.5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            )}
          </button>
          <div className="flex flex-col">
            <p className="text-[15px] text-muted">{greeting(settings?.name ?? '', openedAt)}</p>
            <h1 data-part="app-title" className="font-numeric text-[28px] leading-tight font-bold">Trainer</h1>
            {week ? <p className="text-sm text-muted">{week}</p> : null}
          </div>
        </div>
        <div className="flex items-center gap-4 text-[15px] text-muted">
          {settings ? (
            <span>
              FTP <strong className="text-fg">{settings.ftp} W</strong>
            </span>
          ) : null}
          {import.meta.env.DEV ? (
            <SimulateSwitch on={simOn} disabled={!settings || starting} onChange={onSimulate} />
          ) : null}
          <ThemeSelect className={THEME_FIELD} />
          <button type="button" className={SECONDARY} onClick={onSettings}>
            Settings
          </button>
        </div>
      </header>

      {resumable ? (
        <section aria-label="Resume ride" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-accent bg-panel p-5 theme-card">
          <div className="flex flex-col gap-1">
            <span className="text-[17px] font-semibold">Resume ride</span>
            <span className="text-sm text-muted">{resumable.name}</span>
          </div>
          {confirmDiscard ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted">Discard this ride? It stays in your rides as finished.</span>
              <button type="button" className={DANGER} onClick={() => void onDiscard(resumable.id)}>
                Yes, discard
              </button>
              <button type="button" className={SECONDARY} onClick={() => setConfirmDiscard(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              {!trainerReady ? <span className="text-sm text-muted">Connect the trainer to resume.</span> : null}
              <button type="button" className={SECONDARY} disabled={starting} onClick={() => setConfirmDiscard(true)}>
                Discard
              </button>
              <button type="button" className={PRIMARY} disabled={rideDisabled} onClick={() => void ride(null, resumable)}>
                Resume
              </button>
            </div>
          )}
        </section>
      ) : null}

      {rideError ? <p role="alert" className="text-out">{rideError}</p> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="flex flex-col gap-3">
          <div className={`${TITLE_ROW} flex-wrap max-sm:h-auto max-sm:min-h-10`}>
            <h2 className={LABEL}>Devices</h2>
            {!hasBluetooth ? <p className="min-w-0 flex-1 text-sm text-near max-sm:order-last max-sm:basis-full">Use Chrome or Edge to connect your trainer.</p> : null}
          </div>
          <div className={LIST_CARD}>
            <DeviceCard
              title="Smart trainer"
              icon="trainer"
              disconnecting={disconnecting.trainer}
              locked={starting}
              onDisconnect={() => onDisconnect('trainer')}
              device={trainer?.device ?? null}
              state={connecting.trainer ? 'connecting' : trainerState}
              idle="Not connected"
              canConnect={hasBluetooth}
              onConnect={() => onConnectTrainer(connectTrainer, true)}
              error={deviceError.trainer}
              simulated={simOn}
            />
            <DeviceCard
              title="Heart rate"
              icon="heartRate"
              disconnecting={disconnecting.hr}
              locked={starting}
              onDisconnect={() => onDisconnect('hr')}
              device={hr}
              state={connecting.hr ? 'connecting' : hrState}
              idle="Not connected, optional"
              canConnect={hasBluetooth}
              onConnect={onConnectHr}
              error={deviceError.hr}
              simulated={simOn}
            />
          </div>
          {/* Shifters (Zwift Click) get a card here once the spike ride shows they work. */}
        </section>

        <section className="flex flex-col gap-3 lg:col-span-2">
          <div className={`${TITLE_ROW} flex-wrap max-sm:h-auto max-sm:min-h-10`}>
            <h2 className={LABEL}>Workouts</h2>
            {!trainerReady ? <p className="min-w-0 flex-1 text-sm text-muted max-sm:order-last max-sm:basis-full">Connect the trainer to ride.</p> : null}
            <label className={`${SECONDARY} cursor-pointer focus-within:outline-2 focus-within:outline-accent`}>
              Import .zwo
              <input type="file" accept=".zwo" multiple className="sr-only" onChange={e => void onImport(e)} />
            </label>
          </div>
          {importErrors.length > 0 ? (
            <div role="alert" className="flex flex-col gap-1 rounded-2xl border border-out bg-panel p-4 text-sm">
              <span className="font-semibold text-out">Some files could not be imported</span>
              <ul className="flex flex-col gap-1 text-fg">
                {importErrors.map(err => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {plan.status === 'error' ? (
            <p className="text-sm text-muted">Could not reach the training plan at {settings?.planUrl}. Is workdesk running?</p>
          ) : null}
          <ul className={LIST_CARD}>
            {plan.ride ? (
              <li aria-label="From your plan" className={`${LIST_ROW} rounded-t-2xl bg-[color-mix(in_oklab,var(--accent)_8%,transparent)]`}>
                <MiniProfile workout={plan.ride.workout} ftp={(settings ?? DEFAULT_SETTINGS).ftp} />
                <div className="flex min-w-0 flex-grow flex-col gap-1">
                  <span className="text-sm font-semibold text-accent">From your plan, {planDay(plan.ride.date)}</span>
                  <span className="text-lg font-semibold">{plan.ride.workout.name}</span>
                  <span className="text-sm text-muted">{Math.round(plan.ride.workout.totalSec / 60)} min</span>
                </div>
                <button type="button" className={RIDE} aria-label={`Ride ${plan.ride.workout.name} from your plan`} disabled={rideDisabled} onClick={() => void ride(plan.ride!.workout)}>
                  Ride
                </button>
              </li>
            ) : null}
            {workouts.map(w => (
              <li key={w.id} className={LIST_ROW}>
                <MiniProfile workout={w} ftp={(settings ?? DEFAULT_SETTINGS).ftp} />
                <div className="flex min-w-0 flex-grow flex-col gap-1">
                  <span className="text-lg font-semibold">{w.name}</span>
                  <span className="text-sm text-muted">{Math.round(w.totalSec / 60)} min</span>
                </div>
                {isBuiltin(w.id) ? null : confirmDelete === w.id ? (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted">Delete this workout?</span>
                    <button type="button" className={DANGER} onClick={() => void onDelete(w.id)}>
                      Yes, delete
                    </button>
                    <button type="button" className={SECONDARY} onClick={() => setConfirmDelete(null)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button type="button" className={GHOST} aria-label={`Delete ${w.name}`} onClick={() => setConfirmDelete(w.id)}>
                    Delete
                  </button>
                )}
                <button type="button" className={RIDE} aria-label={`Ride ${w.name}`} disabled={rideDisabled} onClick={() => void ride(w)}>
                  Ride
                </button>
              </li>
            ))}
            <li className={LIST_ROW}>
              <div className={`${PROFILE_SIZE} flex items-center justify-center rounded-lg border border-dashed border-border text-[13px] text-muted`}>
                no target
              </div>
              <div className="flex min-w-0 flex-grow flex-col gap-1">
                <span className="text-lg font-semibold">Free ride</span>
                <span className="text-sm text-muted">ERG off, virtual gears</span>
              </div>
              <button type="button" className={RIDE} aria-label="Ride Free ride" disabled={rideDisabled} onClick={() => void ride(null)}>
                Ride
              </button>
            </li>
          </ul>
        </section>
      </div>

      <ActivityOverview ftp={(settings ?? DEFAULT_SETTINGS).ftp} onOpen={onOpenRide} onShowAll={onShowAllRides} />

      <footer className="mt-auto text-[13px] text-muted">
        Works in Chrome or Edge. Rides are saved in this browser and can be exported as .fit for Strava.
      </footer>
    </main>
  )
}
