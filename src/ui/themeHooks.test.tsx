import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createSimulatedTrainer } from '../devices/simulated'
import type { SessionView } from '../engine/session'
import { GEARS } from '../gears/gears'
import { RideController, type RideSnapshot } from '../ride/controller'
import { resetDb } from '../storage/db'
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

// Stable hooks for theme CSS: data attributes, never Tailwind size classes or test ids.

// The ERG assists are off: the test moves the clock 30 s without the simulated trainer's timer sending a cadence,
// which would ease ERG off and pause the ride.
const settings = { ...DEFAULT_SETTINGS, ftp: 236, softStart: false, ergBailout: false, autoPause: false }
const workout: Workout = {
  id: 'w', name: 'Tempo', description: '', totalSec: 300,
  blocks: [
    { kind: 'steady', durationSec: 60, power: 0.5 },
    { kind: 'steady', durationSec: 120, power: 0.8 },
    { kind: 'free', durationSec: 120 },
  ],
}
const session = {
  blockIndex: 0, block: workout.blocks[0], blockLeftMs: 30_000, elapsedMs: 30_000, targetW: 118,
  next: { block: workout.blocks[1], targetW: 189 }, upcoming: [], warning: null, finished: false,
} as SessionView
const snap: RideSnapshot = {
  session, mode: 'erg', paused: false, connection: 'connected',
  wattsAvg: 130, wattsNow: 130, targetW: 118, margin: 'near',
  cadence: 90, cadenceRange: null, cadenceState: null, hr: 148, hrZone: 3, hrConnection: 'connected', ergAssist: null, autoPaused: false, speedKmh: 30, distanceKm: 1, position: 'hoods',
  gear: GEARS[11], rideSec: 30, laps: [], sessionAvgW: 120, intervalAvgW: 125, loadReleaseFailed: false, finished: false, begun: true, blockOffsetW: 0, sessionPercent: 0, adjust: null, lastBlock: null, ftpTest: null,
}

const part = (c: ParentNode, name: string) => c.querySelectorAll(`[data-part="${name}"]`)

describe('PowerPanel hooks', () => {
  it.each([
    [60, '1'], [130, '2'], [200, '3'], [240, '4'], [300, '5'],
  ])('sets data-power-zone from the average at %i W with FTP 236', (watts, zone) => {
    const { container } = render(<PowerPanel snapshot={{ ...snap, wattsAvg: watts }} settings={settings} />)
    expect(container.querySelector('section')).toHaveAttribute('data-power-zone', zone)
  })

  // 75 % of FTP is the top of zone 2 (powerZone bounds are inclusive), so 300 W at FTP 400 is zone 2 and 320 W zone 3.
  it.each([
    [300, '2'], [320, '3'],
  ])('uses the rider FTP: %i W at FTP 400', (watts, zone) => {
    const { container } = render(<PowerPanel snapshot={{ ...snap, wattsAvg: watts }} settings={{ ...settings, ftp: 400 }} />)
    expect(container.querySelector('section')).toHaveAttribute('data-power-zone', zone)
  })

  it('leaves data-power-zone out without a power reading', () => {
    const { container } = render(<PowerPanel snapshot={{ ...snap, wattsAvg: null, margin: null }} settings={settings} />)
    expect(container.querySelector('section')).not.toHaveAttribute('data-power-zone')
  })

  it('marks the readout, its row, unit, label and figures', () => {
    const { container } = render(<PowerPanel snapshot={snap} settings={settings} />)
    expect(screen.getByText('130')).toHaveAttribute('data-readout', 'power')
    expect(part(container, 'power-row')[0]).toContainElement(screen.getByText('130'))
    expect(screen.getByText('130').nextElementSibling).toHaveAttribute('data-part', 'unit')
    expect(screen.getByText('Power, 3 s average')).toHaveAttribute('data-part', 'label')
    expect(part(container, 'power-row')[0]).toContainElement(part(container, 'target')[0] as HTMLElement)
    expect(part(container, 'target-value')[0]).toHaveTextContent('118')
    expect(part(container, 'figures')[0]).toHaveTextContent('Session avg')
  })
})

describe('MarginBar hooks', () => {
  it('marks the track, band and marker', () => {
    const { container } = render(<MarginBar watts={130} targetW={118} marginPct={5} />)
    expect(part(container, 'margin-track')).toHaveLength(1)
    expect(part(container, 'margin-track')[0]).toContainElement(part(container, 'margin-band')[0] as HTMLElement)
    expect(part(container, 'margin-marker')).toHaveLength(1)
  })
})

