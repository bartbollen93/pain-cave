import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionView } from '../../engine/session'
import { GEARS } from '../../gears/gears'
import type { RideSnapshot } from '../../ride/controller'
import { DEFAULT_SETTINGS } from '../../storage/settings'
import { GearCard } from './GearCard'
import { PowerPanel } from './PowerPanel'
import { ShortcutBar } from './ShortcutBar'

const session = {
  blockIndex: 0, block: { kind: 'steady', durationSec: 60, power: 1 }, blockLeftMs: 30_000, elapsedMs: 0,
  targetW: 140, next: null, upcoming: [], warning: null, finished: false,
} as const satisfies SessionView

const base: RideSnapshot = {
  session, mode: 'erg', paused: false, connection: 'connected',
  wattsAvg: 140, wattsNow: 140, targetW: 140, margin: 'in-range',
  cadence: 90, cadenceRange: null, cadenceState: null, hr: 148, hrZone: 3, hrConnection: 'connected', ergAssist: null, autoPaused: false, speedKmh: 30, distanceKm: 1, position: 'hoods',
  gear: GEARS[11], rideSec: 100, laps: [], sessionAvgW: 130, intervalAvgW: 135, loadReleaseFailed: false,
  finished: false, begun: true, blockOffsetW: 0, sessionPercent: 0, adjust: null, lastBlock: null, ftpTest: null,
}

function mockMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduce && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {},
    addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false,
  }))
}

