import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { GEARS } from '../../gears/gears'
import { DEFAULT_SETTINGS, type Action } from '../../storage/settings'
import { bindingLabel } from '../../keys/shortcuts'
import type { RideSnapshot } from '../../ride/controller'
import type { Workout } from '../../workout/types'
import { GearCard } from './GearCard'
import { HeartRateCard } from './HeartRateCard'
import { MarginBar } from './MarginBar'
import { PowerPanel } from './PowerPanel'
import { ShortcutHelp } from './ShortcutHelp'
import { StatCard } from './StatCard'
import { CadenceCard } from './CadenceCard'
import { BlockProgress } from './BlockProgress'
import { MiniProfile } from './MiniProfile'
import { WorkoutProfile } from './WorkoutProfile'
import type { SessionView } from '../../engine/session'

const base: RideSnapshot = {
  session: null, mode: 'erg', paused: false, connection: 'connected',
  wattsAvg: 194, wattsNow: 194, targetW: 192, margin: 'in-range',
  cadence: 90, cadenceRange: null, cadenceState: null, hr: 148, hrZone: 3, hrConnection: 'connected', ergAssist: null, autoPaused: false, speedKmh: 30, distanceKm: 1, position: 'hoods',
  gear: GEARS[11], rideSec: 100, laps: [], sessionAvgW: 176, intervalAvgW: 191, loadReleaseFailed: false, finished: false, begun: true, blockOffsetW: 0, sessionPercent: 0, adjust: null, lastBlock: null, ftpTest: null,
}

