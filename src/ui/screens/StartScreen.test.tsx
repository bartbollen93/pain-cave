import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, vi } from 'vitest'
import type { ConnectionState, HeartRateDevice, TrainerDevice } from '../../devices/types'
import { resetDb } from '../../storage/db'
import { activeRide, createRide, type Ride } from '../../storage/rides'
import { DEFAULT_SETTINGS, loadSettings, mergeSettings, saveSettings } from '../../storage/settings'
import { greeting } from '../../profile/rider'
import { listWorkouts } from '../../storage/workouts'
import fixture from '../../workout/fixtures/tempo-3x8.zwo?raw'
import { StartScreen } from './StartScreen'
import pkg from '../../../package.json'
import changelog from '../../../CHANGELOG.md?raw'
import { formatReleaseDate, releaseDate } from '../../release'

const maxEffort = `<workout_file><name>Sprints</name><workout><MaxEffort Duration="20" /></workout></workout_file>`

function fakeTrainer(id = 'trainer-1'): TrainerDevice {
  let state: ConnectionState = 'connected'
  return {
    id,
    name: 'Zwift Hub One',
    onData: () => () => {},
    onState: (cb) => {
      cb(state)
      return () => {}
    },
    setTargetPower: async () => {},
    send: async () => {},
    dropLoad: async () => {},
    disconnect: vi.fn(async () => {
      state = 'disconnected'
    }),
  }
}

function fakeHr(id = 'hr-1'): HeartRateDevice & { drop(): void } {
  let state: ConnectionState = 'connected'
  const subs = new Set<(s: ConnectionState) => void>()
  return {
    id,
    name: 'Polar H10',
    onHr: () => () => {},
    onState: (cb) => {
      cb(state)
      subs.add(cb)
      return () => subs.delete(cb)
    },
    disconnect: vi.fn(async () => {}),
    drop() {
      state = 'disconnected'
      for (const cb of subs) act(() => cb(state))
    },
  }
}

function setup(over: Partial<Parameters<typeof StartScreen>[0]> = {}) {
  const props = {
    onRide: vi.fn(),
    onSettings: vi.fn(),
    onProfile: vi.fn(),
    connectTrainer: vi.fn(async () => fakeTrainer()),
    connectHeartRate: vi.fn(async () => fakeHr()),
    ...over,
  }
  const user = userEvent.setup()
  render(<StartScreen {...props} />)
  return { user, props }
}

const zwo = (text: string, name: string) => new File([text], name, { type: 'application/xml' })

beforeEach(async () => {
  await resetDb()
  Object.defineProperty(navigator, 'bluetooth', { value: {}, configurable: true })
})

afterEach(() => {
  delete (navigator as { bluetooth?: unknown }).bluetooth
})