beforeEach(() => {
  vi.useFakeTimers()
  mockMotion(false)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const part = (c: HTMLElement, name: string) => c.querySelector(`[data-part="${name}"]`)

describe('intensity chips', () => {
  it('shows the block offset after the target', () => {
    const { container } = render(<PowerPanel snapshot={{ ...base, blockOffsetW: 10 }} settings={DEFAULT_SETTINGS} />)
    expect(part(container, 'intensity-block')).toHaveTextContent('+10 W')
    expect(part(container, 'intensity-block')).toHaveClass('text-accent')
    expect(part(container, 'target')).toHaveTextContent('140 W')
  })

  it('shows the session percentage', () => {
    const { container } = render(<PowerPanel snapshot={{ ...base, sessionPercent: 1 }} settings={DEFAULT_SETTINGS} />)
    expect(part(container, 'intensity-session')).toHaveTextContent('Session +1%')
  })

  it('shows no chip at 0', () => {
    const { container } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    expect(part(container, 'intensity-block')).toBeNull()
    expect(part(container, 'intensity-session')).toBeNull()
  })

  it('uses the near token for negative values', () => {
    const { container } = render(
      <PowerPanel snapshot={{ ...base, blockOffsetW: -5, sessionPercent: -3 }} settings={DEFAULT_SETTINGS} />,
    )
    expect(part(container, 'intensity-block')).toHaveTextContent('-5 W')
    expect(part(container, 'intensity-block')).toHaveClass('text-near')
    expect(part(container, 'intensity-session')).toHaveTextContent('Session -3%')
    expect(part(container, 'intensity-session')).toHaveClass('text-near')
  })

  it('shows no chip in free mode', () => {
    const { container } = render(
      <PowerPanel
        snapshot={{ ...base, mode: 'free', targetW: null, margin: null, blockOffsetW: null, sessionPercent: null }}
        settings={DEFAULT_SETTINGS}
      />,
    )
    expect(part(container, 'intensity-block')).toBeNull()
    expect(part(container, 'intensity-session')).toBeNull()
  })
})

describe('press feedback on the target', () => {
  it('flashes and labels the step, then clears after the timeouts', () => {
    const { container, rerender } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    expect(container.querySelector('[data-changed]')).toBeNull()
    rerender(
      <PowerPanel
        snapshot={{ ...base, blockOffsetW: 5, targetW: 145, adjust: { seq: 1, dir: 'up', size: 'block', target: 'target' } }}
        settings={DEFAULT_SETTINGS}
      />,
    )
    expect(container.querySelector('[data-changed="up"]')).not.toBeNull()
    expect(part(container, 'intensity-feedback')).toHaveTextContent('+5 W')
    act(() => void vi.advanceTimersByTime(700))
    expect(container.querySelector('[data-changed]')).toBeNull()
    expect(part(container, 'intensity-feedback')).toHaveTextContent('+5 W')
    act(() => void vi.advanceTimersByTime(900))
    expect(part(container, 'intensity-feedback')).toBeNull()
  })

  it('labels the session step with the configured percentage', () => {
    const { container, rerender } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    rerender(
      <PowerPanel
        snapshot={{ ...base, sessionPercent: -2, adjust: { seq: 1, dir: 'down', size: 'session', target: 'target' } }}
        settings={{ ...DEFAULT_SETTINGS, sessionStepPct: 2 }}
      />,
    )
    expect(container.querySelector('[data-changed="down"]')).not.toBeNull()
    expect(part(container, 'intensity-feedback')).toHaveTextContent('-2% session')
  })

  it('extends the label on a repeated press', () => {
    const { container, rerender } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    const press = (seq: number) =>
      rerender(
        <PowerPanel
          snapshot={{ ...base, adjust: { seq, dir: 'up', size: 'block', target: 'target' } }}
          settings={DEFAULT_SETTINGS}
        />,
      )
    press(1)
    act(() => void vi.advanceTimersByTime(1000))
    press(2)
    act(() => void vi.advanceTimersByTime(1000))
    expect(part(container, 'intensity-feedback')).not.toBeNull()
    act(() => void vi.advanceTimersByTime(600))
    expect(part(container, 'intensity-feedback')).toBeNull()
  })

  it('shows only the label, no marker, under reduced motion', () => {
    mockMotion(true)
    const { container, rerender } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    rerender(
      <PowerPanel
        snapshot={{ ...base, adjust: { seq: 1, dir: 'up', size: 'block', target: 'target' } }}
        settings={DEFAULT_SETTINGS}
      />,
    )
    expect(container.querySelector('[data-changed]')).toBeNull()
    expect(container.querySelector('.intensity-flash')).toBeNull()
    expect(part(container, 'intensity-feedback')).toHaveTextContent('+5 W')
  })

  it('animates the flash with a class without reduced motion', () => {
    const { container, rerender } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    rerender(
      <PowerPanel
        snapshot={{ ...base, adjust: { seq: 1, dir: 'up', size: 'block', target: 'target' } }}
        settings={DEFAULT_SETTINGS}
      />,
    )
    expect(container.querySelector('.intensity-flash')).not.toBeNull()
  })
})

describe('press feedback on the gear card', () => {
  it('highlights the gear number after a press, with no intensity chip', () => {
    const { container, rerender } = render(<GearCard gear={GEARS[11]} total={24} adjust={null} />)
    expect(container.querySelector('[data-readout="gear"]')).not.toHaveAttribute('data-changed')
    rerender(<GearCard gear={GEARS[12]} total={24} adjust={{ seq: 1, dir: 'up', size: 'block', target: 'gear' }} />)
    expect(container.querySelector('[data-readout="gear"]')).toHaveAttribute('data-changed', 'up')
    expect(part(container, 'intensity-block')).toBeNull()
    act(() => void vi.advanceTimersByTime(700))
    expect(container.querySelector('[data-readout="gear"]')).not.toHaveAttribute('data-changed')
  })

  it('does not react to a press that moved the target', () => {
    const { container } = render(
      <GearCard gear={GEARS[11]} total={24} adjust={{ seq: 1, dir: 'up', size: 'block', target: 'target' }} />,
    )
    expect(container.querySelector('[data-changed]')).toBeNull()
  })
})

describe('shortcut hints', () => {
  it('shows the configured steps', () => {
    render(
      <ShortcutBar
        bindings={DEFAULT_SETTINGS.shortcuts} mode="erg" gears={false} hasWorkout
        targetStepW={10} sessionStepPct={2}
      />,
    )
    expect(screen.getByText('Target 10 W')).toBeInTheDocument()
    expect(screen.getByText('Session 2%')).toBeInTheDocument()
  })
})

describe('steady score row', () => {
  it('keeps the same layout classes with and without chips and label', () => {
    const plain = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    const plainClass = part(plain.container, 'figures')?.className
    plain.unmount()
    const busy = render(<PowerPanel snapshot={{ ...base, blockOffsetW: 10, sessionPercent: 1 }} settings={DEFAULT_SETTINGS} />)
    busy.rerender(
      <PowerPanel
        snapshot={{ ...base, blockOffsetW: 10, sessionPercent: 1, adjust: { seq: 1, dir: 'up', size: 'block', target: 'target' } }}
        settings={DEFAULT_SETTINGS}
      />,
    )
    // The label is not tested in flow: it is absolute, and the row reserves its height.
    expect(part(busy.container, 'figures')?.className).toBe(plainClass)
    expect(plainClass).toContain('min-h-')
    const label = part(busy.container, 'intensity-feedback')
    expect(label).toHaveClass('absolute')
    expect(label).not.toHaveAttribute('role')
  })

  it('restarts the highlight on a second tap within the flash time', () => {
    const { container, rerender } = render(<PowerPanel snapshot={base} settings={DEFAULT_SETTINGS} />)
    const press = (seq: number) =>
      rerender(
        <PowerPanel snapshot={{ ...base, adjust: { seq, dir: 'up', size: 'block', target: 'target' } }} settings={DEFAULT_SETTINGS} />,
      )
    press(1)
    const first = container.querySelector('[data-part="target-value"]')
    act(() => void vi.advanceTimersByTime(300))
    press(2)
    expect(container.querySelector('[data-part="target-value"]')).not.toBe(first)
    expect(container.querySelector('[data-changed="up"]')).not.toBeNull()
  })
})
