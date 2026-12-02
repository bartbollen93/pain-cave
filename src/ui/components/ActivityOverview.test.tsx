import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDb } from '../../storage/db'
import * as ridesModule from '../../storage/rides'
import { appendSamples, createRide, deleteRide, getSamples, listRides, type Ride, type RideSample } from '../../storage/rides'
import { ActivityList, ActivityOverview } from './ActivityOverview'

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

  it('shows the five latest rides and opens the rest with All activities', async () => {
    const t = new Date(2026, 10, 26).getTime()
    for (let i = 0; i < 12; i++) await seed(base({ id: `r${i}`, name: `Ride ${i}`, startedAt: t + i * 1000, distanceM: 1, powerPerMin: [] }))
    const onShowAll = vi.fn()
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} onShowAll={onShowAll} />)
    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(5)
    expect(items[0]).toHaveTextContent('Ride 11')
    await user.click(screen.getByRole('button', { name: 'All activities (12)' }))
    expect(onShowAll).toHaveBeenCalled()
  })

  it('has no All activities button for five rides or fewer', async () => {
    for (let i = 0; i < 5; i++) await seed(base({ id: `r${i}`, distanceM: 1, powerPerMin: [] }))
    render(<ActivityOverview ftp={200} onShowAll={() => {}} />)
    expect(await screen.findAllByRole('listitem')).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /^All activities/ })).not.toBeInTheDocument()
  })

  it('lays a row out in columns over the full width on large screens', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [200] }))
    render(<ActivityOverview ftp={200} />)
    const open = await screen.findByRole('button', { name: /^Open ride Tempo/ })
    expect(open).toHaveClass('lg:grid')
    expect(screen.getByTestId('spark')).toHaveClass('w-full')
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

  it('puts the confirm on its own line, with its buttons on one line', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [] }))
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} />)
    await user.click(await screen.findByRole('button', { name: /^Delete ride Tempo/ }))
    const group = screen.getByRole('group', { name: 'Delete ride Tempo, Thu 26 Nov' })
    expect(group).toHaveClass('basis-full', 'flex-nowrap')
    expect(group.closest('li')).toHaveClass('flex-wrap')
  })

  it('keeps the Delete button in its place, hidden, while the confirm is open, so the columns do not shift', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [] }))
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} />)
    const del = await screen.findByRole('button', { name: /^Delete ride Tempo/ })
    await user.click(del)
    expect(del).toBeInTheDocument()
    expect(del).toHaveClass('invisible')
    expect(del).toHaveAttribute('aria-hidden', 'true')
    expect(del).toHaveAttribute('tabindex', '-1')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(del).not.toHaveClass('invisible')
    expect(del).not.toHaveAttribute('aria-hidden')
    expect(del).toHaveFocus()
  })

  it('moves focus to Cancel in the confirm, back on Cancel and to the heading after a delete', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [] }))
    const user = userEvent.setup()
    render(<ActivityOverview ftp={200} />)
    const del = await screen.findByRole('button', { name: /^Delete ride Tempo/ })
    del.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('group', { name: 'Delete ride Tempo, Thu 26 Nov' })).toBeInTheDocument()
    // Cancel, not Yes: a second Enter must not delete the ride.
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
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
    render(<ActivityList ftp={200} />)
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

describe('ActivityList', () => {
  it('lists every ride, grouped by month with the newest month first', async () => {
    for (let i = 0; i < 7; i++) await seed(base({ id: `n${i}`, name: `November ${i}`, startedAt: new Date(2026, 10, 20 - i).getTime(), distanceM: 1, powerPerMin: [] }))
    await seed(base({ id: 'o', name: 'October ride', startedAt: new Date(2026, 9, 3).getTime(), distanceM: 1, powerPerMin: [] }))
    render(<ActivityList ftp={200} />)
    const november = await screen.findByRole('region', { name: 'November 2026' })
    const october = screen.getByRole('region', { name: 'October 2026' })
    expect(within(november).getAllByRole('listitem')).toHaveLength(7)
    expect(within(october).getAllByRole('listitem')).toHaveLength(1)
    expect(november.compareDocumentPosition(october) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(november).getByRole('heading')).toHaveTextContent('November 2026 (7)')
  })

  it('shows the empty state', async () => {
    render(<ActivityList ftp={200} />)
    expect(await screen.findByText('No rides yet. Your finished rides show up here.')).toBeInTheDocument()
  })

  it('moves focus to the given element after a delete', async () => {
    await seed(base({ id: 'a', name: 'Tempo', distanceM: 1, powerPerMin: [] }))
    await seed(base({ id: 'b', name: 'Keep', startedAt: 1, distanceM: 1, powerPerMin: [] }))
    const target = document.createElement('h1')
    target.tabIndex = -1
    document.body.appendChild(target)
    const user = userEvent.setup()
    render(<ActivityList ftp={200} focusAfterDelete={{ current: target }} />)
    await user.click(await screen.findByRole('button', { name: /^Delete ride Tempo/ }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    // Focus moves when the list has reloaded; React may paint the shorter list a moment later.
    await vi.waitFor(() => {
      expect(target).toHaveFocus()
      expect(screen.queryByText('Tempo')).not.toBeInTheDocument()
    })
    target.remove()
  })
})