describe('StartScreen', () => {
  it('puts the import and, without a plan, the connect hint in the Workouts header row', async () => {
    setup()
    const row = screen.getByRole('heading', { name: 'Workouts' }).parentElement as HTMLElement
    expect(within(row).getByText('Import .zwo')).toBeInTheDocument()
    expect(within(row).getByText('Connect the trainer to ride.')).toBeInTheDocument()
  })

  it('fills the row with columns without stretching a lone workout card across it', async () => {
    setup()
    const list = (await screen.findByRole('button', { name: 'Ride FTP test (20 min)' })).closest('ul') as HTMLElement
    // auto-fill keeps the empty columns, so one card stays one column wide instead of spanning the row.
    expect(list).toHaveClass('grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]')
  })

  it('keeps the device controls as low as the controls beside them', async () => {
    const { user } = setup()
    const trainer = screen.getByRole('group', { name: 'Smart trainer' })
    expect(trainer.firstElementChild).toHaveClass('min-h-10')
    expect(within(trainer).getByText('Not connected')).toHaveClass('sr-only')
    await user.click(within(trainer).getByRole('button', { name: 'Connect' }))
    expect(await within(trainer).findByText('Zwift Hub One', { selector: '[data-part="device-name"]' })).toBeVisible()
    expect(within(trainer).getByText('Zwift Hub One, connected')).toHaveClass('sr-only')
  })

  it('shows the devices in the header', async () => {
    setup()
    const header = screen.getByRole('banner')
    expect(within(header).getByRole('group', { name: 'Smart trainer' })).toBeInTheDocument()
    expect(within(header).getByRole('group', { name: 'Heart rate' })).toBeInTheDocument()
  })

  it('shows the app version from package.json in the footer, with its date from the changelog', async () => {
    setup()
    const iso = releaseDate(changelog, pkg.version)
    const text = iso ? `Version ${pkg.version}, ${formatReleaseDate(iso)}` : `Version ${pkg.version}`
    expect(within(screen.getByRole('contentinfo')).getByText(text)).toBeInTheDocument()
  })

  it('offers the free ride as the first workout card without a plan', async () => {
    setup()
    const free = await screen.findByRole('button', { name: 'Ride Free ride' })
    const list = (await screen.findByRole('button', { name: 'Ride FTP test (20 min)' })).closest('ul') as HTMLElement
    const first = within(list).getAllByRole('listitem').filter(li => li.parentElement === list)[0]
    expect(first).toContainElement(free)
    expect(within(first).getByRole('heading', { name: 'Free ride' })).toBeInTheDocument()
    expect(first).toHaveTextContent('ERG off, virtual gears')
    expect(screen.getAllByRole('button', { name: 'Ride Free ride' })).toHaveLength(1)
    expect(screen.queryByRole('region', { name: 'Next ride' })).toBeNull()
  })

  it('opens no details from the free ride card', async () => {
    const { user } = setup()
    const free = (await screen.findByRole('heading', { name: 'Free ride' })).closest('li') as HTMLElement
    await user.click(free)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the week as a strip over the full width without a plan', async () => {
    setup()
    const week = await screen.findByRole('region', { name: 'This week' })
    expect(week).toHaveClass('flex-wrap', 'items-center')
    expect(week.parentElement).toBe(screen.getByRole('main'))
  })

  it('greets the rider by name and opens the profile from the badge', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, name: 'Sam Bike', welcomed: true })
    const { user, props } = setup()
    expect(await screen.findByText(greeting('Sam Bike', new Date()))).toBeInTheDocument()
    const badge = screen.getByRole('button', { name: 'Profile' })
    expect(badge).toHaveTextContent('SB')
    await user.click(badge)
    expect(props.onProfile).toHaveBeenCalled()
  })

  it('sums up the rides of this week in its panel', async () => {
    const monday = new Date()
    monday.setHours(0, 0, 1, 0)
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
    await createRide({ id: 'w1', workoutId: null, name: 'a', startedAt: monday.getTime(), status: 'done', session: null, laps: [], durationSec: 2700, distanceM: 18_240 })
    setup()
    const week = await screen.findByRole('region', { name: 'This week' })
    await vi.waitFor(() => expect(within(week).getByLabelText('Rides')).toHaveTextContent('1'))
    expect(within(week).getByLabelText('Time')).toHaveTextContent('45 min')
    expect(within(week).getByLabelText('Distance')).toHaveTextContent('18.2 km')
  })

  it('shows the last finished ride in the week panel', async () => {
    await createRide({ id: 'old', workoutId: null, name: 'Tempo 3 x 8', startedAt: new Date(2026, 10, 29, 21, 15).getTime(), status: 'done', session: null, laps: [], durationSec: 491, distanceM: 4300, avgPowerW: 168, avgHr: null })
    await createRide({ id: 'last', workoutId: null, name: 'Test ride', startedAt: new Date(2026, 10, 30, 20, 27).getTime(), status: 'done', session: null, laps: [], durationSec: 270, distanceM: 2200, avgPowerW: 143, avgHr: 131 })
    setup()
    const week = await screen.findByRole('region', { name: 'This week' })
    const last = await within(week).findByRole('group', { name: 'Last ride' })
    expect(last).toHaveTextContent('Test ride, Mon 30 Nov')
    expect(last).toHaveTextContent('4:30, 2.2 km, 143 W, 131 bpm')
  })

  it('shows no last ride before the first one', async () => {
    setup()
    const week = await screen.findByRole('region', { name: 'This week' })
    expect(await within(week).findByText('No rides yet this week')).toBeInTheDocument()
    expect(within(week).queryByRole('group', { name: 'Last ride' })).toBeNull()
  })

  it('greets without a name and shows a person on the badge', async () => {
    setup()
    expect(await screen.findByText(greeting('', new Date()))).toBeInTheDocument()
    const badge = screen.getByRole('button', { name: 'Profile' })
    expect(badge).toHaveTextContent('')
    expect(badge.querySelector('svg')).not.toBeNull()
  })

  it('shows the app name, FTP, Settings and the footer', async () => {
    const { user, props } = setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Pain Cave' })).toBeInTheDocument()
    expect(await screen.findByText('236 W')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    expect(props.onSettings).toHaveBeenCalled()
    expect(
      screen.getByText('Works in Chrome or Edge. Rides are saved in this browser and can be exported as .fit for Strava.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Shifters')).not.toBeInTheDocument()
  })

  it('leaves the theme to Settings', async () => {
    setup()
    await screen.findByText('236 W')
    expect(screen.queryByRole('combobox', { name: 'Theme' })).toBeNull()
  })

  it('imports the tempo fixture and lists it with its length', async () => {
    const { user } = setup()
    await user.upload(screen.getByLabelText('Import .zwo'), zwo(fixture, 'tempo-3x8.zwo'))
    expect(await screen.findByText('Tempo 3 x 8')).toBeInTheDocument()
    expect(screen.getByText('61 min')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Tempo 3 x 8 profile' })).toBeInTheDocument()
    expect((await listWorkouts()).map((w) => w.name)).toEqual(['Tempo 3 x 8'])
  })

  it('names a file with MaxEffort in an error and adds nothing', async () => {
    const { user } = setup()
    await user.upload(screen.getByLabelText('Import .zwo'), zwo(maxEffort, 'sprints.zwo'))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('sprints.zwo')
    expect(alert).toHaveTextContent('Unsupported element <MaxEffort>')
    expect(await listWorkouts()).toEqual([])
    expect(screen.queryByText('Sprints')).not.toBeInTheDocument()
  })

  it('imports several files, saving the good ones and listing each failure', async () => {
    const { user } = setup()
    await user.upload(screen.getByLabelText('Import .zwo'), [
      zwo(fixture, 'tempo-3x8.zwo'),
      zwo(maxEffort, 'sprints.zwo'),
      zwo('<nope', 'broken.zwo'),
    ])
    expect(await screen.findByText('Tempo 3 x 8')).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('sprints.zwo')
    expect(alert).toHaveTextContent('broken.zwo: Not valid XML')
    expect(await listWorkouts()).toHaveLength(1)
  })

  it('deletes a workout from its details after a confirm step', async () => {
    const { user } = setup()
    await user.upload(screen.getByLabelText('Import .zwo'), zwo(fixture, 'tempo-3x8.zwo'))
    expect(screen.queryByRole('button', { name: 'Delete Tempo 3 x 8' })).toBeNull()
    await user.click(await screen.findByRole('button', { name: 'Show Tempo 3 x 8' }))
    const dialog = screen.getByRole('dialog', { name: 'Tempo 3 x 8' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete Tempo 3 x 8' }))
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Delete Tempo 3 x 8' }))
    await user.click(within(dialog).getByRole('button', { name: 'Yes, delete' }))
    await vi.waitFor(() => expect(screen.queryByText('Tempo 3 x 8')).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await listWorkouts()).toEqual([])
  })

  it('lists the FTP test and the test ride above imported workouts', async () => {
    const { user } = setup()
    await user.upload(screen.getByLabelText('Import .zwo'), zwo(fixture, 'tempo-3x8.zwo'))
    await screen.findByText('Tempo 3 x 8')
    const list = screen.getByRole('button', { name: 'Ride FTP test (20 min)' }).closest('ul') as HTMLElement
    const items = within(list).getAllByRole('listitem').filter(li => li.parentElement === list)
    expect(items[0]).toHaveTextContent('Free ride')
    expect(items[1]).toHaveTextContent('FTP test (20 min)')
    expect(items[1]).toHaveTextContent('45 min')
    expect(items[2]).toHaveTextContent('Test ride')
    expect(items[3]).toHaveTextContent('Tempo 3 x 8')
  })

  it('offers no Delete for a built-in workout', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Show FTP test (20 min)' }))
    expect(screen.getByRole('dialog', { name: 'FTP test (20 min)' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete FTP test (20 min)' })).toBeNull()
  })

  it('keeps Ride disabled until a trainer is connected', async () => {
    const { user, props } = setup()
    await user.upload(screen.getByLabelText('Import .zwo'), zwo(fixture, 'tempo-3x8.zwo'))
    const ride = await screen.findByRole('button', { name: 'Ride Tempo 3 x 8' })
    const free = screen.getByRole('button', { name: 'Ride Free ride' })
    expect(ride).toBeDisabled()
    expect(free).toBeDisabled()
    expect(screen.getByText('Connect the trainer to ride.')).toBeInTheDocument()

    const trainerCard = screen.getByRole('group', { name: 'Smart trainer' })
    await user.click(within(trainerCard).getByRole('button', { name: 'Connect' }))
    expect(await within(trainerCard).findByText('Zwift Hub One, connected')).toBeInTheDocument()
    expect(ride).toBeEnabled()
    await user.click(ride)
    expect(props.onRide).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Tempo 3 x 8' }),
      undefined,
      expect.objectContaining({ trainer: expect.objectContaining({ id: 'trainer-1' }), connect: props.connectTrainer }),
    )
  })

  it('opens the workout details from a click on the card and closes them with Escape', async () => {
    const { user } = setup()
    const opener = await screen.findByRole('button', { name: 'Show FTP test (20 min)' })
    await user.click(opener.closest('li') as HTMLElement)
    const dialog = screen.getByRole('dialog', { name: 'FTP test (20 min)' })
    expect(within(dialog).getByRole('list', { name: 'Blocks' }).children).toHaveLength(10)
    expect(within(dialog).getByText('Connect the trainer to ride.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Ride FTP test (20 min)' })).toBeDisabled()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('opens the workout details from the keyboard with the Details button', async () => {
    const { user } = setup()
    ;(await screen.findByRole('button', { name: 'Show FTP test (20 min)' })).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: 'FTP test (20 min)' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('rides the workout from its details popup', async () => {
    const { user, props } = setup()
    await user.click(within(screen.getByRole('group', { name: 'Smart trainer' })).getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('Zwift Hub One, connected')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Show FTP test (20 min)' }))
    const dialog = screen.getByRole('dialog', { name: 'FTP test (20 min)' })
    expect(within(dialog).queryByText('Connect the trainer to ride.')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Ride FTP test (20 min)' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(props.onRide).toHaveBeenCalledWith(expect.objectContaining({ id: 'builtin-ftp-test' }), undefined, expect.anything())
  })

  it('starts a free ride with the connected trainer and heart rate', async () => {
    const { user, props } = setup()
    await user.click(within(screen.getByRole('group', { name: 'Smart trainer' })).getByRole('button', { name: 'Connect' }))
    const hrCard = screen.getByRole('group', { name: 'Heart rate' })
    await user.click(within(hrCard).getByRole('button', { name: 'Connect' }))
    expect(await within(hrCard).findByText('Polar H10, connected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
    expect(props.onRide).toHaveBeenCalledWith(
      null,
      undefined,
      expect.objectContaining({ hr: expect.objectContaining({ id: 'hr-1' }) }),
    )
  })

  it('offers the next session of the training plan and rides it', async () => {
    const today = new Date()
    const pad = (n: number) => String(n).padStart(2, '0')
    const date = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
    const body = { ride: { planId: 'w7-thu-bike', date, workout: { id: 'plan-w7-thu-bike', name: 'Tempo 3 x 8', description: '', blocks: [{ kind: 'steady', durationSec: 3420, power: 0.8 }] } } }
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body)))
    vi.stubGlobal('fetch', fetchMock)
    await saveSettings(mergeSettings({ planUrl: 'http://localhost:3000/api/training/ride' }))
    const { user, props } = setup()
    const card = await screen.findByRole('region', { name: 'Next ride' })
    await within(card).findByText('From your plan, Today')
    expect(within(card).getByRole('heading', { name: 'Tempo 3 x 8' })).toBeInTheDocument()
    expect(card).toHaveTextContent('57 min')
    expect(within(card).getByRole('button', { name: 'Ride Free ride' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/training/ride', expect.anything())
    await user.click(within(screen.getByRole('group', { name: 'Smart trainer' })).getByRole('button', { name: 'Connect' }))
    await user.click(within(card).getByRole('button', { name: 'Ride Tempo 3 x 8 from your plan' }))
    expect(props.onRide).toHaveBeenCalledWith(expect.objectContaining({ id: 'plan-w7-thu-bike', totalSec: 3420 }), undefined, expect.anything())
    vi.unstubAllGlobals()
  })

  it('asks the training plan nothing without an address', async () => {
    const fetchMock = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByRole('button', { name: 'Ride Free ride' })
    expect(fetchMock).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('shows a hint when the plan address does not answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await saveSettings(mergeSettings({ planUrl: 'http://localhost:3000/api/training/ride' }))
    setup()
    expect(await screen.findByText(/Could not reach the training plan/)).toBeInTheDocument()
    expect(screen.queryByText(/From your plan/)).toBeNull()
    vi.unstubAllGlobals()
  })

  it('tries the remembered devices first and saves the connected ids', async () => {
    await saveSettings(mergeSettings({ devices: { trainerId: 'old-trainer', hrId: 'old-hr' } }))
    const { user, props } = setup()
    await screen.findByText('236 W')
    await user.click(within(screen.getByRole('group', { name: 'Smart trainer' })).getByRole('button', { name: 'Connect' }))
    await user.click(within(screen.getByRole('group', { name: 'Heart rate' })).getByRole('button', { name: 'Connect' }))
    await screen.findByText('Polar H10, connected')
    expect(props.connectTrainer).toHaveBeenCalledWith('old-trainer')
    expect(props.connectHeartRate).toHaveBeenCalledWith('old-hr')
    await vi.waitFor(async () => {
      expect((await loadSettings()).devices).toEqual({ trainerId: 'trainer-1', hrId: 'hr-1' })
    })
  })

  it('shows a connect error', async () => {
    const { user } = setup({ connectTrainer: vi.fn(async () => Promise.reject(new Error('GATT failed'))) })
    await user.click(within(screen.getByRole('group', { name: 'Smart trainer' })).getByRole('button', { name: 'Connect' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('GATT failed')
  })

  it('disables connecting without Web Bluetooth and says to use Chrome or Edge', () => {
    delete (navigator as { bluetooth?: unknown }).bluetooth
    setup()
    expect(screen.getByText('Use Chrome or Edge to connect your trainer.')).toBeInTheDocument()
    for (const name of ['Smart trainer', 'Heart rate']) {
      expect(within(screen.getByRole('group', { name })).getByRole('button', { name: 'Connect' })).toBeDisabled()
    }
  })

  it('offers to resume an active ride once the trainer is connected', async () => {
    const ride: Ride = {
      id: 'r1', workoutId: null, name: 'Tempo 3 x 8', startedAt: 1, status: 'active',
      session: null, laps: [], durationSec: 300,
    }
    await createRide(ride)
    const { user, props } = setup()
    const banner = await screen.findByRole('region', { name: 'Resume ride' })
    expect(banner).toHaveTextContent('Tempo 3 x 8')
    const resume = within(banner).getByRole('button', { name: 'Resume' })
    expect(resume).toBeDisabled()
    expect(within(banner).getByText('Connect the trainer to resume.')).toBeInTheDocument()
    await user.click(within(screen.getByRole('group', { name: 'Smart trainer' })).getByRole('button', { name: 'Connect' }))
    await vi.waitFor(() => expect(resume).toBeEnabled())
    await user.click(resume)
    expect(props.onRide).toHaveBeenCalledWith(null, ride, expect.objectContaining({ trainer: expect.anything() }))
  })

  it('shows an error when starting the ride fails and stays on the start screen', async () => {
    const { user } = setup({ onRide: vi.fn(async () => Promise.reject(new Error('Storage is full'))) })
    await user.click(within(screen.getByRole('group', { name: 'Smart trainer' })).getByRole('button', { name: 'Connect' }))
    await screen.findByText('Zwift Hub One, connected')
    await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Storage is full')
  })

  it('reconnects the same strap after a drop without cutting the new link', async () => {
    const first = fakeHr('hr-1')
    const second = fakeHr('hr-1')
    const connectHeartRate = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const { user } = setup({ connectHeartRate })
    const card = screen.getByRole('group', { name: 'Heart rate' })
    await user.click(within(card).getByRole('button', { name: 'Connect' }))
    await within(card).findByText('Polar H10, connected')
    first.drop()
    await user.click(await within(card).findByRole('button', { name: 'Connect' }))
    expect(await within(card).findByText('Polar H10, connected')).toBeInTheDocument()
    expect(first.disconnect).not.toHaveBeenCalled()
    expect(second.disconnect).not.toHaveBeenCalled()
  })

  it('disconnects the old strap when a different one is connected', async () => {
    const first = fakeHr('hr-1')
    const second = fakeHr('hr-2')
    const connectHeartRate = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const { user } = setup({ connectHeartRate })
    const card = screen.getByRole('group', { name: 'Heart rate' })
    await user.click(within(card).getByRole('button', { name: 'Connect' }))
    await within(card).findByText('Polar H10, connected')
    first.drop()
    await user.click(await within(card).findByRole('button', { name: 'Connect' }))
    await within(card).findByText('Polar H10, connected')
    expect(first.disconnect).toHaveBeenCalled()
  })

  it('ends a stale active ride when a fresh ride starts, so only one stays active', async () => {
    await createRide({
      id: 'a-old', workoutId: null, name: 'Old ride', startedAt: 1, status: 'active', session: null, laps: [], durationSec: 60,
    })
    const onRide = vi.fn(async () => {
      await createRide({
        id: 'z-new', workoutId: null, name: 'Free ride', startedAt: 2, status: 'active', session: null, laps: [], durationSec: 0,
      })
    })
    const { user } = setup({ onRide })
    await screen.findByRole('region', { name: 'Resume ride' })
    await user.click(within(screen.getByRole('group', { name: 'Smart trainer' })).getByRole('button', { name: 'Connect' }))
    await screen.findByText('Zwift Hub One, connected')
    await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
    await vi.waitFor(() => expect(onRide).toHaveBeenCalled())
    // The stale ride sorts first, so activeRide() would return it if it were still active.
    expect((await activeRide())?.id).toBe('z-new')
  })

  it('discards the active ride after a confirm step', async () => {
    await createRide({
      id: 'old', workoutId: null, name: 'Old ride', startedAt: 1, status: 'active', session: null, laps: [], durationSec: 60,
    })
    const { user } = setup()
    const banner = await screen.findByRole('region', { name: 'Resume ride' })
    await user.click(within(banner).getByRole('button', { name: 'Discard' }))
    await user.click(within(banner).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('region', { name: 'Resume ride' })).toBeInTheDocument()
    await user.click(within(banner).getByRole('button', { name: 'Discard' }))
    await user.click(within(banner).getByRole('button', { name: 'Yes, discard' }))
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'Resume ride' })).not.toBeInTheDocument())
    expect(await activeRide()).toBeNull()
  })
})

describe('StartScreen device cards: disconnect and icons', () => {
  const card = (title: string) => screen.getByRole('group', { name: title })
  const rideButtons = () => screen.getAllByRole('button', { name: /^Ride / })

  function gate() {
    let release!: () => void
    let fail!: (e: Error) => void
    const promise = new Promise<void>((res, rej) => {
      release = res
      fail = rej
    })
    return { promise, release, fail }
  }

  it('disconnects the trainer: Disconnecting while it runs, then Connect, Ride disabled, id kept', async () => {
    const trainer = fakeTrainer('keep-me')
    const g = gate()
    trainer.disconnect = vi.fn(() => g.promise)
    const { user } = setup({ connectTrainer: vi.fn(async () => trainer) })
    await user.click(within(card('Smart trainer')).getByRole('button', { name: 'Connect' }))
    const disconnect = await within(card('Smart trainer')).findByRole('button', { name: 'Disconnect' })
    for (const b of rideButtons()) expect(b).toBeEnabled()
    await user.click(disconnect)
    expect(trainer.disconnect).toHaveBeenCalledTimes(1)
    expect(await within(card('Smart trainer')).findByText('Disconnecting')).toBeInTheDocument()
    await act(async () => g.release())
    expect(await within(card('Smart trainer')).findByRole('button', { name: 'Connect' })).toBeInTheDocument()
    expect(within(card('Smart trainer')).queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument()
    for (const b of rideButtons()) expect(b).toBeDisabled()
    expect((await loadSettings()).devices.trainerId).toBe('keep-me')
  })

  it('disconnects the heart rate strap', async () => {
    const hr = fakeHr()
    const g = gate()
    hr.disconnect = vi.fn(() => g.promise)
    const { user } = setup({ connectHeartRate: vi.fn(async () => hr) })
    await user.click(within(card('Heart rate')).getByRole('button', { name: 'Connect' }))
    await user.click(await within(card('Heart rate')).findByRole('button', { name: 'Disconnect' }))
    expect(hr.disconnect).toHaveBeenCalledTimes(1)
    expect(await within(card('Heart rate')).findByText('Disconnecting')).toBeInTheDocument()
    await act(async () => g.release())
    expect(await within(card('Heart rate')).findByRole('button', { name: 'Connect' })).toBeInTheDocument()
  })

  it('returns to Connect when disconnect rejects, without an unhandled rejection', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      const trainer = fakeTrainer()
      trainer.disconnect = vi.fn(async () => {
        throw new Error('gatt gone')
      })
      const { user } = setup({ connectTrainer: vi.fn(async () => trainer) })
      await user.click(within(card('Smart trainer')).getByRole('button', { name: 'Connect' }))
      await user.click(await within(card('Smart trainer')).findByRole('button', { name: 'Disconnect' }))
      expect(await within(card('Smart trainer')).findByRole('button', { name: 'Connect' })).toBeInTheDocument()
      await new Promise((r) => setTimeout(r, 20))
      expect(unhandled).not.toHaveBeenCalled()
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      process.off('unhandledRejection', unhandled)
      warn.mockRestore()
    }
  })

  it('shows an icon per card: muted when disconnected, accent when connected', async () => {
    const { user } = setup()
    for (const title of ['Smart trainer', 'Heart rate']) {
      const icon = within(card(title)).getByTestId('device-icon')
      expect(icon.tagName.toLowerCase()).toBe('svg')
      expect(icon).toHaveAttribute('aria-hidden', 'true')
      expect(icon).toHaveClass('text-muted')
      expect(icon).not.toHaveClass('text-accent')
    }
    await user.click(within(card('Smart trainer')).getByRole('button', { name: 'Connect' }))
    await within(card('Smart trainer')).findByRole('button', { name: 'Disconnect' })
    expect(within(card('Smart trainer')).getByTestId('device-icon')).toHaveClass('text-accent')
    expect(within(card('Smart trainer')).getByTestId('device-icon')).not.toHaveClass('text-muted')
    expect(within(card('Heart rate')).getByTestId('device-icon')).toHaveClass('text-muted')
  })

  it('disables Disconnect and Connect while a ride starts', async () => {
    const trainer = fakeTrainer()
    const { user } = setup({
      connectTrainer: vi.fn(async () => trainer),
      onRide: vi.fn(() => new Promise<void>(() => {})),
    })
    await user.click(within(card('Smart trainer')).getByRole('button', { name: 'Connect' }))
    await within(card('Smart trainer')).findByRole('button', { name: 'Disconnect' })
    expect(within(card('Heart rate')).getByRole('button', { name: 'Connect' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
    expect(within(card('Smart trainer')).getByRole('button', { name: 'Disconnect' })).toBeDisabled()
    expect(within(card('Heart rate')).getByRole('button', { name: 'Connect' })).toBeDisabled()
    await user.click(within(card('Smart trainer')).getByRole('button', { name: 'Disconnect' }))
    expect(trainer.disconnect).not.toHaveBeenCalled()
  })

  it('does not start a ride while the trainer is disconnecting', async () => {
    const trainer = fakeTrainer()
    trainer.disconnect = vi.fn(() => new Promise<void>(() => {}))
    const { user, props } = setup({ connectTrainer: vi.fn(async () => trainer) })
    await user.click(within(card('Smart trainer')).getByRole('button', { name: 'Connect' }))
    await user.click(await within(card('Smart trainer')).findByRole('button', { name: 'Disconnect' }))
    for (const b of rideButtons()) {
      expect(b).toBeDisabled()
      await user.click(b)
    }
    expect(props.onRide).not.toHaveBeenCalled()
  })
})

describe('StartScreen reconnect after a page load', () => {
  it('reconnects the remembered trainer and strap without a click', async () => {
    await saveSettings(mergeSettings({ devices: { trainerId: 'trainer-1', hrId: 'hr-1' } }))
    const reconnectTrainer = vi.fn(async () => fakeTrainer())
    const reconnectHeartRate = vi.fn(async () => fakeHr())
    const { props } = setup({ autoReconnect: true, reconnectTrainer, reconnectHeartRate })
    expect(await screen.findByText('Zwift Hub One, connected')).toBeInTheDocument()
    expect(await screen.findByText('Polar H10, connected')).toBeInTheDocument()
    expect(reconnectTrainer).toHaveBeenCalledWith('trainer-1')
    expect(reconnectHeartRate).toHaveBeenCalledWith('hr-1')
    expect(props.connectTrainer).not.toHaveBeenCalled()
    expect(props.connectHeartRate).not.toHaveBeenCalled()
  })

  it('leaves the devices alone without autoReconnect or without remembered ids', async () => {
    await saveSettings(mergeSettings({ devices: { trainerId: 'trainer-1' } }))
    const reconnectTrainer = vi.fn(async () => fakeTrainer())
    const reconnectHeartRate = vi.fn(async () => fakeHr())
    setup({ reconnectTrainer, reconnectHeartRate })
    await screen.findByText('236 W')
    expect(reconnectTrainer).not.toHaveBeenCalled()
    cleanup()
    setup({ autoReconnect: true, reconnectTrainer, reconnectHeartRate })
    await vi.waitFor(() => expect(reconnectTrainer).toHaveBeenCalledTimes(1))
    expect(reconnectHeartRate).not.toHaveBeenCalled()
  })

  it('shows Connecting while it tries and goes back to Connect without an error when the device is away', async () => {
    await saveSettings(mergeSettings({ devices: { trainerId: 'trainer-1' } }))
    let answer: (d: TrainerDevice | null) => void = () => {}
    const reconnectTrainer = vi.fn(() => new Promise<TrainerDevice | null>((r) => { answer = r }))
    setup({ autoReconnect: true, reconnectTrainer })
    const card = screen.getByRole('group', { name: 'Smart trainer' })
    expect(await within(card).findByText('Connecting')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Connect' })).toBeDisabled()
    await act(async () => answer(null))
    expect(within(card).getByText('Not connected')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Connect' })).toBeEnabled()
    expect(within(card).queryByRole('alert')).toBeNull()
  })

  it('lets a device go that connects after the screen went away', async () => {
    await saveSettings(mergeSettings({ devices: { trainerId: 'trainer-1' } }))
    let answer: (d: TrainerDevice | null) => void = () => {}
    const reconnectTrainer = vi.fn(() => new Promise<TrainerDevice | null>((r) => { answer = r }))
    const props = { onRide: vi.fn(), onSettings: vi.fn(), autoReconnect: true, reconnectTrainer }
    const { unmount } = render(<StartScreen {...props} />)
    await vi.waitFor(() => expect(reconnectTrainer).toHaveBeenCalled())
    unmount()
    const late = fakeTrainer()
    await act(async () => answer(late))
    expect(late.disconnect).toHaveBeenCalled()
  })
})

describe('StartScreen simulated devices', () => {
  const card = (title: string) => screen.getByRole('group', { name: title })
  const toggle = () => screen.getByRole('switch', { name: 'Simulated devices' })

  it('has a switch in the header instead of a Use simulated trainer button', async () => {
    setup()
    expect(await screen.findByRole('switch', { name: 'Simulated devices' })).not.toBeChecked()
    expect(screen.queryByRole('button', { name: 'Use simulated trainer' })).toBeNull()
  })

  it('offers the simulated devices in a production build, also in a browser without Bluetooth', async () => {
    vi.stubEnv('DEV', false)
    vi.stubEnv('PROD', true)
    delete (navigator as { bluetooth?: unknown }).bluetooth
    try {
      const { user } = setup()
      expect(screen.getByText('Use Chrome or Edge to connect your trainer.')).toBeInTheDocument()
      await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
      expect(await within(card('Smart trainer')).findByText('Simulated trainer, connected')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Ride Free ride' })).toBeEnabled()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('connects both simulated devices, greys the cards out and hands both to the ride', async () => {
    const { user, props } = setup()
    await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
    expect(toggle()).toBeChecked()
    expect(await within(card('Smart trainer')).findByText('Simulated trainer, connected')).toBeInTheDocument()
    expect(await within(card('Heart rate')).findByText('Simulated heart rate, connected')).toBeInTheDocument()
    for (const title of ['Smart trainer', 'Heart rate']) {
      expect(card(title)).toHaveAttribute('data-simulated')
      expect(within(card(title)).queryAllByRole('button')).toHaveLength(0)
    }
    await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
    expect(props.onRide).toHaveBeenCalledWith(null, undefined, expect.objectContaining({
      trainer: expect.objectContaining({ name: 'Simulated trainer' }),
      hr: expect.objectContaining({ id: 'simulated-hr' }),
    }))
    const s = await loadSettings()
    expect(s.simulateDevices).toBe(true)
    expect(s.devices.trainerId).toBeUndefined()
    expect(s.devices.hrId).toBeUndefined()
    expect(props.connectTrainer).not.toHaveBeenCalled()
    expect(props.connectHeartRate).not.toHaveBeenCalled()
  })

  it('lets connected real devices go when switched on', async () => {
    const trainer = fakeTrainer()
    const strap = fakeHr()
    const { user } = setup({ connectTrainer: vi.fn(async () => trainer), connectHeartRate: vi.fn(async () => strap) })
    await user.click(within(card('Smart trainer')).getByRole('button', { name: 'Connect' }))
    await within(card('Smart trainer')).findByText('Zwift Hub One, connected')
    await user.click(within(card('Heart rate')).getByRole('button', { name: 'Connect' }))
    await within(card('Heart rate')).findByText('Polar H10, connected')
    await user.click(toggle())
    expect(await within(card('Smart trainer')).findByText('Simulated trainer, connected')).toBeInTheDocument()
    expect(await within(card('Heart rate')).findByText('Simulated heart rate, connected')).toBeInTheDocument()
    expect(trainer.disconnect).toHaveBeenCalled()
    expect(strap.disconnect).toHaveBeenCalled()
  })

  it('disconnects the simulated devices when switched off and offers Connect again', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
    await within(card('Heart rate')).findByText('Simulated heart rate, connected')
    await user.click(toggle())
    expect(toggle()).not.toBeChecked()
    expect(await within(card('Smart trainer')).findByRole('button', { name: 'Connect' })).toBeInTheDocument()
    expect(within(card('Heart rate')).getByText('Not connected, optional')).toBeInTheDocument()
    expect(card('Smart trainer')).not.toHaveAttribute('data-simulated')
    for (const b of screen.getAllByRole('button', { name: /^Ride / })) expect(b).toBeDisabled()
    await waitFor(async () => expect((await loadSettings()).simulateDevices).toBe(false))
  })

  it('comes back on after a reload without reconnecting remembered devices', async () => {
    await saveSettings(mergeSettings({ simulateDevices: true, devices: { trainerId: 'trainer-1', hrId: 'hr-1' } }))
    const reconnectTrainer = vi.fn(async () => fakeTrainer())
    const reconnectHeartRate = vi.fn(async () => fakeHr())
    setup({ autoReconnect: true, reconnectTrainer, reconnectHeartRate })
    expect(await within(card('Smart trainer')).findByText('Simulated trainer, connected')).toBeInTheDocument()
    expect(await within(card('Heart rate')).findByText('Simulated heart rate, connected')).toBeInTheDocument()
    expect(toggle()).toBeChecked()
    expect(reconnectTrainer).not.toHaveBeenCalled()
    expect(reconnectHeartRate).not.toHaveBeenCalled()
  })
})
