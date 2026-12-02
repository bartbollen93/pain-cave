import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDb } from '../../storage/db'
import type { Ride, RideSample } from '../../storage/rides'
import { ActivityDialog } from './ActivityDialog'

const ride: Ride = {
  id: 'r1', workoutId: 'w1', name: 'Sweet Spot 2x20', startedAt: new Date(2026, 10, 26, 8, 5).getTime(), status: 'done',
  session: null, laps: [], durationSec: 600,
}
const samples: RideSample[] = Array.from({ length: 600 }, (_, t) => ({ t, watts: 200, cadence: 90, hr: 140, speedMs: 8, distanceM: t * 8, targetW: 200 }))

beforeEach(async () => {
  await resetDb()
})

function setup(over: Partial<Ride> = {}) {
  const onClose = vi.fn()
  render(<ActivityDialog ride={{ ...ride, ...over }} samples={samples} onClose={onClose} />)
  return { user: userEvent.setup(), onClose }
}

describe('ActivityDialog', () => {
  it('shows the ride name, its date and time, and the report', () => {
    setup()
    const dialog = screen.getByRole('dialog', { name: 'Sweet Spot 2x20' })
    expect(within(dialog).getByText('Thu 26 Nov, 08:05')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Time')).toHaveTextContent('10:00')
    expect(within(dialog).getByLabelText('Average power')).toHaveTextContent('200')
  })

  it('has the download and the upload links, and Close takes the first focus', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Download .fit' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Upload to Strava' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Upload to Garmin' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
  })

  it('closes with Close, the cross and Escape', async () => {
    const { user, onClose } = setup()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Close activity' }))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('shows the FTP test result as a stat, without its own popup', () => {
    setup({ ftpTestPower: { sum: 250 * 1200, count: 1200 } })
    expect(screen.getByLabelText('FTP test')).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })
})
