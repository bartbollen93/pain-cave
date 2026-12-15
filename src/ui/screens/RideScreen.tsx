import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BUTTON_SECONDARY } from '../components/buttons'
import type { SessionView } from '../../engine/session'
import { reconnectHeartRate as reconnectHrm } from '../../devices/heartRate'
import type { ConnectionState, HeartRateDevice } from '../../devices/types'
import { GEARS } from '../../gears/gears'
import { POSITIONS } from '../../physics/bikes'
import { useShortcuts } from '../../keys/useShortcuts'
import type { RideController, RideSnapshot } from '../../ride/controller'
import { watchHeartRate } from '../../ride/hrRecovery'
import { useRide } from '../../ride/useRide'
import type { Ride } from '../../storage/rides'
import type { Settings } from '../../storage/settings'
import type { Workout } from '../../workout/types'
import { BlockProgress } from '../components/BlockProgress'
import { CadenceCard } from '../components/CadenceCard'
import { GearCard } from '../components/GearCard'
import { HeartRateCard } from '../components/HeartRateCard'
import { PowerPanel } from '../components/PowerPanel'
import { UpNextList } from '../components/UpNextList'
import { useCountdownSound } from '../components/useCountdownSound'
import { RideGate, type GateState } from '../components/RideGate'
import { ShortcutBar } from '../components/ShortcutBar'
import { ShortcutHelp } from '../components/ShortcutHelp'
import { StatCard } from '../components/StatCard'
import { TouchControls } from '../components/TouchControls'
import { WorkoutProfile } from '../components/WorkoutProfile'
import { hrZoneFill, hrZoneUppers } from '../../metrics/zones'
import { useIdleCursor } from '../components/useIdleCursor'
import { LABEL } from '../components/zoneClasses'

type Props = {
  controller: RideController
  settings: Settings
  // loadReleaseFailed: the last load release was not confirmed, so the summary can keep warning.
  onFinish: (ride: Ride, loadReleaseFailed: boolean) => void
  // Runs from the click on "Reconnect trainer", so the Bluetooth connection gets its user gesture.
  onReconnect: () => Promise<void>
  // Cancel on the ready popup: leave before the ride began. No ride is kept.
  onCancel: () => void
  // Finds the remembered strap again without the picker, for a strap that dropped during the ride.
  reconnectHeartRate?: (id: string) => Promise<HeartRateDevice | null>
  // Runs from the click on the heart rate button, so the Bluetooth picker gets its user gesture.
  // Without it the ride screen offers no strap button.
  onConnectHr?: () => Promise<void>
}


const pad = (n: number) => String(n).padStart(2, '0')

// Buttons set their own pointer cursor, so the hidden cursor has to reach every element under the root.
const HIDE_CURSOR = ' cursor-none [&_*]:cursor-none'