describe('PowerPanel', () => {
  it('labels the averaging window', () => {
    const { rerender } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    expect(screen.getByText('Power, 3 s average')).toBeInTheDocument()
    rerender(<PowerPanel snapshot={base} settings={{ ...DEFAULT_SETTINGS, powerWindowSec: 10 }} />)
    expect(screen.getByText('Power, 10 s average')).toBeInTheDocument()
  })

  it('shows a dash without power', () => {
    render(<PowerPanel snapshot={{ ...base, wattsAvg: null, margin: null }} settings={DEFAULT_SETTINGS} />)
    expect(screen.getByText('-')).toBeInTheDocument()
  })

  it('shows the shown power per kilogram of the rider, to one decimal', () => {
    const { container } = render(<PowerPanel snapshot={base} settings={{ ...DEFAULT_SETTINGS, riderKg: 80 }} />)
    const figure = container.querySelector('[data-part="watts-per-kg"]') as HTMLElement
    expect(figure).toHaveTextContent('W/kg 2.4')
  })

  it('shows a dash for power per kilogram without power', () => {
    const { container } = render(
      <PowerPanel snapshot={{ ...base, wattsAvg: null, margin: null }} settings={{ ...DEFAULT_SETTINGS, riderKg: 80 }} />,
    )
    expect(container.querySelector('[data-part="watts-per-kg"]')).toHaveTextContent('W/kg -')
  })

  it('leaves out power per kilogram without a weight', () => {
    const { container } = render(<PowerPanel snapshot={base} settings={{ ...DEFAULT_SETTINGS, riderKg: null }} />)
    expect(container.querySelector('[data-part="watts-per-kg"]')).toBeNull()
    expect(screen.queryByText(/W\/kg/)).toBeNull()
  })

  it('pulses with the next zone colour on a warning', () => {
    const session = {
      blockIndex: 0, block: { kind: 'steady', durationSec: 60, power: 1 }, blockLeftMs: 2000, elapsedMs: 0,
      targetW: 192, next: { block: { kind: 'steady', durationSec: 60, power: 0.59 }, targetW: 139 },
      warning: { secondsLeft: 2, label: 'Easy 139 W in 2' }, finished: false,
    } as const
    const { container } = render(
      <PowerPanel snapshot={{ ...base, session: { ...session, upcoming: [] } }} settings={DEFAULT_SETTINGS} />,
    )
    const section = container.querySelector('section') as HTMLElement
    expect(section).toHaveClass('pulse')
    expect(section.style.getPropertyValue('--pulse-color')).toBe('var(--zone-2)')
    expect(screen.getByText('Easy 139 W in 2')).toBeInTheDocument()
  })

  it('shows the last interval score for the first seconds of the next block', () => {
    const lastBlock = { block: 0, sec: 480, avgW: 205, targetW: 210, onTargetPct: 92, avgHr: 148, driftPct: 3.1, cadenceRange: null, cadenceInRangePct: null }
    const at = (leftMs: number) => ({
      ...base,
      lastBlock,
      session: {
        ...({
          blockIndex: 1, block: { kind: 'steady', durationSec: 240, power: 0.6 }, blockLeftMs: leftMs, elapsedMs: 0,
          targetW: 140, next: null, warning: null, finished: false,
        } as const),
        upcoming: [],
      },
    })
    const { rerender, container } = render(<PowerPanel snapshot={at(235_000)} settings={DEFAULT_SETTINGS} />)
    expect(container.querySelector('[data-part="last-interval"]')).toHaveTextContent(
      'Last interval 205 W of 210, 92% on target, 148 bpm, HR drift 3.1%',
    )
    rerender(<PowerPanel snapshot={at(219_000)} settings={DEFAULT_SETTINGS} />)
    expect(container.querySelector('[data-part="last-interval"]')).toBeNull()
  })

  it('adds the time in the cadence range to the last interval score', () => {
    const lastBlock = { block: 0, sec: 60, avgW: 145, targetW: 145, onTargetPct: 98, avgHr: null, driftPct: null, cadenceRange: [105, 110] as [number, number], cadenceInRangePct: 85 }
    const snap = {
      ...base,
      lastBlock,
      session: {
        ...({
          blockIndex: 1, block: { kind: 'steady', durationSec: 60, power: 0.6 }, blockLeftMs: 58_000, elapsedMs: 0,
          targetW: 140, next: null, warning: null, finished: false,
        } as const),
        upcoming: [],
      },
    }
    const { container } = render(<PowerPanel snapshot={snap} settings={DEFAULT_SETTINGS} />)
    expect(container.querySelector('[data-part="last-interval"]')).toHaveTextContent(
      'Last interval 145 W of 145, 98% on target, 85% in cadence range',
    )
  })

  it('shows target, session average and interval average', () => {
    const session = {
      blockIndex: 0, block: { kind: 'steady', durationSec: 60, power: 1 }, blockLeftMs: 30_000, elapsedMs: 0,
      targetW: 192, next: null, warning: null, finished: false,
    } as const
    const { container } = render(
      <PowerPanel snapshot={{ ...base, session: { ...session, upcoming: [] } }} settings={DEFAULT_SETTINGS} />,
    )
    expect(container.querySelector('[data-part="target"]')).toHaveTextContent('Target 192 W')
    expect(container.querySelector('[data-part="figures"]')).not.toHaveTextContent('Target')
    expect(container).toHaveTextContent('Session avg 176 W')
    expect(container).toHaveTextContent('Interval avg 191 W')
  })

  it('hides the target and interval average in free mode', () => {
    const { container } = render(
      <PowerPanel
        snapshot={{ ...base, mode: 'free', targetW: null, margin: null, intervalAvgW: null }}
        settings={DEFAULT_SETTINGS}
      />,
    )
    expect(container).toHaveTextContent('Session avg 176 W')
    expect(container).not.toHaveTextContent('Target')
    expect(container).not.toHaveTextContent('Interval avg')
  })

  it('shows the target large, in the power row beside the power', () => {
    const { container } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    const value = container.querySelector('[data-part="power-row"] [data-part="target-value"]')
    expect(value).toHaveTextContent('192')
    expect(value).toHaveClass('sm:text-[96px]')
  })

  it('warns when the load release failed', () => {
    render(<PowerPanel snapshot={{ ...base, loadReleaseFailed: true }} settings={DEFAULT_SETTINGS} />)
    expect(screen.getByText('Load release failed, stop pedalling hard')).toHaveClass('text-out')
  })
})

describe('MarginBar', () => {
  it('reads in range', () => {
    render(<MarginBar watts={194} targetW={192} marginPct={5} />)
    expect(screen.getByText('In range, 182 to 202 W')).toBeInTheDocument()
    const img = screen.getByRole('img')
    expect(img.getAttribute('aria-label')).toMatch(/Power 194 W.*182 to 202 W/)
    expect(screen.getByText('154')).toBeInTheDocument()
    expect(screen.getByText('230')).toBeInTheDocument()
  })
  it('colours near and out', () => {
    const { rerender } = render(<MarginBar watts={205} targetW={192} marginPct={5} />)
    expect(screen.getByTestId('margin-marker')).toHaveClass('bg-near')
    rerender(<MarginBar watts={230} targetW={192} marginPct={5} />)
    expect(screen.getByTestId('margin-marker')).toHaveClass('bg-out')
  })
})

