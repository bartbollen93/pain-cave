import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import type { Workout } from '../../workout/types'
import { blockTarget } from './profileBars'
import { WorkoutDialog } from './WorkoutDialog'

const workout: Workout = {
  id: 'w1',
  name: 'Sweet spot',
  description: 'Two blocks just under threshold.',
  blocks: [
    { kind: 'ramp', durationSec: 300, powerLow: 0.5, powerHigh: 0.75 },
    { kind: 'steady', durationSec: 600, power: 0.9, cadence: { low: 90, high: 95 } },
    { kind: 'free', durationSec: 120 },
  ],
  totalSec: 1020,
}

function setup(over: Partial<Parameters<typeof WorkoutDialog>[0]> = {}) {
  const props = { workout, ftp: 200, rideDisabled: false, rideHint: null, onRide: vi.fn(), onClose: vi.fn(), ...over }
  render(<WorkoutDialog {...props} />)
  return { user: userEvent.setup(), props }
}

describe('blockTarget', () => {
  it('writes watts and percent of FTP per block kind', () => {
    expect(blockTarget({ kind: 'steady', durationSec: 60, power: 1 }, 236)).toBe('236 W (100%)')
    expect(blockTarget({ kind: 'ramp', durationSec: 60, powerLow: 0.3, powerHigh: 0.7 }, 236)).toBe('71 to 165 W (30 to 70%)')
    expect(blockTarget({ kind: 'free', durationSec: 60 }, 236)).toBe('Free ride')
    expect(blockTarget({ kind: 'free', durationSec: 60, ftpTest: true }, 236)).toBe('FTP test, as hard as you can hold')
  })
})

describe('WorkoutDialog', () => {
  it('shows the summary, description and every block with its target and cadence', () => {
    setup()
    const dialog = screen.getByRole('dialog', { name: 'Sweet spot' })
    expect(within(dialog).getByText('17 min, 3 blocks, FTP 200 W')).toBeInTheDocument()
    expect(within(dialog).getByText('Two blocks just under threshold.')).toBeInTheDocument()
    const rows = within(within(dialog).getByRole('list', { name: 'Blocks' })).getAllByRole('listitem')
    expect(rows.map(r => r.textContent)).toEqual([
      '5:00100 to 150 W (50 to 75%)',
      '10:00180 W (90%)90 to 95 rpm',
      '2:00Free ride',
    ])
  })

  it('shows the profile without a progress marker', () => {
    setup()
    expect(screen.getAllByTestId('profile-bar')).toHaveLength(3)
    expect(screen.queryByTestId('profile-marker')).not.toBeInTheDocument()
  })

  it('focuses Close and closes on Escape, Close and a click beside the popup', async () => {
    const { user, props } = setup()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByTestId('workout-backdrop'))
    expect(props.onClose).toHaveBeenCalledTimes(3)
  })

  it('keeps clicks inside the popup from closing it', async () => {
    const { user, props } = setup()
    await user.click(screen.getByText('Two blocks just under threshold.'))
    expect(props.onClose).not.toHaveBeenCalled()
  })

  it('rides when the trainer is ready', async () => {
    const { user, props } = setup()
    await user.click(screen.getByRole('button', { name: 'Ride Sweet spot' }))
    expect(props.onRide).toHaveBeenCalledOnce()
  })

  it('disables Ride with the hint when no trainer is connected', () => {
    setup({ rideDisabled: true, rideHint: 'Connect the trainer to ride.' })
    expect(screen.getByRole('button', { name: 'Ride Sweet spot' })).toBeDisabled()
    expect(screen.getByText('Connect the trainer to ride.')).toBeInTheDocument()
  })

  it('offers no Delete without onDelete', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Delete Sweet spot' })).toBeNull()
  })

  it('deletes after a confirm step', async () => {
    const onDelete = vi.fn(async () => {})
    const { user } = setup({ onDelete })
    await user.click(screen.getByRole('button', { name: 'Delete Sweet spot' }))
    const confirm = screen.getByRole('group', { name: 'Delete Sweet spot' })
    expect(confirm).toHaveTextContent('Delete this workout?')
    expect(screen.queryByRole('button', { name: 'Ride Sweet spot' })).toBeNull()
    await user.click(within(confirm).getByRole('button', { name: 'Yes, delete' }))
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('stays open with an error when the delete fails', async () => {
    const { user } = setup({ onDelete: vi.fn(async () => { throw new Error('db') }) })
    await user.click(screen.getByRole('button', { name: 'Delete Sweet spot' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the workout')
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
  })
})