describe('BlockProgress hooks', () => {
  it('marks the meter and its fill', () => {
    const { container } = render(<BlockProgress block={workout.blocks[0]} blockLeftMs={30_000} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('data-part', 'block-progress')
    expect(part(container, 'block-progress-fill')).toHaveLength(1)
  })
})

describe('WorkoutProfile hooks', () => {
  it('marks the profile, its bars, the ridden bars and the playhead', () => {
    const { container } = render(<WorkoutProfile workout={workout} ftp={236} elapsedMs={90_000} />)
    expect(screen.getByRole('list', { name: 'Workout profile' })).toHaveAttribute('data-part', 'profile')
    const bars = part(container, 'profile-bar')
    expect(bars).toHaveLength(3)
    expect([...bars].map((b) => b.getAttribute('data-done'))).toEqual(['true', null, null])
    expect(part(container, 'profile-marker')).toHaveLength(1)
  })
})

describe('card hooks', () => {
  it('marks a stat card readout, label and unit', () => {
    render(<StatCard label="Speed" value="30.0" unit="km/h" />)
    expect(screen.getByText('30.0')).toHaveAttribute('data-readout', 'stat')
    expect(screen.getByText('Speed')).toHaveAttribute('data-part', 'label')
    expect(screen.getByText('km/h')).toHaveAttribute('data-part', 'unit')
  })

  it('marks the heart rate readout and its zone', () => {
    const { container } = render(<HeartRateCard hr={148} zone={3} />)
    expect(screen.getByText('148')).toHaveAttribute('data-readout', 'stat')
    expect(screen.getByText('Heart rate')).toHaveAttribute('data-part', 'label')
    expect(container.firstElementChild).toHaveAttribute('data-zone', '3')
  })

  it('leaves data-zone out without a heart rate', () => {
    const { container } = render(<HeartRateCard hr={null} zone={null} />)
    expect(container.firstElementChild).not.toHaveAttribute('data-zone')
  })

  it('marks the gear readout, label and unit', () => {
    render(<GearCard gear={GEARS[11]} total={GEARS.length} />)
    expect(screen.getByText(String(GEARS[11].index))).toHaveAttribute('data-readout', 'gear')
    expect(screen.getByText('Gear')).toHaveAttribute('data-part', 'label')
    expect(screen.getByText(`of ${GEARS.length}`)).toHaveAttribute('data-part', 'unit')
  })

  it('marks the shortcut bar', () => {
    const { container } = render(<ShortcutBar bindings={settings.shortcuts} mode="erg" gears={false} hasWorkout />)
    expect(container.querySelector('footer')).toHaveAttribute('data-part', 'shortcuts')
  })
})

const gateProps = {
  rideName: 'Tempo', summary: '5 min, starts at 118 W', devices: [{ label: 'Simulated trainer connected', connected: true }],
  elapsed: '0:30', left: '4:30', reconnecting: false, reconnectError: null, onStart: () => {}, onEnd: () => {},
  onCancel: () => {}, notBegun: false, onReconnect: () => {}, suspended: false,
}

describe('RideGate hooks', () => {
  it.each<GateState>(['ready', 'paused', 'restored', 'disconnected'])('sets data-state="%s" on the dialog', (state) => {
    render(<RideGate state={state} {...gateProps} />)
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', state)
  })

  it('sets data-state="counting" and marks the countdown readout after Start', async () => {
    const user = userEvent.setup()
    render(<RideGate state="ready" {...gateProps} />)
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('dialog')).toHaveAttribute('data-state', 'counting')
    expect(screen.getByText('3')).toHaveAttribute('data-readout', 'countdown')
  })

  it('marks the title, body, footer, hint, actions and paused figures', () => {
    render(<RideGate state="paused" {...gateProps} />)
    const dialog = screen.getByRole('dialog')
    for (const name of ['gate-title', 'gate-body', 'gate-footer', 'gate-hint', 'gate-actions']) {
      expect(part(dialog, name)).toHaveLength(1)
    }
    expect(part(dialog, 'gate-hint')[0]).toHaveTextContent('Press Space to resume')
    expect(part(dialog, 'gate-figure-label')).toHaveLength(2)
    expect(part(dialog, 'gate-figure')).toHaveLength(2)
  })
})

describe('RideScreen hooks', () => {
  it('marks the title, chips, interval readout and ride times', async () => {
    await resetDb()
    const clock = 0
    const sim = createSimulatedTrainer({ now: () => clock })
    const c = new RideController({ trainer: sim, settings, workout, now: () => clock })
    await c.start()
    await c.tick()
    const { container, unmount } = render(
      <RideScreen controller={c} settings={settings} onFinish={() => {}} onReconnect={async () => {}} onCancel={() => {}} />,
    )
    expect(screen.getByRole('heading', { name: 'Tempo' })).toHaveAttribute('data-part', 'ride-title')
    expect(part(container, 'chip')).toHaveLength(2)
    expect(part(container, 'chip-dot')).toHaveLength(2)
    expect(screen.getByText('1:00')).toHaveAttribute('data-readout', 'interval')
    expect(screen.getByText('Interval left')).toHaveAttribute('data-part', 'label')
    expect(part(container, 'ride-times')[0]).toHaveTextContent(/Elapsed/)
    unmount()
    await c.dispose()
    await sim.disconnect()
  })
})
