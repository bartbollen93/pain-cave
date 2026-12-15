import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, vi } from 'vitest'
import type { TrainerDevice } from './devices/types'
import { resetDb } from './storage/db'
import { activeRide, appendSamples, createRide, getRide, listRides } from './storage/rides'
import { DEFAULT_SETTINGS, saveSettings } from './storage/settings'
import App from './App'

const created = vi.hoisted(() => [] as TrainerDevice[])
vi.mock('./devices/simulated', async (importOriginal) => {
  const real = await importOriginal<typeof import('./devices/simulated')>()
  return {
    ...real,
    createSimulatedTrainer: (...args: Parameters<typeof real.createSimulatedTrainer>) => {
      const t = real.createSimulatedTrainer(...args)
      vi.spyOn(t, 'disconnect')
      created.push(t)
      return t
    },
  }
})

beforeEach(async () => {
  created.length = 0
  await resetDb()
  await saveSettings({ ...DEFAULT_SETTINGS, welcomed: true })
})
afterEach(() => {
  vi.useRealTimers()
})

// Start counts down three seconds on performance.now; only that clock and its interval are faked.
async function pressStartAndCountDown(user: ReturnType<typeof userEvent.setup>) {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  await user.click(await screen.findByRole('button', { name: 'Start' }))
  expect(screen.getByRole('dialog', { name: 'Starting in' })).toBeInTheDocument()
  await act(async () => {
    vi.advanceTimersByTime(3000)
  })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  vi.useRealTimers()
}

it('renders the start screen title', async () => {
  render(<App />)
  expect(await screen.findByText('Pain Cave')).toBeInTheDocument()
})

it('still opens home when the settings cannot be read', async () => {
  const settings = await import('./storage/settings')
  vi.spyOn(settings, 'loadSettings').mockRejectedValueOnce(new Error('blocked'))
  render(<App />)
  expect(await screen.findByText('Pain Cave')).toBeInTheDocument()
})

it('opens settings in a popup over the start screen and closes it', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Settings' })
  expect(screen.getByText('Pain Cave')).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(dialog).not.toBeInTheDocument()
  expect(screen.getByText('Pain Cave')).toBeInTheDocument()
})

it('shows the start screen without the rides deleted in settings once the popup closes', async () => {
  await createRide({ id: 'gone', workoutId: null, name: 'Old ride', startedAt: new Date(2026, 10, 20).getTime(), status: 'done', session: null, laps: [], durationSec: 60, distanceM: 1, powerPerMin: [] })
  const user = userEvent.setup()
  render(<App />)
  expect(await screen.findByRole('button', { name: /^Open ride Old ride/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Settings' })
  await user.click(await within(dialog).findByRole('button', { name: 'Delete all rides' }))
  await user.click(within(dialog).getByRole('button', { name: 'Yes, delete' }))
  await within(dialog).findByText('All rides deleted')
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Open ride Old ride/ })).not.toBeInTheDocument())
})

it('opens the profile in a popup from the badge and from settings', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Profile' }))
  let profile = await screen.findByRole('dialog', { name: 'Profile' })
  await user.click(within(profile).getByRole('button', { name: 'Close' }))
  expect(profile).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Settings' }))
  await user.click(await within(await screen.findByRole('dialog', { name: 'Settings' })).findByRole('button', { name: 'Profile' }))
  profile = await screen.findByRole('dialog', { name: 'Profile' })
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  await user.click(within(profile).getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByText('Pain Cave')).toBeInTheDocument()
})

it('greets with the name changed on the profile once the popup closes', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Profile' }))
  const profile = await screen.findByRole('dialog', { name: 'Profile' })
  await user.type(await within(profile).findByLabelText('Name'), 'Sam{Enter}')
  await user.click(within(profile).getByRole('button', { name: 'Close' }))
  expect(await screen.findByText(/Sam/)).toBeInTheDocument()
})

it('opens every ride from the home screen and comes back the same way', async () => {
  const day = new Date(2026, 10, 20).getTime()
  for (let i = 0; i < 6; i++) {
    await createRide({ id: `r${i}`, workoutId: null, name: `Ride ${i}`, startedAt: day + i * 1000, status: 'done', session: null, laps: [], durationSec: 60, distanceM: 1, powerPerMin: [] })
  }
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'All activities (6)' }))
  expect(await screen.findByRole('heading', { name: 'Activities', level: 1 })).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: /^Open ride Ride 0/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Ride 0' })
  // The popup opens over the Activities screen, so closing it leaves you there.
  expect(screen.getByRole('heading', { name: 'Activities', level: 1 })).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(dialog).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Activities', level: 1 })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Home' }))
  expect(await screen.findByText('Pain Cave')).toBeInTheDocument()
})

it('rides, ends the ride, shows the summary and goes back to start', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
  await screen.findByText('Simulated trainer, connected')
  await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
  expect(await screen.findByRole('heading', { name: 'Free ride', level: 1 })).toBeInTheDocument()
  await pressStartAndCountDown(user)
  await user.keyboard(' ')
  await user.click(await screen.findByRole('button', { name: 'End ride' }))
  expect(await screen.findByText('Ride complete')).toBeInTheDocument()
  expect(created[0].disconnect).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.getByText('Pain Cave')).toBeInTheDocument()
  expect(created[0].disconnect).toHaveBeenCalled()
  // The switch stays on, so the home screen connects a fresh simulated trainer.
  const card = screen.getByRole('group', { name: 'Smart trainer' })
  expect(await within(card).findByText('Simulated trainer, connected')).toBeInTheDocument()
  expect(created).toHaveLength(2)
})

