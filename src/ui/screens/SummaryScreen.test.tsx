import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Ride, RideSample } from '../../storage/rides'
import { SummaryScreen } from './SummaryScreen'

const ride: Ride = { id: 'r1', workoutId: 'w1', name: 'Sweet Spot 2x20', startedAt: new Date(2026, 10, 26, 8, 0, 0).getTime(), status: 'done', session: null, laps: [], durationSec: 3725 }
const samples: RideSample[] = Array.from({ length: 3725 }, (_, t) => ({ t, watts: 200, cadence: 90, hr: 140, speedMs: 8, distanceM: t * 8, targetW: 200 }))

afterEach(() => vi.restoreAllMocks())

describe('SummaryScreen', () => {
  it('shows time, average power, normalised power and average heart rate', () => {
    render(<SummaryScreen ride={ride} samples={samples} onDone={() => {}} />)
    expect(screen.getByText('1:02:05')).toBeInTheDocument()
    expect(screen.getByLabelText('Average power')).toHaveTextContent('200')
    expect(screen.getByLabelText('Normalised power')).toHaveTextContent('200')
    expect(screen.getByLabelText('Average heart rate')).toHaveTextContent('140')
  })

  it('shows total distance and average speed from the samples and the shown ride time', () => {
    const fast = Array.from({ length: 600 }, (_, t) => ({ ...samples[0], t, distanceM: (t + 1) * 8 }))
    render(<SummaryScreen ride={{ ...ride, durationSec: 600 }} samples={fast} onDone={() => {}} />)
    expect(screen.getByLabelText('Distance')).toHaveTextContent('4.8 km')
    expect(screen.getByLabelText('Avg speed')).toHaveTextContent('28.8 km/h')
  })

  it('shows 0.0 km and a dash without samples', () => {
    render(<SummaryScreen ride={{ ...ride, durationSec: 0 }} samples={[]} onDone={() => {}} />)
    expect(screen.getByLabelText('Distance')).toHaveTextContent('0.0 km')
    expect(screen.getByLabelText('Avg speed')).toHaveTextContent('--')
  })

  it('lists the intervals with their score and the heart rate drift of the long blocks', () => {
    // Block 0: 15 min at 200 W, heart rate 140 then 147 after the skipped first 2 minutes plus half of the rest.
    const long = Array.from({ length: 900 }, (_, t) => ({ ...samples[0], t, block: 0, hr: t < 120 + 390 ? 140 : 147 }))
    const easy = Array.from({ length: 240 }, (_, i) => ({ ...samples[0], t: 900 + i, block: 1, watts: 140, targetW: 140, hr: 130 }))
    const blip = Array.from({ length: 20 }, (_, i) => ({ ...samples[0], t: 1140 + i, block: 2 }))
    render(<SummaryScreen ride={ride} samples={[...long, ...easy, ...blip]} onDone={() => {}} />)
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('115:00200 W200 W100%1434.8%')
    expect(rows[1]).toHaveTextContent('24:00140 W140 W100%130--')
    expect(screen.getByText(/Heart rate drift on the long steady blocks/)).toHaveTextContent('4.8%')
  })

  it('shows no intervals for a free ride', () => {
    render(<SummaryScreen ride={ride} samples={samples} onDone={() => {}} />)
    expect(screen.queryByLabelText('Intervals')).toBeNull()
  })

  it('downloads a .fit file named after the date and workout', async () => {
    const create = vi.fn(() => 'blob:x')
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() })
    let name = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { name = this.download })
    render(<SummaryScreen ride={ride} samples={samples} onDone={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Download .fit' }))
    expect(create).toHaveBeenCalled()
    expect(name).toBe('2026-11-26-Sweet Spot 2x20.fit')
  })

  it('calls onDone', async () => {
    const onDone = vi.fn()
    render(<SummaryScreen ride={ride} samples={samples} onDone={onDone} />)
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalled()
  })

  it('shows dashes without heart rate or enough data for normalised power', () => {
    const short = samples.slice(0, 10).map((s) => ({ ...s, hr: null }))
    render(<SummaryScreen ride={{ ...ride, durationSec: 10 }} samples={short} onDone={() => {}} />)
    expect(screen.getByLabelText('Average heart rate')).toHaveTextContent('--')
    expect(screen.getByLabelText('Normalised power')).toHaveTextContent('--')
  })
})

describe('SummaryScreen load release', () => {
  it('warns when the load release at the end was not confirmed', () => {
    render(<SummaryScreen ride={ride} samples={samples} loadReleaseFailed onDone={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Load release failed, stop pedalling hard')
  })

  it('shows no warning otherwise', () => {
    render(<SummaryScreen ride={ride} samples={samples} onDone={() => {}} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
