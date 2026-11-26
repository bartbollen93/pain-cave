import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDb } from '../../storage/db'
import * as ridesModule from '../../storage/rides'
import { appendSamples, createRide, deleteRide, getSamples, listRides, type Ride, type RideSample } from '../../storage/rides'
import { ActivityOverview } from './ActivityOverview'

vi.mock('../../storage/rides', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../storage/rides')>()
  return { ...real, getSamples: vi.fn(real.getSamples) }
})

const sample = (t: number, watts: number | null, hr: number | null = null): RideSample => ({
  t, watts, cadence: 90, hr, speedMs: 8, distanceM: (t + 1) * 8, targetW: null,
})
const base = (over: Partial<Ride>): Ride => ({
  id: 'r', workoutId: null, name: 'Ride', startedAt: new Date(2026, 10, 26, 21, 40).getTime(), status: 'done',
  session: null, laps: [], durationSec: 120, ...over,
})
const seed = async (r: Ride, samples: RideSample[] = []) => {
  await createRide(r)
  if (samples.length) await appendSamples(r.id, samples)
}

beforeEach(async () => {
  vi.mocked(ridesModule.getSamples).mockClear()
  await resetDb()
})

describe('ActivityOverview', () => {
  it('shows the empty state', async () => {
    render(<ActivityOverview ftp={200} />)
    expect(await screen.findByText('No rides yet. Your finished rides show up here.')).toBeInTheDocument()
  })

  it('lists done rides newest first and hides active and empty ones', async () => {
    const t = new Date(2026, 10, 26, 21, 40).getTime()
    await seed(base({ id: 'old', name: 'Old one', startedAt: t - 86_400_000 }))
    await seed(base({ id: 'new', name: 'Tempo 3 x 8', startedAt: t, durationSec: 3725, distanceM: 30_400, avgPowerW: 187, avgHr: 142, powerPerMin: [150, 220, 190], hrDriftPct: 3.4 }))
    await seed(base({ id: 'act', name: 'Still riding', status: 'active' }))
    await seed(base({ id: 'zero', name: 'Zero', durationSec: 0 }))
    render(<ActivityOverview ftp={200} />)
    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByText('Tempo 3 x 8')).toBeInTheDocument()
    expect(within(items[0]).getByText('Thu 26 Nov, 21:40')).toBeInTheDocument()
    expect(within(items[0]).getByText('1:02:05')).toBeInTheDocument()
    expect(within(items[0]).getByText('30.4 km')).toBeInTheDocument()
    expect(within(items[0]).getByText('187 W')).toBeInTheDocument()
    expect(within(items[0]).getByText('142 bpm')).toBeInTheDocument()
    expect(within(items[0]).getByText('3.4%')).toBeInTheDocument()
    expect(within(items[1]).queryByText('HR drift')).toBeNull()
    expect(within(items[0]).getAllByTestId('spark')).toHaveLength(1)
    expect(within(items[1]).getByText('Old one')).toBeInTheDocument()
    expect(screen.queryByText('Still riding')).not.toBeInTheDocument()
    expect(screen.queryByText('Zero')).not.toBeInTheDocument()
    expect(screen.getByRole('list')).toBeInTheDocument()
  })

  it('computes the statistics from the samples for rides without a cache, and shows a dash for no heart rate', async () => {
    await seed(base({ id: 'legacy', name: 'Legacy', durationSec: 3 }), [sample(0, 100), sample(1, 200), sample(2, 300)])
    render(<ActivityOverview ftp={200} />)
    expect(await screen.findByText('200 W')).toBeInTheDocument()
    expect(screen.getByText('0.0 km')).toBeInTheDocument()
    expect(screen.getByText('--')).toBeInTheDocument()
  })

  it('names the actions after the ride and its date', async () => {
    await seed(base({ id: 'a', name: 'Tempo 3 x 8', distanceM: 1000, powerPerMin: [100] }))
    render(<ActivityOverview ftp={200} />)
    expect(await screen.findByRole('button', { name: 'Open ride Tempo 3 x 8, Thu 26 Nov' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete ride Tempo 3 x 8, Thu 26 Nov' })).toBeInTheDocument()
  })

  it('shows ten rides and expands with Show all', async () => {
    const t = new Date(2026, 10, 26).getTime()
    for (let i = 0; i < 12; i++) await seed(base({ id: `r${i}`, name: `Ride ${i}`, startedAt: t + i * 1000, distanceM: 1, powerPerMin: [] }))
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} />)
    expect(await screen.findAllByRole('listitem')).toHaveLength(10)
    await user.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(12)
  })

  it('has no Show all button for ten rides or fewer', async () => {
    await seed(base({ id: 'a', distanceM: 1, powerPerMin: [] }))
    render(<ActivityOverview ftp={200} />)
    await screen.findAllByRole('listitem')
    expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument()
  })

  it('opens a ride when its row is clicked', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [] }))
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} onOpen={onOpen} />)
    await user.click(await screen.findByRole('button', { name: /^Open ride Tempo/ }))
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))
  })

  it('deletes the ride and its samples after a confirm', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [] }), [sample(0, 100), sample(1, 100)])
    await seed(base({ id: 'b', name: 'Keep', startedAt: 1, distanceM: 1, powerPerMin: [] }), [sample(0, 100)])
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} />)
    await user.click(await screen.findByRole('button', { name: /^Delete ride Tempo/ }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    await vi.waitFor(() => expect(screen.queryByText('Tempo')).not.toBeInTheDocument())
    expect((await listRides()).map((r) => r.id)).toEqual(['b'])
    expect(await getSamples('a')).toEqual([])
    expect(await getSamples('b')).toHaveLength(1)
  })

  it('keeps the ride when the confirm is cancelled', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [] }), [sample(0, 100)])
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} />)
    await user.click(await screen.findByRole('button', { name: /^Delete ride Tempo/ }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Tempo')).toBeInTheDocument()
    expect(await listRides()).toHaveLength(1)
    expect(await getSamples('a')).toHaveLength(1)
  })

  it('moves focus into the confirm, back on Cancel and to the heading after a delete', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [] }))
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} />)
    const del = await screen.findByRole('button', { name: /^Delete ride Tempo/ })
    del.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('group', { name: 'Delete ride Tempo, Thu 26 Nov' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Yes, delete' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: /^Delete ride Tempo/ })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: /^Delete ride Tempo/ }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    await vi.waitFor(() => expect(screen.getByRole('heading', { name: 'Activities' })).toHaveFocus())
  })

  it('fits a 240 minute ride into at most 64 bars covering the whole ride', async () => {
    const perMin = Array.from({ length: 240 }, (_, i) => (i < 120 ? 100 : 300))
    await seed(base({ id: 'long', durationSec: 14_400, distanceM: 1, powerPerMin: perMin }))
    render(<ActivityOverview ftp={200} />)
    const spark = await screen.findByTestId('spark')
    const bars = Array.from(spark.children) as HTMLElement[]
    expect(bars.length).toBeLessThanOrEqual(64)
    expect(bars.length).toBeGreaterThan(32)
    // The first half is low, the last half high: both ends of the ride are drawn.
    expect(parseFloat(bars[0].style.height)).toBeLessThan(parseFloat(bars.at(-1)!.style.height))
  })

  it('writes computed statistics back once, so the next visit reads no samples', async () => {
    await seed(base({ id: 'legacy', name: 'Legacy', durationSec: 3 }), [sample(0, 100, 130), sample(1, 200, 140), sample(2, 300, 150)])
    const first = render(<ActivityOverview ftp={200} />)
    expect(await screen.findByText('200 W')).toBeInTheDocument()
    const [stored] = await listRides()
    expect(stored).toMatchObject({ avgPowerW: 200, avgHr: 140, distanceM: 24, powerPerMin: [200] })
    first.unmount()
    vi.mocked(ridesModule.getSamples).mockClear()
    render(<ActivityOverview ftp={200} />)
    expect(await screen.findByText('200 W')).toBeInTheDocument()
    expect(ridesModule.getSamples).not.toHaveBeenCalled()
  })

  it('computes at most three older rides at a time', async () => {
    for (let i = 0; i < 8; i++) await seed(base({ id: `o${i}`, name: `Old ${i}`, startedAt: i, durationSec: 1 }), [sample(0, 100)])
    let active = 0
    let peak = 0
    const real = await vi.importActual<typeof import('../../storage/rides')>('../../storage/rides')
    vi.mocked(ridesModule.getSamples).mockImplementation(async (id) => {
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 20))
      active--
      return real.getSamples(id)
    })
    render(<ActivityOverview ftp={200} />)
    await vi.waitFor(() => expect(screen.getAllByText('100 W')).toHaveLength(8), { timeout: 3000 })
    expect(peak).toBeLessThanOrEqual(3)
    expect(peak).toBeGreaterThan(1)
    vi.mocked(ridesModule.getSamples).mockImplementation(real.getSamples)
  })

  it('does not bring a deleted ride back when its statistics are written late', async () => {
    await seed(base({ id: 'gone', name: 'Gone' }))
    await deleteRide('gone')
    await ridesModule.patchRideIfExists('gone', { distanceM: 1, powerPerMin: [] })
    expect(await listRides()).toEqual([])
  })
})