it('resumes an active ride behind the Ride restored popup', async () => {
  await createRide({
    id: 'r1', workoutId: null, name: 'Free ride', startedAt: Date.now() - 60_000, status: 'active',
    session: null, laps: [], durationSec: 60,
  })
  const user = userEvent.setup()
  render(<App />)
  const banner = await screen.findByRole('region', { name: 'Resume ride' })
  await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
  await screen.findByText('Simulated trainer, connected')
  await user.click(within(banner).getByRole('button', { name: 'Resume' }))
  expect(await screen.findByRole('heading', { name: 'Free ride', level: 1 })).toBeInTheDocument()
  expect(await screen.findByRole('dialog', { name: 'Ride restored' })).toBeInTheDocument()
  expect((await getRide('r1'))?.status).toBe('active')
})

it('carries a failed load release to the summary', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
  await screen.findByText('Simulated trainer, connected')
  vi.spyOn(created[0], 'dropLoad').mockRejectedValue(new Error('not confirmed'))
  await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
  expect(await screen.findByRole('heading', { name: 'Free ride', level: 1 })).toBeInTheDocument()
  await pressStartAndCountDown(user)
  await user.keyboard(' ')
  await user.click(await screen.findByRole('button', { name: 'End ride' }))
  expect(await screen.findByText('Ride complete')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Load release failed, stop pedalling hard')
})

it('loads the ride behind a Start popup and sends nothing until Start', async () => {
  // Only the ride clock and its tick are faked; IndexedDB and the test helpers keep real timeouts.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'], shouldAdvanceTime: true })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(<App />)
  await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
  await screen.findByText('Simulated trainer, connected')
  const trainer = created[0]
  const setTargetPower = vi.spyOn(trainer, 'setTargetPower')
  const send = vi.spyOn(trainer, 'send')
  await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
  const dialog = await screen.findByRole('dialog', { name: 'Free ride' })
  expect(within(dialog).getByRole('button', { name: 'Start' })).toHaveFocus()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000)
  })
  expect(setTargetPower).not.toHaveBeenCalled()
  expect(send).not.toHaveBeenCalled()
  expect(document.querySelector('[data-readout="elapsed"]')?.textContent).toBe('0:00')
  await user.click(within(dialog).getByRole('button', { name: 'Start' }))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2900)
  })
  expect(send).not.toHaveBeenCalled()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100)
  })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000)
  })
  expect(send).toHaveBeenCalled()
  expect(document.querySelector('[data-readout="elapsed"]')?.textContent).toMatch(/^0:0[12]$/)
})

it('Cancel on the ready popup returns to start and stores no ride', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
  await screen.findByText('Simulated trainer, connected')
  await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
  const dialog = await screen.findByRole('dialog', { name: 'Free ride' })
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(await screen.findByText('Pain Cave')).toBeInTheDocument()
  expect(screen.queryByText('Ride complete')).not.toBeInTheDocument()
  expect(created[0].disconnect).toHaveBeenCalled()
  expect(await listRides()).toHaveLength(0)
  expect(await activeRide()).toBeNull()
})

it('a reload during the ready popup offers no ride to resume', async () => {
  const user = userEvent.setup()
  const first = render(<App />)
  await user.click(await screen.findByRole('switch', { name: 'Simulated devices' }))
  await screen.findByText('Simulated trainer, connected')
  await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
  await screen.findByRole('dialog', { name: 'Free ride' })
  first.unmount()
  expect(await activeRide()).toBeNull()
  render(<App />)
  await screen.findByRole('switch', { name: 'Simulated devices' })
  await new Promise(r => setTimeout(r, 200))
  expect(screen.queryByRole('region', { name: 'Resume ride' })).not.toBeInTheDocument()
})

describe('activities', () => {
  async function pastRide() {
    await createRide({
      id: 'past', workoutId: null, name: 'Tempo 3 x 8', startedAt: new Date(2026, 10, 26, 21, 40).getTime(), status: 'done',
      session: null, laps: [], durationSec: 125, distanceM: 1000, powerPerMin: [100, 100, 100],
    })
    await appendSamples('past', [{ t: 0, watts: 250, cadence: 90, hr: null, speedMs: 8, distanceM: 8, targetW: null }])
  }

  it('opens a finished ride from the start screen in a popup and closes it back to the start screen', async () => {
    await pastRide()
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Open ride Tempo 3 x 8, Thu 26 Nov' }))
    const dialog = await screen.findByRole('dialog', { name: 'Tempo 3 x 8' })
    expect(within(dialog).getByLabelText('Time')).toHaveTextContent('2:05')
    expect(await within(within(dialog).getByLabelText('Average power')).findByText('250')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pain Cave' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Activities' })).toBeInTheDocument()
  })
})
