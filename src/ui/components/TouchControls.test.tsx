import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TouchControls } from './TouchControls'

function props(over: Partial<Parameters<typeof TouchControls>[0]> = {}) {
  return {
    mode: 'erg' as const, gears: false, hasWorkout: true, gearIndex: 12, gearTotal: 24,
    position: 'hoods' as const, positions: ['hoods' as const, 'drops' as const],
    targetStepW: 5, sessionStepPct: 1,
    onUp: vi.fn(), onDown: vi.fn(), onBigUp: vi.fn(), onBigDown: vi.fn(),
    onPrevBlock: vi.fn(), onNextBlock: vi.fn(), onToggleErg: vi.fn(),
    onLap: vi.fn(), onCyclePosition: vi.fn(), onFullscreen: vi.fn(),
    ...over,
  }
}

describe('TouchControls', () => {
  it('adjusts the target and the session in ERG, and steps through blocks', async () => {
    const p = props()
    render(<TouchControls {...p} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Raise target 5 W' }))
    await user.click(screen.getByRole('button', { name: 'Lower target 5 W' }))
    await user.click(screen.getByRole('button', { name: 'Raise session 1%' }))
    await user.click(screen.getByRole('button', { name: 'Lower session 1%' }))
    await user.click(screen.getByRole('button', { name: 'Next block' }))
    await user.click(screen.getByRole('button', { name: 'Previous block' }))
    await user.click(screen.getByRole('button', { name: 'Stop ERG' }))
    for (const f of [p.onUp, p.onDown, p.onBigUp, p.onBigDown, p.onNextBlock, p.onPrevBlock, p.onToggleErg]) {
      expect(f).toHaveBeenCalledOnce()
    }
    expect(screen.queryByRole('button', { name: 'Heavier gear' })).not.toBeInTheDocument()
  })

  it('keeps lap, position and fullscreen behind More in a workout', async () => {
    const p = props()
    render(<TouchControls {...p} />)
    const user = userEvent.setup()
    expect(screen.queryByRole('button', { name: 'Lap' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'More' }))
    await user.click(screen.getByRole('button', { name: 'Next riding position' }))
    expect(p.onCyclePosition).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Lap' }))
    expect(p.onLap).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Lap' })).not.toBeInTheDocument()
  })

  it('shows gear keys in gear mode and disables them at the ends', () => {
    const { rerender } = render(<TouchControls {...props({ gears: true, mode: 'free', gearIndex: 1 })} />)
    expect(screen.getByRole('button', { name: 'Lighter gear' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Three gears lighter' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Heavier gear' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Back to ERG' })).toBeInTheDocument()
    rerender(<TouchControls {...props({ gears: true, mode: 'free', gearIndex: 24 })} />)
    expect(screen.getByRole('button', { name: 'Three gears heavier' })).toBeDisabled()
  })

  it('shows lap, position and fullscreen straight away in a free ride', async () => {
    const p = props({ gears: true, mode: 'free', hasWorkout: false })
    render(<TouchControls {...p} />)
    expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next block' })).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Fullscreen' }))
    expect(p.onFullscreen).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Lap' })).toBeInTheDocument()
  })

  it('leaves out Position when the bike has only one', () => {
    render(<TouchControls {...props({ hasWorkout: false, positions: ['hoods'] })} />)
    expect(screen.queryByRole('button', { name: 'Next riding position' })).not.toBeInTheDocument()
  })
})
