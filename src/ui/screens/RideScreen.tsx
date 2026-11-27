import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BUTTON_SECONDARY } from '../components/buttons'
import type { SessionView } from '../../engine/session'
import { GEARS } from '../../gears/gears'
import { useShortcuts } from '../../keys/useShortcuts'
import type { Position } from '../../physics/speed'
import type { RideController, RideSnapshot } from '../../ride/controller'
import { useRide } from '../../ride/useRide'
import type { Ride } from '../../storage/rides'
import type { Settings } from '../../storage/settings'
import type { Workout } from '../../workout/types'
import { BlockProgress } from '../components/BlockProgress'
import { GearCard } from '../components/GearCard'
import { HeartRateCard } from '../components/HeartRateCard'
import { PowerPanel } from '../components/PowerPanel'
import { useCountdownSound } from '../components/useCountdownSound'
import { useSpokenCues } from '../components/useSpokenCues'
import { RideGate, type GateState } from '../components/RideGate'
import { ShortcutBar } from '../components/ShortcutBar'
import { ShortcutHelp } from '../components/ShortcutHelp'
import { StatCard } from '../components/StatCard'
import { WorkoutProfile } from '../components/WorkoutProfile'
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
}

const POSITION_LABEL: Record<Position, string> = { hoods: 'Hoods', drops: 'Drops', aero: 'Aero bars' }

const pad = (n: number) => String(n).padStart(2, '0')

