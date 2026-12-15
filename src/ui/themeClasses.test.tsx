import { render } from '@testing-library/react'
import { createSimulatedTrainer } from '../devices/simulated'
import { GEARS } from '../gears/gears'
import { RideController } from '../ride/controller'
import { resetDb } from '../storage/db'
import type { SessionView } from '../engine/session'
import type { RideSnapshot } from '../ride/controller'
import { DEFAULT_SETTINGS } from '../storage/settings'
import type { Workout } from '../workout/types'
import { BlockProgress } from './components/BlockProgress'
import { GearCard } from './components/GearCard'
import { HeartRateCard } from './components/HeartRateCard'
import { MarginBar } from './components/MarginBar'
import { PowerPanel } from './components/PowerPanel'
import { RideGate, type GateState } from './components/RideGate'
import { ShortcutBar } from './components/ShortcutBar'
import { StatCard } from './components/StatCard'
import { WorkoutProfile } from './components/WorkoutProfile'
import { RideScreen } from './screens/RideScreen'

// Dark and Cryo style the ride components through their class names only. The theme hooks for Insert Coin are data
// attributes, so adding them must leave every class name as it was. This snapshot was taken before the hooks existed.

// The ERG assists are off: the test moves the clock 30 s without the simulated trainer's timer sending a cadence,
// which would ease ERG off and pause the ride.
const settings = { ...DEFAULT_SETTINGS, ftp: 236, softStart: false, ergBailout: false, autoPause: false }
const workout: Workout = {
  id: 'w', name: 'Tempo', description: '', totalSec: 300,
  blocks: [
    { kind: 'steady', durationSec: 60, power: 0.5 },
    { kind: 'ramp', durationSec: 120, powerLow: 0.6, powerHigh: 0.9 },
    { kind: 'free', durationSec: 120 },
  ],
}
const session: SessionView = {
  blockIndex: 0, block: workout.blocks[0], blockLeftMs: 30_000, elapsedMs: 30_000, targetW: 118,
  next: { block: workout.blocks[1], targetW: 142 }, upcoming: [], warning: null, finished: false,
} as SessionView
const snap: RideSnapshot = {
  session, mode: 'erg', paused: false, connection: 'connected',
  wattsAvg: 130, wattsNow: 130, targetW: 118, margin: 'near',
  cadence: 90, cadenceRange: null, cadenceState: null, hr: 148, hrZone: 3, hrConnection: 'connected', ergAssist: null, autoPaused: false, speedKmh: 30, distanceKm: 1, position: 'hoods',
  gear: GEARS[11], rideSec: 30, laps: [], sessionAvgW: 120, intervalAvgW: 125, loadReleaseFailed: false, finished: false, begun: true, blockOffsetW: 0, sessionPercent: 0, adjust: null, lastBlock: null, ftpTest: null,
}

function classes(el: Element): string[] {
  return [el, ...el.querySelectorAll('*')].map((e) => `${e.tagName.toLowerCase()}: ${e.getAttribute('class') ?? ''}`)
}

const gateProps = {
  rideName: 'Tempo', summary: '5 min, starts at 118 W', devices: [{ label: 'Simulated trainer connected', connected: true }],
  elapsed: '0:30', left: '4:30', reconnecting: false, reconnectError: null, onStart: () => {}, onEnd: () => {},
  onCancel: () => {}, notBegun: false, onReconnect: () => {}, suspended: false,
}

describe('class names of the ride components', () => {
  it.each([
    ['PowerPanel', <PowerPanel snapshot={snap} settings={settings} />],
    ['PowerPanel without power', <PowerPanel snapshot={{ ...snap, wattsAvg: null, margin: null }} settings={settings} />],
    ['MarginBar', <MarginBar watts={130} targetW={118} marginPct={5} />],
    ['BlockProgress', <BlockProgress block={workout.blocks[0]} blockLeftMs={30_000} />],
    ['WorkoutProfile', <WorkoutProfile workout={workout} ftp={236} elapsedMs={90_000} />],
    ['StatCard', <StatCard label="Speed" value="30.0" unit="km/h" />],
    ['HeartRateCard active', <HeartRateCard hr={148} zone={3} />],
    ['HeartRateCard with zone fill', <HeartRateCard hr={148} zone={3} zoneFill={0.7} />],
    ['HeartRateCard idle', <HeartRateCard hr={null} zone={null} />],
    ['GearCard', <GearCard gear={GEARS[11]} total={GEARS.length} session={session} />],
    ['ShortcutBar', <ShortcutBar bindings={settings.shortcuts} mode="erg" gears={false} hasWorkout />],
  ])('%s keeps its class names', (_name, ui) => {
    const { container } = render(ui)
    expect(classes(container)).toMatchSnapshot()
  })

  it.each<GateState>(['ready', 'paused', 'restored', 'disconnected'])('RideGate %s keeps its class names', (state) => {
    render(<RideGate state={state} {...gateProps} />)
    expect(classes(document.body)).toMatchSnapshot()
  })
})

describe('class names of the ride screen', () => {
  it.each([['workout', workout], ['free ride', null]] as const)('keeps its class names with a %s', async (_name, w) => {
    await resetDb()
    let clock = 0
    const sim = createSimulatedTrainer({ now: () => clock })
    const c = new RideController({ trainer: sim, settings, workout: w, now: () => clock })
    await c.start()
    await c.tick()
    clock = 30_000
    await c.tick()
    const { container, unmount } = render(
      <RideScreen controller={c} settings={settings} onFinish={() => {}} onReconnect={async () => {}} onCancel={() => {}} />,
    )
    expect(classes(container)).toMatchSnapshot()
    unmount()
    await c.dispose()
    await sim.disconnect()
  })
})
