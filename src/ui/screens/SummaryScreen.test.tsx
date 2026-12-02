import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDb } from '../../storage/db'
import { loadSettings } from '../../storage/settings'
import * as settingsModule from '../../storage/settings'
import { createRide, type Ride, type RideSample } from '../../storage/rides'
import * as folderModule from '../../storage/folder'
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

  it('adds a cadence column with the range and the time in range', () => {
    const efforts = Array.from({ length: 120 }, (_, i) => ({ ...samples[0], t: i, block: 0, cadence: 108, cadenceRange: [105, 110] as [number, number] }))
    const plain = Array.from({ length: 120 }, (_, i) => ({ ...samples[0], t: 120 + i, block: 1 }))
    render(<SummaryScreen ride={ride} samples={[...efforts, ...plain]} onDone={() => {}} />)
    expect(screen.getByRole('columnheader', { name: 'Cadence' })).toBeInTheDocument()
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('105 to 110, 100%')
    // Block, Time, Target, Avg power, On target, Cadence: the sixth cell.
    expect(rows[1].children[5]).toHaveTextContent('--')
  })

  it('has no cadence column when no block had a range, as on older rides', () => {
    const old = Array.from({ length: 120 }, (_, i) => ({ ...samples[0], t: i, block: 0 }))
    render(<SummaryScreen ride={ride} samples={old} onDone={() => {}} />)
    expect(screen.getByRole('columnheader', { name: 'On target' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Cadence' })).toBeNull()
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

  it.each([
    ['Upload to Strava', 'https://www.strava.com/upload/select'],
    ['Upload to Garmin', 'https://connect.garmin.com/modern/import-data'],
  ])('%s links to the upload page in a new tab', (label, page) => {
    render(<SummaryScreen ride={ride} samples={samples} onDone={() => {}} />)
    const link = screen.getByRole('link', { name: label })
    expect(link).toHaveAttribute('href', page)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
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

describe('SummaryScreen FTP test', () => {
  beforeEach(async () => { await resetDb() })
  const testRide = (count: number): Ride => ({ ...ride, ftpTestPower: { sum: 265 * count, count } })

  it('keeps settings saved elsewhere while the FTP result was open', async () => {
    render(<SummaryScreen ride={testRide(1200)} samples={samples} showFtpResult onDone={() => {}} />)
    const use = await screen.findByRole('button', { name: 'Use 252 W' })
    await settingsModule.saveSettings({ ...(await loadSettings()), theme: 'cryo' })
    await userEvent.click(use)
    await waitFor(async () => expect((await loadSettings()).ftp).toBe(252))
    expect((await loadSettings()).theme).toBe('cryo')
  })

  it('saves the measured FTP to Settings', async () => {
    render(<SummaryScreen ride={testRide(1200)} samples={samples} showFtpResult onDone={() => {}} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Use 252 W' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await loadSettings()).ftp).toBe(252)
    expect((await loadSettings()).ftpHistory.at(-1)).toMatchObject({ ftpW: 252, source: 'test' })
  })

  it('keeps the dialog open with an alert when saving fails', async () => {
    vi.spyOn(settingsModule, 'saveSettings').mockRejectedValue(new Error('disk'))
    render(<SummaryScreen ride={testRide(1200)} samples={samples} showFtpResult onDone={() => {}} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Use 252 W' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the FTP')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('still shows the popup when the settings cannot be loaded', async () => {
    vi.spyOn(settingsModule, 'loadSettings').mockRejectedValue(new Error('disk'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<SummaryScreen ride={testRide(1200)} samples={samples} showFtpResult onDone={() => {}} />)
    expect(await screen.findByRole('button', { name: 'Use 252 W' })).toBeInTheDocument()
    expect(warn).toHaveBeenCalledWith('Could not load the settings', expect.any(Error))
  })

  it('reports an incomplete test after skipping out early', async () => {
    render(<SummaryScreen ride={testRide(860)} samples={samples} showFtpResult onDone={() => {}} />)
    expect(await screen.findByText(/You rode 14:20/)).toBeInTheDocument()
  })

  it('shows no popup when the test block was never reached', async () => {
    render(<SummaryScreen ride={{ ...ride, ftpTestPower: { sum: 0, count: 0 } }} samples={samples} showFtpResult onDone={() => {}} />)
    await screen.findByLabelText('Time')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the result as a card, not a popup, for a past ride', async () => {
    render(<SummaryScreen ride={testRide(1200)} samples={samples} onDone={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('FTP test')).toHaveTextContent('252 W')
  })
})

describe('SummaryScreen personal records', () => {
  beforeEach(async () => { await resetDb() })

  it('names the records this ride holds', async () => {
    await createRide({ ...ride, id: 'older', startedAt: 1, bestPowers: { 5: 600, 60: 250 } })
    const mine = { ...ride, bestPowers: { 5: 500, 60: 300, 300: 260 } }
    await createRide(mine)
    render(<SummaryScreen ride={mine} samples={samples} onDone={() => {}} />)
    const box = await screen.findByRole('region', { name: 'Personal records' })
    expect(box).toHaveTextContent('1 min300 W')
    expect(box).toHaveTextContent('5 min260 W')
    expect(box).not.toHaveTextContent('5 s')
  })

  it('shows nothing when the ride holds no record', async () => {
    await createRide({ ...ride, id: 'older', startedAt: 1, bestPowers: { 5: 600 } })
    const mine = { ...ride, bestPowers: { 5: 500 } }
    await createRide(mine)
    render(<SummaryScreen ride={mine} samples={samples} onDone={() => {}} />)
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('region', { name: 'Personal records' })).not.toBeInTheDocument()
  })
})

describe('SummaryScreen save folder', () => {
  it('saves the ride to the chosen folder once and says so', async () => {
    const save = vi.spyOn(folderModule, 'saveRideToFolder').mockResolvedValue({ status: 'saved', folder: 'pain-cave', files: [] })
    render(<SummaryScreen ride={ride} samples={samples} saveToFolder onDone={() => {}} />)
    expect(await screen.findByText('Saved the .fit and a backup to pain-cave.')).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(ride, samples)
  })

  it('offers a button that asks for permission when Chrome wants it', async () => {
    const save = vi.spyOn(folderModule, 'saveRideToFolder')
      .mockResolvedValueOnce({ status: 'needs-access', folder: 'pain-cave' })
      .mockResolvedValueOnce({ status: 'saved', folder: 'pain-cave', files: [] })
    render(<SummaryScreen ride={ride} samples={samples} saveToFolder onDone={() => {}} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save to pain-cave' }))
    expect(await screen.findByText('Saved the .fit and a backup to pain-cave.')).toBeInTheDocument()
    expect(save).toHaveBeenLastCalledWith(ride, samples, true)
  })

  it('shows nothing without a folder, and does not save an activity opened later', async () => {
    const save = vi.spyOn(folderModule, 'saveRideToFolder').mockResolvedValue({ status: 'none' })
    const { unmount } = render(<SummaryScreen ride={ride} samples={samples} saveToFolder onDone={() => {}} />)
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(screen.queryByRole('status')).toBeNull()
    unmount()
    save.mockClear()
    render(<SummaryScreen ride={ride} samples={samples} onDone={() => {}} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(save).not.toHaveBeenCalled()
  })
})
