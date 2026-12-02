import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { DANGER, GHOST, LABEL, PRIMARY, RIDE, SECONDARY, TITLE_ROW } from './startStyles'
import { ActivityOverview } from '../components/ActivityOverview'
import { connectTrainer as connectFtms, reconnectTrainer as reconnectFtms } from '../../devices/ftms'
import { connectHeartRate as connectHrm, reconnectHeartRate as reconnectHrm } from '../../devices/heartRate'
import { createSimulatedTrainer } from '../../devices/simulated'
import { createSimulatedHeartRate, SIMULATED_HR_ID } from '../../devices/simulatedHeartRate'
import type { ConnectionState, HeartRateDevice, TrainerDevice } from '../../devices/types'
import { activeRide, finishRide, type Ride, listRides } from '../../storage/rides'
import { greeting, initials } from '../../profile/rider'
import { weekTime, weekTotals, type WeekTotals } from '../../metrics/week'
import { BUTTON_GHOST, BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/buttons'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../../storage/settings'
import { deleteWorkout, listWorkouts, saveWorkout } from '../../storage/workouts'
import { BUILTIN_WORKOUTS, isBuiltin } from '../../workout/builtin'
import type { Workout } from '../../workout/types'
import { parseZwo, ZwoError } from '../../workout/zwo'
import { fetchPlannedRide, localDay, type PlannedRide } from '../../workout/plan'
import { formatDay, formatDuration } from '../../metrics/rideStats'
import { DeviceIcon, type DeviceIconKind } from '../components/DeviceIcon'
import { MiniProfile } from '../components/MiniProfile'
import { WorkoutDialog } from '../components/WorkoutDialog'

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

// Simulated devices are offered in every build, so a rider can try the app without a trainer. The switch in the header
// and the device controls ("Simulated trainer") show when they are on.
function simulating(s: Settings): boolean {
  return s.simulateDevices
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

// A small button inside the device control, so the control stays as low as the other header controls.
const DEVICE_BUTTON = 'inline-flex min-h-8 items-center rounded-[8px] px-3 text-[13px] font-semibold whitespace-nowrap'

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
  // A low control for the header, framed like the switch and buttons beside it: the icon colour says connected, the
  // name is the device once one is connected, and the full state is there for screen readers.
  return (
    <div role="group" aria-label={props.title} data-simulated={props.simulated || undefined}
      className={`flex max-w-full flex-col gap-1${props.simulated ? ' opacity-50' : ''}`}>
      <div className="flex min-h-10 items-center gap-2.5 rounded-[10px] border border-border bg-panel-raised pr-1 pl-3 text-sm font-semibold text-fg">
        <DeviceIcon kind={props.icon} connected={connected} size="size-5" />
        <span data-part="device-name" aria-hidden="true" className="truncate">{connected ? props.device?.name : props.title}</span>
        <span className="sr-only">{status}</span>
        {props.simulated ? <span className="pr-2" /> : connected || props.disconnecting ? (
          <button type="button" className={`${BUTTON_GHOST} ${DEVICE_BUTTON}`} disabled={props.disconnecting || props.locked} onClick={props.onDisconnect}>
            Disconnect
          </button>
        ) : (
          <button type="button" className={`${BUTTON_PRIMARY} ${DEVICE_BUTTON}`} disabled={!props.canConnect || props.locked || props.state === 'connecting'} onClick={props.onConnect}>
            Connect
          </button>
        )}
      </div>
      {props.error ? <p role="alert" className="max-w-72 text-sm text-out">{props.error}</p> : null}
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
  const [week, setWeek] = useState<{ totals: WeekTotals; last: Ride | null } | null>(null)
  useEffect(() => {
    let live = true
    listRides().then((rides) => {
      if (!live) return
      const done = rides.filter((r) => r.status === 'done').sort((a, b) => b.startedAt - a.startedAt)
      setWeek({ totals: weekTotals(rides, openedAt), last: done[0] ?? null })
    }, () => {})
    return () => { live = false }
  }, [openedAt])
  const [workouts, setWorkouts] = useState<Workout[]>([])
  const [resumable, setResumable] = useState<Ride | null>(null)
  const [trainer, setTrainer] = useState<{ device: TrainerDevice; connect: ConnectTrainer; remember: boolean } | null>(null)
  const [hr, setHr] = useState<HeartRateDevice | null>(null)
  const [connecting, setConnecting] = useState<{ trainer: boolean; hr: boolean }>({ trainer: false, hr: false })
  const [deviceError, setDeviceError] = useState<{ trainer: string | null; hr: string | null }>({ trainer: null, hr: null })
  const [importErrors, setImportErrors] = useState<string[]>([])
  // The workout shown in the detail popup, and the card buttons that get focus back when it closes.
  const [detail, setDetail] = useState<Workout | null>(null)
  const openers = useRef(new Map<string, HTMLButtonElement>())
  const refocus = useRef<string | null>(null)
  // Focus goes back to the card once the popup is gone; while it is mounted, its focus guard would take it back.
  useEffect(() => {
    if (detail || !refocus.current) return
    openers.current.get(refocus.current)?.focus()
    refocus.current = null
  }, [detail])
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

  // Deletes from the details popup. The card is gone afterwards, so focus does not go back to it.
  async function onDelete(id: string) {
    await deleteWorkout(id)
    refocus.current = null
    setDetail(null)
    await reloadWorkouts()
  }

  const rideDisabled = !trainerReady || starting || disconnecting.trainer
  const simOn = settings !== null && simulating(settings)

  const ftp = (settings ?? DEFAULT_SETTINGS).ftp
  const next = plan.ride?.workout ?? null
  // With a training plan the next ride leads the page in a large card beside the week. Without one there is nothing to
  // lead with: the week becomes a strip and the free ride a card among the workouts.
  const withPlan = !!settings?.planUrl

  return (
    <main className="flex min-h-screen flex-col gap-8 bg-bg px-6 py-10 text-fg lg:px-14">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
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
            <h1 data-part="app-title" className="font-numeric text-[28px] leading-tight font-bold">Pain Cave</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[15px] text-muted">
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
          {settings ? (
            <span className="px-1">
              FTP <strong className="text-fg">{settings.ftp} W</strong>
            </span>
          ) : null}
          <SimulateSwitch on={simOn} disabled={!settings || starting} onChange={onSimulate} />
          <button type="button" className={SECONDARY} onClick={onSettings}>
            Settings
          </button>
        </div>
        {!hasBluetooth ? <p className="basis-full text-sm text-near">Use Chrome or Edge to connect your trainer.</p> : null}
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

      {withPlan ? (
      <div className="flex flex-wrap gap-6">
        {/* The next ride: the session from the plan, or a free ride without one. The free ride is always one click away here. */}
        <section aria-label="Next ride"
          className={`theme-card flex min-w-0 flex-[999_1_40rem] flex-col gap-6 rounded-3xl bg-panel p-8 ${next ? 'border border-accent' : 'justify-center'}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-2">
              {next && plan.ride ? (
                <>
                  <span className="text-sm font-semibold text-accent">From your plan, {planDay(plan.ride.date)}</span>
                  <h2 className="font-numeric text-[36px] leading-tight font-bold">{next.name}</h2>
                  <span className="text-base text-muted">{Math.round(next.totalSec / 60)} min</span>
                </>
              ) : (
                <>
                  <span className="text-sm font-semibold text-muted">Ride now</span>
                  <h2 className="font-numeric text-[36px] leading-tight font-bold">Free ride</h2>
                  <span className="text-base text-muted">ERG off, virtual gears</span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {!trainerReady ? <span className="text-sm text-muted">Connect the trainer to ride.</span> : null}
              {next ? (
                <button type="button" className={`${SECONDARY} min-h-14 px-5 text-base`} aria-label="Ride Free ride" disabled={rideDisabled} onClick={() => void ride(null)}>
                  Free ride
                </button>
              ) : null}
              {next ? (
                <button type="button" className={`${RIDE} min-h-14 px-10 text-lg`} aria-label={`Ride ${next.name} from your plan`} disabled={rideDisabled} onClick={() => void ride(next)}>
                  Ride
                </button>
              ) : (
                <button type="button" className={`${RIDE} min-h-14 px-10 text-lg`} aria-label="Ride Free ride" disabled={rideDisabled} onClick={() => void ride(null)}>
                  Ride
                </button>
              )}
            </div>
          </div>
          {next ? <MiniProfile workout={next} ftp={ftp} size="h-24 w-full" /> : null}
          {plan.status === 'error' ? (
            <p className="text-sm text-muted">Could not reach the training plan at {settings?.planUrl}. Is workdesk running?</p>
          ) : null}
        </section>

        <WeekPanel week={week} />
      </div>
      ) : (
        <WeekPanel week={week} wide />
      )}

      <section className="flex flex-col gap-3">
        <div className={`${TITLE_ROW} flex-wrap max-sm:h-auto max-sm:min-h-10`}>
          <h2 className={LABEL}>Workouts</h2>
          {!withPlan && !trainerReady ? <span className="ml-auto text-sm text-muted">Connect the trainer to ride.</span> : null}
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
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
          {withPlan ? null : (
            <li className="theme-card flex flex-col gap-4 rounded-2xl border border-transparent bg-panel p-5">
              {/* A free ride has no targets: one low flat bar, as a free block shows in a workout profile. */}
              <div aria-hidden="true" className="flex h-14 w-full items-end">
                <div className="h-[40%] w-full bg-muted" />
              </div>
              <div className="flex grow flex-col gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h3 className="text-[17px] font-semibold">Free ride</h3>
                  <span className="text-sm text-muted">ERG off, virtual gears</span>
                </div>
                <div className="mt-auto flex items-center justify-end gap-2">
                  <button type="button" className={RIDE} aria-label="Ride Free ride" disabled={rideDisabled} onClick={() => void ride(null)}>
                    Ride
                  </button>
                </div>
              </div>
            </li>
          )}
          {workouts.map(w => (
            <li
              key={w.id}
              // A click anywhere on the card opens the details, except on its own buttons.
              onClick={e => {
                if (!(e.target as HTMLElement).closest('button')) setDetail(w)
              }}
              className="theme-card group flex cursor-pointer flex-col gap-4 rounded-2xl border border-transparent bg-panel p-5 transition duration-150 ease-out hover:border-accent hover:bg-[color-mix(in_oklab,var(--panel)_92%,var(--fg))] motion-reduce:transition-none"
            >
              <MiniProfile workout={w} ftp={ftp} size="h-14 w-full" />
              {/* Name on its own line and the buttons on one line at the bottom, so every card keeps the same shape. */}
              <div className="flex grow flex-col gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[17px] font-semibold transition-colors duration-150 group-hover:text-accent motion-reduce:transition-none">{w.name}</span>
                  <span className="text-sm text-muted">{Math.round(w.totalSec / 60)} min</span>
                </div>
                <div className="mt-auto flex items-center justify-end gap-2">
                  <button
                    type="button"
                    ref={el => {
                      if (el) openers.current.set(w.id, el)
                      else openers.current.delete(w.id)
                    }}
                    className={`${GHOST} mr-auto`}
                    aria-label={`Show ${w.name}`}
                    onClick={() => setDetail(w)}
                  >
                    Details
                  </button>
                  <button type="button" className={RIDE} aria-label={`Ride ${w.name}`} disabled={rideDisabled} onClick={() => void ride(w)}>
                    Ride
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {detail ? (
        <WorkoutDialog
          workout={detail}
          ftp={ftp}
          rideDisabled={rideDisabled}
          rideHint={trainerReady ? null : 'Connect the trainer to ride.'}
          onRide={() => {
            setDetail(null)
            void ride(detail)
          }}
          onDelete={isBuiltin(detail.id) ? undefined : () => onDelete(detail.id)}
          onClose={() => {
            refocus.current = detail.id
            setDetail(null)
          }}
        />
      ) : null}

      <ActivityOverview ftp={ftp} onOpen={onOpenRide} onShowAll={onShowAllRides} />

      <footer className="mt-auto flex flex-wrap justify-between gap-x-6 gap-y-1 text-[13px] text-muted">
        <span>Works in Chrome or Edge. Rides are saved in this browser and can be exported as .fit for Strava.</span>
        <span>{__APP_RELEASE_DATE__ ? `Version ${__APP_VERSION__}, ${__APP_RELEASE_DATE__}` : `Version ${__APP_VERSION__}`}</span>
      </footer>
    </main>
  )
}

function WeekStat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="font-numeric text-[26px] leading-none font-bold whitespace-nowrap">
        {value}
        {unit ? <span className="text-base font-semibold text-muted"> {unit}</span> : null}
      </span>
    </div>
  )
}

// This week's totals and the last finished ride, beside the next ride.
// `wide`: one strip over the full width (no plan), with the stats and the last ride side by side.
function WeekPanel({ week, wide = false }: { week: { totals: WeekTotals; last: Ride | null } | null; wide?: boolean }) {
  const t = week?.totals
  const last = week?.last ?? null
  const lastStats = last
    ? [
        formatDuration(last.durationSec),
        last.distanceM != null ? `${(last.distanceM / 1000).toFixed(1)} km` : null,
        last.avgPowerW != null ? `${last.avgPowerW} W` : null,
        last.avgHr != null ? `${last.avgHr} bpm` : null,
      ].filter(Boolean).join(', ')
    : ''
  return (
    <section aria-label="This week" className={wide
      ? 'theme-card flex flex-wrap items-center gap-x-12 gap-y-4 rounded-3xl bg-panel px-7 py-5'
      : 'theme-card flex flex-[1_1_22rem] flex-col gap-5 rounded-3xl bg-panel p-7'}>
      <h2 className={LABEL}>This week</h2>
      {t && t.rides === 0 ? <p className="text-muted">No rides yet this week</p> : null}
      {t && t.rides > 0 ? (
        <div className={wide ? 'flex gap-10' : 'grid grid-cols-3 gap-3'}>
          <WeekStat label="Rides" value={String(t.rides)} />
          <WeekStat label="Time" value={weekTime(t.sec)} />
          <WeekStat label="Distance" value={(t.distanceM / 1000).toFixed(1)} unit="km" />
        </div>
      ) : null}
      {last ? (
        <div role="group" aria-label="Last ride" className={wide
          ? 'flex flex-col gap-1 border-border sm:border-l sm:pl-12'
          : 'flex flex-col gap-1 border-t border-border pt-4'}>
          <span className="text-[13px] text-muted">Last ride</span>
          <span className="font-semibold">{last.name}, {formatDay(last.startedAt)}</span>
          <span className="text-sm text-muted">{lastStats}</span>
        </div>
      ) : null}
    </section>
  )
}