function clock(sec: number): string {
  const s = Math.max(0, sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

function duration(sec: number): string {
  if (sec % 60 === 0) return `${sec / 60} min`
  if (sec < 60) return `${sec} s`
  return `${clock(sec)} min`
}

function blockLine(view: SessionView, workout: Workout, ftp: number): string {
  const where = `Block ${view.blockIndex + 1} of ${workout.blocks.length}`
  const b = view.block
  if (b.kind === 'free' && b.ftpTest) return `${where}, FTP test, hold your best steady effort`
  if (b.kind === 'free') return `${where}, free riding`
  if (b.kind === 'ramp') return `${where}, ramp ${Math.round(b.powerLow * ftp)} to ${Math.round(b.powerHigh * ftp)} W`
  return `${where} at ${view.targetW} W`
}

function nextLine(view: SessionView): string {
  const next = view.next
  if (!next) return 'Last block'
  const dur = duration(next.block.durationSec)
  if (next.targetW === null) return `Next: ${dur} free riding`
  const cur = view.targetW
  const word = cur === null || next.targetW === cur ? 'steady' : next.targetW < cur ? 'easy' : 'hard'
  return `Next: ${dur} ${word} at ${next.targetW} W`
}

// The ready popup: what the ride is, then one line per device.
function readyInfo(
  c: RideController, connection: RideSnapshot['connection'], view: SessionView | null, workout: Workout | null,
): { summary: string; devices: { label: string; connected: boolean }[] } {
  let summary = 'ERG off, virtual gears'
  if (workout && view) {
    const length = `${Math.round(workout.totalSec / 60)} min`
    summary = view.targetW === null ? `${length}, starts with free riding` : `${length}, starts at ${view.targetW} W`
  }
  const devices = [
    { label: `${c.trainerName} ${connection}`, connected: connection === 'connected' },
    c.hrName
      ? { label: `${c.hrName} connected`, connected: true }
      : { label: 'Heart rate not connected, optional', connected: false },
  ]
  return { summary, devices }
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

function Banner({ tone, role, children }: { tone: 'warn' | 'info'; role?: 'alert'; children: ReactNode }) {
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

export function RideScreen({ controller, settings, onFinish, onReconnect, onCancel }: Props) {
  const snap = useRide(controller)!
  const [helpOpen, setHelpOpen] = useState(false)
  useCountdownSound(snap.session, settings.blockSound)
  useSpokenCues(snap, settings.spokenCues)
  const [releaseDismissed, setReleaseDismissed] = useState(false)
  const [reconnecting, setReconnecting] = useState(false)
  const [reconnectError, setReconnectError] = useState<string | null>(null)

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

  function reconnect() {
    setReconnectError(null)
    setReconnecting(true)
    onReconnect()
      .catch((e: unknown) => setReconnectError(`Could not reconnect: ${e instanceof Error ? e.message : 'unknown error'}`))
      .finally(() => setReconnecting(false))
  }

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
    <div className="flex min-h-screen flex-col gap-6 bg-bg px-10 pt-8 pb-6 text-fg">
      {gateOpen ? null : releaseBanner}

      <header className="flex items-center justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h1 data-part="ride-title" className="font-numeric text-[26px] font-semibold">{workout ? controller.name : 'Free ride'}</h1>
          <span className="text-[15px] text-muted">
            {view && workout ? blockLine(view, workout, settings.ftp) : 'Flat road, virtual gears'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Pill strong={erg}>
            <Dot on={erg} />
            {erg ? `ERG ${snap.targetW} W` : 'ERG off'}
          </Pill>
          <Pill>
            <span
              aria-hidden="true"
              data-part="chip-dot"
              className={`size-2 rounded-full ${disconnected ? 'bg-out' : snap.connection === 'connected' ? 'bg-in-range' : 'bg-near'}`}
            />
            {controller.trainerName}
          </Pill>
          {controller.hrName ? <Pill>{controller.hrName}</Pill> : null}
        </div>
      </header>

      <main className="grid grow grid-cols-3 gap-5">
        <div className="col-span-2 flex">
          <div className="flex grow flex-col [&>section]:grow">
            <PowerPanel snapshot={snap} settings={settings} />
          </div>
        </div>
        <section className="flex flex-col gap-5">
          {gears || !view ? (
            <div className="flex grow flex-col [&>div]:grow">
              <GearCard gear={snap.gear} total={GEARS.length} session={view} adjust={snap.adjust}
                testAvgW={snap.ftpTest ? snap.ftpTest.avgW : undefined} />
            </div>
          ) : (
            <div className="theme-card flex grow flex-col justify-between rounded-[20px] bg-panel px-7 py-6">
              <span data-part="label" className={LABEL}>Interval left</span>
              <span data-readout="interval" className="theme-big font-numeric text-[88px] font-bold leading-none">
                {clock(Math.ceil(view.blockLeftMs / 1000))}
              </span>
              <BlockProgress block={view.block} blockLeftMs={view.blockLeftMs} />
              <span className="text-[15px] text-muted">{nextLine(view)}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-5">
            <HeartRateCard hr={snap.hr} zone={snap.hrZone} />
            <StatCard label="Cadence" value={snap.cadence} />
            <StatCard label="Speed" value={snap.speedKmh.toFixed(1)} unit="km/h" badge={POSITION_LABEL[snap.position]} />
            <StatCard label="Distance" value={snap.distanceKm.toFixed(1)} unit="km" />
          </div>
        </section>
      </main>

      <section className="flex flex-col gap-2.5">
        <div data-part="ride-times" className="flex justify-between text-[15px] text-muted">
          {view && workout ? (
            <>
              <span>
                Elapsed <strong className="text-fg">{clock(Math.floor(view.elapsedMs / 1000))}</strong>
              </span>
              <span>
                Left <strong className="text-fg">{clock(Math.ceil((workout.totalSec * 1000 - view.elapsedMs) / 1000))}</strong>
              </span>
            </>
          ) : (
            <span>
              Elapsed <strong className="text-fg">{clock(snap.rideSec)}</strong>
            </span>
          )}
          {snap.laps.length > 0 ? <span>Lap {snap.laps.length + 1}</span> : null}
        </div>
        {view && workout ? <WorkoutProfile workout={workout} ftp={settings.ftp} elapsedMs={view.elapsedMs} /> : null}
      </section>

      <ShortcutBar bindings={settings.shortcuts} mode={snap.mode} gears={gears} hasWorkout={workout !== null}
        targetStepW={settings.targetStepW} sessionStepPct={settings.sessionStepPct} />
      {gateOpen ? (
        <RideGate
          state={gateState}
          rideName={workout ? controller.name : 'Free ride'}
          {...readyInfo(controller, snap.connection, view, workout)}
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
          suspended={helpOpen}
        />
      ) : null}
      <ShortcutHelp bindings={settings.shortcuts} open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