function clock(sec: number): string {
  const s = Math.max(0, sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

function blockLine(view: SessionView, workout: Workout, ftp: number): string {
  const b = view.block
  const cadence = b.cadence ? `, cadence ${b.cadence.low} to ${b.cadence.high}` : ''
  return `${blockWhat(view, workout, ftp)}${cadence}`
}

function blockWhat(view: SessionView, workout: Workout, ftp: number): string {
  const where = `Block ${view.blockIndex + 1} of ${workout.blocks.length}`
  const b = view.block
  if (b.kind === 'free' && b.ftpTest) return `${where}, FTP test, hold your best steady effort`
  if (b.kind === 'free') return `${where}, free riding`
  if (b.kind === 'ramp') return `${where}, ramp ${Math.round(b.powerLow * ftp)} to ${Math.round(b.powerHigh * ftp)} W`
  return `${where} at ${view.targetW} W`
}

// The ready popup: what the ride is, then one line per device.
function readyInfo(
  c: RideController, snap: RideSnapshot, view: SessionView | null, workout: Workout | null,
): { summary: string; devices: { label: string; connected: boolean }[] } {
  let summary = 'ERG off, virtual gears'
  if (workout && view) {
    const length = `${Math.round(workout.totalSec / 60)} min`
    summary = view.targetW === null ? `${length}, starts with free riding` : `${length}, starts at ${view.targetW} W`
  }
  const devices = [
    { label: `${c.trainerName} ${snap.connection}`, connected: snap.connection === 'connected' },
    c.hrName && snap.hrConnection
      ? { label: `${c.hrName} ${snap.hrConnection}`, connected: snap.hrConnection === 'connected' }
      : { label: 'Heart rate not connected, optional', connected: false },
  ]
  return { summary, devices }
}

// One of the ride times under the stats: a small label above a number large enough to read from the saddle.
function RideTime({ name, label, value, end }: { name: 'elapsed' | 'left'; label: string; value: string; end?: boolean }) {
  return (
    <span className={`flex flex-col gap-1.5${end ? ' items-end' : ''}`}>
      <span data-part="label" className={LABEL}>{label}</span>
      <span data-readout={name} className="theme-big font-numeric text-[32px] font-bold leading-none text-fg sm:text-[40px]">{value}</span>
    </span>
  )
}

function ergLabel(snap: RideSnapshot): string {
  if (snap.mode !== 'erg' || snap.targetW === null) return 'ERG off'
  if (snap.ergAssist === 'soft-start') return `ERG easing in to ${snap.targetW} W`
  if (snap.ergAssist === 'bailout') return 'ERG eased off'
  return `ERG ${snap.targetW} W`
}

function ConnectionDot({ state }: { state: ConnectionState }) {
  const tone = state === 'disconnected' ? 'bg-out' : state === 'connected' ? 'bg-in-range' : 'bg-near'
  return <span aria-hidden="true" data-part="chip-dot" className={`size-2 rounded-full ${tone}`} />
}

function Pill({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return (
    <span
      data-part="chip"
      className={`flex items-center gap-2 rounded-full bg-panel-raised px-3.5 py-2 text-sm ${strong ? 'font-semibold text-fg' : 'text-muted'}`}
    >
      {children}
    </span>
  )
}

function Dot({ on }: { on: boolean }) {
  return <span aria-hidden="true" data-part="chip-dot" className={`size-2 rounded-full ${on ? 'bg-accent' : 'border-2 border-muted'}`} />
}

function Banner({ tone, role, children }: { tone: 'warn' | 'info'; role?: 'alert' | 'status'; children: ReactNode }) {
  return (
    <div
      role={role}
      className={`flex flex-wrap items-center gap-4 rounded-2xl px-6 py-3 text-lg ${tone === 'warn' ? 'bg-out text-on-zone' : 'bg-panel-raised text-fg'}`}
    >
      {children}
    </div>
  )
}

const bannerButton = `${BUTTON_SECONDARY} rounded-xl px-4 py-1.5 text-base font-semibold`

// On a touch screen a tap anywhere pauses the ride, the way Space does on a keyboard. Only touch counts, so a
// mouse click on a laptop does nothing. A scroll gesture ends without a click, so scrolling never pauses.
// Taps on controls (the banner's Dismiss) keep their own meaning. Resuming stays with the popup's Resume button.
function useTapToPause(active: boolean, pause: () => void) {
  const pauseRef = useRef(pause)
  useLayoutEffect(() => {
    pauseRef.current = pause
  })
  useEffect(() => {
    if (!active) return
    let touch = false
    const onPointerDown = (e: PointerEvent) => {
      touch = e.pointerType === 'touch'
    }
    const onClick = (e: MouseEvent) => {
      if (!touch) return
      // The touch controls strip counts as a control, gaps included, so a near miss on a key never pauses.
      if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea, [role="dialog"], [data-part="touch-controls"]')) return
      pauseRef.current()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('click', onClick)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('click', onClick)
    }
  }, [active])
}

export function RideScreen({
  controller, settings, onFinish, onReconnect, onCancel, reconnectHeartRate = reconnectHrm, onConnectHr,
}: Props) {
  const snap = useRide(controller)!
  const reconnectHrRef = useRef(reconnectHeartRate)
  useLayoutEffect(() => {
    reconnectHrRef.current = reconnectHeartRate
  })
  // A dropped strap comes back on its own; a trainer reconnect brings a new controller and a new watcher.
  useEffect(() => watchHeartRate(controller, id => reconnectHrRef.current(id)), [controller])
  const [helpOpen, setHelpOpen] = useState(false)
  useCountdownSound(snap.session, settings.blockSound)
  const [releaseDismissed, setReleaseDismissed] = useState(false)
  const [reconnecting, setReconnecting] = useState(false)
  const [reconnectError, setReconnectError] = useState<string | null>(null)
  const [hrBusy, setHrBusy] = useState(false)
  const [hrError, setHrError] = useState<string | null>(null)

  // A new failure after a dismissed one shows the banner again.
  if (!snap.loadReleaseFailed && releaseDismissed) setReleaseDismissed(false)

  const onFinishRef = useRef(onFinish)
  useLayoutEffect(() => {
    onFinishRef.current = onFinish
  })
  const handedOver = useRef<RideController | null>(null)
  useEffect(() => {
    if (!snap.finished || handedOver.current === controller) return
    handedOver.current = controller
    // finish() returns the ride the controller already finished.
    void controller.finish().then(ride => onFinishRef.current(ride, controller.getSnapshot().loadReleaseFailed))
  }, [snap.finished, controller])

  const toggleHelp = () => setHelpOpen(o => !o)
  const fullscreen = () => {
    const p = document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.()
    p?.catch(() => {})
  }
  // The ride popup is up whenever the ride is paused: before the first Start, after Space and after a disconnect.
  const gateOpen = snap.paused && !snap.finished
  // While the shortcut list is open only its own key works; nothing reaches the trainer behind it.
  // While the ride popup is open only help and fullscreen work (the theme key lives in ThemeShortcut).
  useShortcuts(settings.shortcuts, helpOpen ? { help: toggleHelp } : gateOpen ? { help: toggleHelp, fullscreen } : {
    togglePause: () => void controller.togglePause(),
    up: () => controller.up(),
    down: () => controller.down(),
    bigUp: () => controller.bigUp(),
    bigDown: () => controller.bigDown(),
    nextBlock: () => controller.nextBlock(),
    prevBlock: () => controller.prevBlock(),
    toggleErg: () => controller.toggleErg(),
    cyclePosition: () => controller.cyclePosition(),
    lap: () => controller.lap(),
    fullscreen,
    help: toggleHelp,
  })
  useTapToPause(!gateOpen && !helpOpen, () => void controller.togglePause())
  const cursorHidden = useIdleCursor(settings.hideCursor, settings.hideCursorSec * 1000)

  function reconnect() {
    setReconnectError(null)
    setReconnecting(true)
    onReconnect()
      .catch((e: unknown) => setReconnectError(`Could not reconnect: ${e instanceof Error ? e.message : 'unknown error'}`))
      .finally(() => setReconnecting(false))
  }

  function connectHr() {
    if (!onConnectHr) return
    setHrError(null)
    setHrBusy(true)
    onConnectHr()
      .catch((e: unknown) => {
        // Closing the picker is not an error.
        if (e instanceof DOMException && e.name === 'NotFoundError') return
        setHrError(`Could not connect the heart rate strap: ${e instanceof Error ? e.message : 'unknown error'}`)
      })
      .finally(() => setHrBusy(false))
  }
  const hrAction = !onConnectHr ? null : snap.hrConnection === 'disconnected' ? 'reconnect' : !controller.heartRate ? 'connect' : null

  const workout = controller.workout
  const view = snap.session
  const erg = snap.mode === 'erg' && snap.targetW !== null
  const disconnected = snap.connection === 'disconnected'
  // ERG off, no workout, or a free block in the workout: the gears drive the trainer.
  const gears = snap.mode === 'free' || !view || snap.targetW === null
  const elapsedSec = view && workout ? Math.floor(view.elapsedMs / 1000) : snap.rideSec
  const leftSec = view && workout ? Math.ceil((workout.totalSec * 1000 - view.elapsedMs) / 1000) : null
  const gateState: GateState = disconnected
    ? 'disconnected'
    : snap.begun
      ? 'paused'
      : controller.restored
        ? 'restored'
        : 'ready'
  const releaseBanner =
    snap.loadReleaseFailed && !releaseDismissed ? (
      <Banner tone="warn" role="alert">
        <span className="grow font-semibold">
          The trainer did not confirm the load release. Stop pedalling hard until it eases.
        </span>
        <button type="button" className={bannerButton} onClick={() => setReleaseDismissed(true)}>
          Dismiss
        </button>
      </Banner>
    ) : null

  return (
    <div
      data-cursor={cursorHidden ? 'hidden' : 'shown'}
      className={`flex min-h-screen flex-col gap-4 bg-bg px-4 pt-5 pb-5 text-fg sm:gap-6 sm:px-6 sm:pt-8 sm:pb-6 lg:px-10${cursorHidden ? HIDE_CURSOR : ''}`}
    >
      {gateOpen ? null : releaseBanner}
      {!gateOpen && snap.ergAssist === 'bailout' ? (
        <Banner tone="info" role="status">
          <span className="grow font-semibold">Cadence low, ERG eased off. Spin up to resume.</span>
        </Banner>
      ) : null}

      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex flex-col gap-1">
          <h1 data-part="ride-title" className="font-numeric text-[22px] font-semibold sm:text-[26px]">{workout ? controller.name : 'Free ride'}</h1>
          <span className="text-[15px] text-muted">
            {view && workout ? blockLine(view, workout, settings.ftp) : 'Flat road, virtual gears'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Pill strong={erg}>
            <Dot on={erg} />
            {ergLabel(snap)}
          </Pill>
          <Pill>
            <ConnectionDot state={snap.connection} />
            {controller.trainerName}
          </Pill>
          {controller.hrName && snap.hrConnection ? (
            hrAction === 'reconnect' && !gateOpen ? (
              <button type="button" aria-label="Reconnect heart rate" title="Reconnect heart rate" onClick={connectHr} disabled={hrBusy}
                className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg">
                <Pill>
                  <ConnectionDot state={snap.hrConnection} />
                  {controller.hrName}
                </Pill>
              </button>
            ) : (
              <Pill>
                <ConnectionDot state={snap.hrConnection} />
                {controller.hrName}
              </Pill>
            )
          ) : null}
        </div>
      </header>

      {/* Phone: one column. Tablet: power across the top, the interval card and the stats side by side
          under it. From lg: power in two columns, interval and stats stacked in the third. */}
      <main className="grid grow grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
        <div className="flex sm:col-span-2">
          <div className="flex grow flex-col [&>section]:grow">
            <PowerPanel snapshot={snap} settings={settings} />
          </div>
        </div>
        <section className="flex flex-col gap-4 sm:col-span-2 sm:grid sm:grid-cols-2 sm:gap-5 lg:col-span-1 lg:flex">
          {gears || !view ? (
            <div className="flex grow flex-col [&>div]:grow">
              <GearCard gear={snap.gear} total={GEARS.length} session={view} adjust={snap.adjust}
                testAvgW={snap.ftpTest ? snap.ftpTest.avgW : undefined} />
            </div>
          ) : (
            <div className="theme-card flex grow flex-col justify-between gap-3 rounded-[20px] bg-panel px-5 py-5 sm:px-7 sm:py-6 lg:gap-0">
              <span data-part="label" className={LABEL}>Interval left</span>
              <span data-readout="interval" className="theme-big font-numeric text-[56px] font-bold leading-none">
                {clock(Math.ceil(view.blockLeftMs / 1000))}
              </span>
              <BlockProgress block={view.block} blockLeftMs={view.blockLeftMs} />
              <UpNextList upcoming={view.upcoming} max={3} />
            </div>
          )}
          {/* Heart rate and cadence carry a bar, so the first two cards take a full row each; speed and distance share the last. */}
          <div className="grid grid-cols-2 gap-4 sm:gap-5 [&>*:nth-child(-n+2)]:col-span-2">
            <HeartRateCard hr={snap.hr} zone={snap.hrZone}
              zoneFill={snap.hr === null ? null : hrZoneFill(snap.hr, hrZoneUppers(settings.hrZones))} />
            <CadenceCard cadence={snap.cadence} range={snap.cadenceRange} state={snap.cadenceState} />
            <StatCard label="Speed" value={snap.speedKmh.toFixed(1)} unit="km/h" />
            <StatCard label="Distance" value={snap.distanceKm.toFixed(1)} unit="km" />
          </div>
        </section>
      </main>

      <section className="flex flex-col gap-2.5">
        <div data-part="ride-times" className="flex items-end justify-between gap-4 text-[15px] text-muted">
          <RideTime name="elapsed" label="Elapsed" value={clock(elapsedSec)} />
          {snap.laps.length > 0 ? <span>Lap {snap.laps.length + 1}</span> : null}
          {leftSec !== null ? <RideTime name="left" label="Left" value={clock(leftSec)} end /> : null}
        </div>
        {view && workout ? <WorkoutProfile workout={workout} ftp={settings.ftp} elapsedMs={view.elapsedMs} /> : null}
      </section>

      <ShortcutBar bindings={settings.shortcuts} mode={snap.mode} gears={gears} hasWorkout={workout !== null}
        targetStepW={settings.targetStepW} sessionStepPct={settings.sessionStepPct} />
      <TouchControls mode={snap.mode} gears={gears} hasWorkout={workout !== null}
        gearIndex={snap.gear.index} gearTotal={GEARS.length}
        position={snap.position} positions={POSITIONS.filter(p => settings.cda[p] !== null)}
        targetStepW={settings.targetStepW} sessionStepPct={settings.sessionStepPct}
        onUp={() => controller.up()} onDown={() => controller.down()}
        onBigUp={() => controller.bigUp()} onBigDown={() => controller.bigDown()}
        onPrevBlock={() => controller.prevBlock()} onNextBlock={() => controller.nextBlock()}
        onToggleErg={() => controller.toggleErg()} onLap={() => controller.lap()}
        onCyclePosition={() => controller.cyclePosition()} onFullscreen={fullscreen} />
      {gateOpen ? (
        <RideGate
          state={gateState}
          rideName={workout ? controller.name : 'Free ride'}
          {...readyInfo(controller, snap, view, workout)}
          elapsed={clock(elapsedSec)}
          left={leftSec === null ? null : clock(leftSec)}
          warning={releaseBanner}
          reconnecting={reconnecting}
          reconnectError={reconnectError}
          onStart={() => void controller.togglePause()}
          onEnd={() => void controller.finish()}
          onCancel={onCancel}
          notBegun={!snap.begun && !controller.restored}
          onReconnect={reconnect}
          autoPaused={snap.autoPaused}
          hrAction={hrAction}
          onHr={connectHr}
          hrBusy={hrBusy}
          hrError={hrError}
          suspended={helpOpen}
          sound={settings.blockSound}
        />
      ) : null}
      <ShortcutHelp bindings={settings.shortcuts} open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
