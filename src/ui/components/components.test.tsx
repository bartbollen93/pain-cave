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
import { WorkoutProfile } from './WorkoutProfile'

const base: RideSnapshot = {
  session: null, mode: 'erg', paused: false, connection: 'connected',
  wattsAvg: 194, wattsNow: 194, targetW: 192, margin: 'in-range',
  cadence: 90, hr: 148, hrZone: 3, speedKmh: 30, distanceKm: 1, position: 'hoods',
  gear: GEARS[11], rideSec: 100, laps: [], sessionAvgW: 176, intervalAvgW: 191, loadReleaseFailed: false, finished: false,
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

  it('pulses with the next zone colour on a warning', () => {
    const session = {
      blockIndex: 0, block: { kind: 'steady', durationSec: 60, power: 1 }, blockLeftMs: 2000, elapsedMs: 0,
      targetW: 192, next: { block: { kind: 'steady', durationSec: 60, power: 0.59 }, targetW: 139 },
      warning: { secondsLeft: 2, label: 'Easy 139 W in 2' }, finished: false,
    } as const
    const { container } = render(
      <PowerPanel snapshot={{ ...base, session: { ...session } }} settings={DEFAULT_SETTINGS} />,
    )
    const section = container.querySelector('section') as HTMLElement
    expect(section).toHaveClass('pulse')
    expect(section.style.getPropertyValue('--pulse-color')).toBe('var(--color-zone-2)')
    expect(screen.getByText('Easy 139 W in 2')).toBeInTheDocument()
  })

  it('shows target, session average and interval average', () => {
    const session = {
      blockIndex: 0, block: { kind: 'steady', durationSec: 60, power: 1 }, blockLeftMs: 30_000, elapsedMs: 0,
      targetW: 192, next: null, warning: null, finished: false,
    } as const
    const { container } = render(
      <PowerPanel snapshot={{ ...base, session: { ...session } }} settings={DEFAULT_SETTINGS} />,
    )
    expect(container).toHaveTextContent('Target 192 W')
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
  it('HeartRateCard without a reading', () => {
    const { container } = render(<HeartRateCard hr={null} zone={null} />)
    expect(screen.getByText('-')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('bg-panel')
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

describe('ShortcutHelp', () => {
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