describe('cards', () => {
  it('HeartRateCard shows the zone', () => {
    const { container } = render(<HeartRateCard hr={148} zone={3} />)
    expect(screen.getByText('Z3')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('bg-zone-3')
  })
  it('HeartRateCard beats its heart icon once per heartbeat', () => {
    const { container } = render(<HeartRateCard hr={120} zone={3} />)
    const heart = container.querySelector('[data-part="hr-beat"]') as HTMLElement
    expect(heart).toHaveClass('heartbeat')
    expect(heart.style.animationDuration).toBe('500ms')
  })
  it('HeartRateCard keeps the heart still without a reading', () => {
    const { container } = render(<HeartRateCard hr={null} zone={null} />)
    const heart = container.querySelector('[data-part="hr-beat"]') as HTMLElement
    expect(heart).not.toHaveClass('heartbeat')
    expect(heart.style.animationDuration).toBe('')
  })
  it('CadenceCard keeps the crank icon still', () => {
    const { container } = render(<CadenceCard cadence={90} range={null} state={null} />)
    expect(container.querySelector('[data-part="cadence-spin"]')).toBeNull()
    expect(container.querySelector('svg')?.getAttribute('class')).not.toMatch(/spin/)
  })
  it('HeartRateCard without a reading', () => {
    const { container } = render(<HeartRateCard hr={null} zone={null} />)
    expect(screen.getByText('-')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('bg-panel')
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
  it('HeartRateCard shows where the heart rate sits in its zone', () => {
    render(<HeartRateCard hr={148} zone={3} zoneFill={0.684} />)
    const bar = screen.getByRole('progressbar', { name: 'Place in heart rate zone 3' })
    expect(bar).toHaveAttribute('aria-valuenow', '68')
    expect(bar.firstElementChild).toHaveStyle({ width: '68.4%' })
  })
  it('CadenceCard shows the range and colours the value by its state', () => {
    render(<CadenceCard cadence={102} range={[105, 110]} state="near" />)
    expect(screen.getByText(/105 to 110 rpm/)).toBeInTheDocument()
    expect(screen.getByText('102')).toHaveClass('text-near')
  })
  it('CadenceCard shows a bar with the range as a band and the cadence as a marker', () => {
    const { container } = render(<CadenceCard cadence={102} range={[105, 110]} state="near" />)
    expect(screen.getByRole('img', { name: 'Cadence 102 rpm, near the range 105 to 110 rpm' })).toBeInTheDocument()
    expect(screen.getByText('Near the range, 105 to 110 rpm')).toHaveClass('text-near')
    // Scale 90 to 125: the band runs from 15/35 to 20/35 of the track.
    const band = container.querySelector('[data-part="margin-band"]') as HTMLElement
    expect(parseFloat(band.style.left)).toBeCloseTo((15 / 35) * 100)
    expect(parseFloat(band.style.width)).toBeCloseTo((5 / 35) * 100)
    expect(container.querySelector('[data-part="margin-marker"]')).toHaveClass('bg-near')
  })
  it('CadenceCard bar has no marker without a reading', () => {
    const { container } = render(<CadenceCard cadence={null} range={[90, 100]} state="out" />)
    expect(screen.getByRole('img', { name: 'No cadence reading, target range 90 to 100 rpm' })).toBeInTheDocument()
    expect(container.querySelector('[data-part="margin-marker"]')).toBeNull()
  })
  it('CadenceCard looks like a plain stat card without a range', () => {
    render(<CadenceCard cadence={90} range={null} state={null} />)
    expect(screen.queryByText(/rpm/)).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('90').className).not.toMatch(/text-(in-range|near|out)/)
  })
  it('CadenceCard shows a dash without a reading', () => {
    render(<CadenceCard cadence={null} range={[90, 100]} state="out" />)
    expect(screen.getByText('-')).toBeInTheDocument()
  })
  it('StatCard dash for null', () => {
    render(<StatCard label="Cadence" value={null} />)
    expect(screen.getByText('-')).toBeInTheDocument()
  })
  it('GearCard', () => {
    render(<GearCard gear={GEARS[11]} total={24} />)
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('of 24')).toBeInTheDocument()
    expect(screen.getByText(`Virtual ${GEARS[11].label}`)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
  it('GearCard disables a shift button at the end of the range', () => {
    const { rerender } = render(<GearCard gear={GEARS[0]} total={24} onLighter={() => {}} onHeavier={() => {}} />)
    expect(screen.getByRole('button', { name: 'Lighter gear' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Heavier gear' })).toBeEnabled()
    rerender(<GearCard gear={GEARS[23]} total={24} onLighter={() => {}} onHeavier={() => {}} />)
    expect(screen.getByRole('button', { name: 'Lighter gear' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Heavier gear' })).toBeDisabled()
  })
})

describe('WorkoutProfile', () => {
  const workout: Workout = {
    id: 'w', name: 'w', description: '', totalSec: 400,
    blocks: [
      { kind: 'steady', durationSec: 100, power: 0.5 },
      { kind: 'steady', durationSec: 200, power: 0.85 },
      { kind: 'steady', durationSec: 100, power: 1.2 },
    ],
  }
  it('draws proportional bars and a marker', () => {
    render(<WorkoutProfile workout={workout} ftp={236} elapsedMs={100_000} />)
    const bars = screen.getAllByTestId('profile-bar')
    expect(bars).toHaveLength(3)
    expect(bars[0].style.width).toBe('25%')
    expect(bars[1].style.width).toBe('50%')
    expect(bars[0]).toHaveClass('bg-zone-1')
    expect(bars[1]).toHaveClass('bg-zone-3')
    expect(bars[2]).toHaveClass('bg-zone-5')
    expect(screen.getByTestId('profile-marker').style.left).toBe('25%')
  })
})

describe('block hover label', () => {
  const workout: Workout = {
    id: 'w', name: 'Mixed', description: '', totalSec: 1200,
    blocks: [
      { kind: 'steady', durationSec: 480, power: 0.81 },
      { kind: 'ramp', durationSec: 600, powerLow: 0.55, powerHigh: 0.7 },
      { kind: 'free', durationSec: 120 },
    ],
  }
  it('shows steady, ramp and free text on hover and hides it on leave', async () => {
    const user = userEvent.setup()
    render(<WorkoutProfile workout={workout} ftp={236} elapsedMs={0} />)
    const bars = screen.getAllByTestId('profile-bar')
    await user.hover(bars[0])
    expect(screen.getByRole('tooltip')).toHaveTextContent('8:00 at 191 W (81%)')
    await user.unhover(bars[0])
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    await user.hover(bars[1])
    expect(screen.getByRole('tooltip')).toHaveTextContent('10:00, 130 to 165 W')
    await user.hover(bars[2])
    expect(screen.getByRole('tooltip')).toHaveTextContent('2:00 free ride')
    expect(bars[0]).toHaveAttribute('aria-label', '8:00 at 191 W (81%)')
  })
  it('shows on keyboard focus and hides on blur', async () => {
    const user = userEvent.setup()
    render(<WorkoutProfile workout={workout} ftp={236} elapsedMs={0} />)
    await user.tab()
    expect(screen.getByRole('tooltip')).toHaveTextContent('8:00 at 191 W (81%)')
    await user.tab()
    expect(screen.getByRole('tooltip')).toHaveTextContent('10:00, 130 to 165 W')
    await user.tab(); await user.tab()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
  it('exposes each block as a listitem by its label', () => {
    render(<WorkoutProfile workout={workout} ftp={236} elapsedMs={0} />)
    const list = screen.getByRole('list', { name: 'Workout profile' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByRole('listitem', { name: '8:00 at 191 W (81%)' })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: '2:00 free ride' })).toBeInTheDocument()
  })
  it('sizes MiniProfile from its size prop, the list size by default', () => {
    const { container, rerender } = render(<MiniProfile workout={workout} ftp={236} />)
    expect(container.firstElementChild).toHaveClass('h-11', 'w-44')
    rerender(<MiniProfile workout={workout} ftp={236} size="h-24 w-full" />)
    expect(container.firstElementChild).toHaveClass('h-24', 'w-full')
    expect(container.firstElementChild).not.toHaveClass('w-44')
  })
  it('exposes MiniProfile blocks as listitems', () => {
    render(<MiniProfile workout={workout} ftp={236} />)
    const list = screen.getByRole('list', { name: 'Mixed profile' })
    expect(within(list).getByRole('listitem', { name: '10:00, 130 to 165 W' })).toBeInTheDocument()
  })
  it('formats hours as h:mm:ss', async () => {
    const user = userEvent.setup()
    const long: Workout = { ...workout, totalSec: 3600, blocks: [{ kind: 'steady', durationSec: 3600, power: 0.5 }] }
    render(<WorkoutProfile workout={long} ftp={200} elapsedMs={0} />)
    await user.hover(screen.getByTestId('profile-bar'))
    expect(screen.getByRole('tooltip')).toHaveTextContent('1:00:00 at 100 W (50%)')
  })
  it('keeps the label inside the profile at both ends', async () => {
    const user = userEvent.setup()
    render(<WorkoutProfile workout={workout} ftp={236} elapsedMs={0} />)
    const bars = screen.getAllByTestId('profile-bar')
    await user.hover(bars[0])
    expect(screen.getByRole('tooltip')).toHaveAttribute('data-align', 'start')
    await user.hover(bars[2])
    expect(screen.getByRole('tooltip')).toHaveAttribute('data-align', 'end')
  })
  it('works in MiniProfile on hover', async () => {
    const user = userEvent.setup()
    render(<MiniProfile workout={workout} ftp={236} />)
    await user.hover(screen.getAllByTestId('mini-bar')[0])
    expect(screen.getByRole('tooltip')).toHaveTextContent('8:00 at 191 W (81%)')
    await user.unhover(screen.getAllByTestId('mini-bar')[0])
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})

describe('block progress bar', () => {
  const sv = (block: SessionView['block'], blockLeftMs: number): SessionView => ({
    blockIndex: 0, block, blockLeftMs, elapsedMs: 0, targetW: null, next: null, upcoming: [], warning: null, finished: false,
  })
  const steady = { kind: 'steady', durationSec: 100, power: 0.8 } as const
  it('fills with the block progress in the zone colour', () => {
    const { rerender } = render(<BlockProgress block={steady} blockLeftMs={100_000} />)
    const bar = screen.getByRole('progressbar', { name: 'Block progress' })
    expect(bar).toHaveAttribute('aria-valuenow', '0')
    expect(bar).toHaveAttribute('aria-valuemin', '0')
    expect(bar).toHaveAttribute('aria-valuemax', '100')
    expect(bar.firstElementChild).toHaveClass('bg-zone-3')
    rerender(<BlockProgress block={steady} blockLeftMs={50_000} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    rerender(<BlockProgress block={steady} blockLeftMs={0} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    rerender(<BlockProgress block={{ kind: 'free', durationSec: 100 }} blockLeftMs={50_000} />)
    expect(screen.getByRole('progressbar').firstElementChild).toHaveClass('bg-zone-1')
  })
  it('is on GearCard in a free block with the block time left', () => {
    render(<GearCard gear={GEARS[11]} total={24} session={sv({ kind: 'free', durationSec: 300 }, 125_000)} />)
    expect(screen.getByRole('progressbar', { name: 'Block progress' })).toHaveAttribute('aria-valuenow', '58')
    expect(screen.getByText('Block left 2:05')).toBeInTheDocument()
  })
  it('lists the next two blocks on GearCard in a free block of a workout', () => {
    const next = { block: { kind: 'steady', durationSec: 60, power: 1.12 }, targetW: 265, endW: null } as const
    render(<GearCard gear={GEARS[11]} total={24} session={{ ...sv({ kind: 'free', durationSec: 300 }, 125_000), upcoming: [next, next, next] }} />)
    expect(within(screen.getByRole('list', { name: 'Up next' })).getAllByText('1:00 @ 265 W')).toHaveLength(2)
    expect(screen.getByText('+1 more')).toBeInTheDocument()
    expect(screen.getByText('Block left 2:05')).toBeInTheDocument()
  })
  it('is absent on GearCard in a pure free ride', () => {
    render(<GearCard gear={GEARS[11]} total={24} />)
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.queryByText(/Block left/)).not.toBeInTheDocument()
  })
})

describe('ShortcutHelp', () => {
  it('stacks above the ride popup (z-40) and the theme bezel (z-index 30)', () => {
    render(<ShortcutHelp bindings={DEFAULT_SETTINGS.shortcuts} open onClose={() => {}} />)
    expect(screen.getByRole('dialog').parentElement).toHaveClass('fixed', 'inset-0', 'z-50')
  })

  it('lists every action with its binding', () => {
    render(<ShortcutHelp bindings={DEFAULT_SETTINGS.shortcuts} open onClose={() => {}} />)
    const dialog = screen.getByRole('dialog')
    const actions = Object.keys(DEFAULT_SETTINGS.shortcuts) as Action[]
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(actions.length)
    for (const a of actions) {
      expect(within(dialog).getAllByText(bindingLabel(DEFAULT_SETTINGS.shortcuts[a])).length).toBeGreaterThan(0)
    }
  })
})

describe('ShortcutHelp keyboard', () => {
  function Harness() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Open help</button>
        <ShortcutHelp bindings={DEFAULT_SETTINGS.shortcuts} open={open} onClose={() => setOpen(false)} />
      </>
    )
  }

  it('closes on Escape and returns focus to where it was', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Open help' })
    await user.click(opener)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(opener).not.toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })
})
