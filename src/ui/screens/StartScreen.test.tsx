import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, vi } from 'vitest'
import type { ConnectionState, HeartRateDevice, TrainerDevice } from '../../devices/types'
import { resetDb } from '../../storage/db'
import { createRide, type Ride } from '../../storage/rides'
import { loadSettings, mergeSettings, saveSettings } from '../../storage/settings'
import { listWorkouts } from '../../storage/workouts'
import fixture from '../../workout/fixtures/tempo-3x8.zwo?raw'
import { StartScreen } from './StartScreen'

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

function fakeHr(id = 'hr-1'): HeartRateDevice {
  return {
    id,
    name: 'Polar H10',
    onHr: () => () => {},
    onState: (cb) => {
      cb('connected')
      return () => {}
    },
    disconnect: vi.fn(async () => {}),
  }
}

function setup(over: Partial<Parameters<typeof StartScreen>[0]> = {}) {
  const props = {
    onRide: vi.fn(),
    onSettings: vi.fn(),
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
  it('shows the app name, FTP, Settings and the footer', async () => {
    const { user, props } = setup()
    expect(screen.getByText('Trainer')).toBeInTheDocument()
    expect(await screen.findByText('236 W')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    expect(props.onSettings).toHaveBeenCalled()
    expect(
      screen.getByText('Works in Chrome or Edge. Rides are saved in this browser and can be exported as .fit for Strava.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Shifters')).not.toBeInTheDocument()
  })

  it('imports the tempo fixture and lists it with its length', async () => {
    const { user } = setup()
    await user.upload(screen.getByLabelText('Import .zwo'), zwo(fixture, 'tempo-3x8.zwo'))
    expect(await screen.findByText('Tempo 3 x 8')).toBeInTheDocument()
    expect(screen.getByText('61 min')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Tempo 3 x 8 profile' })).toBeInTheDocument()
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

  it('deletes a workout after a confirm step', async () => {
    const { user } = setup()
    await user.upload(screen.getByLabelText('Import .zwo'), zwo(fixture, 'tempo-3x8.zwo'))
    await screen.findByText('Tempo 3 x 8')
    await user.click(screen.getByRole('button', { name: 'Delete Tempo 3 x 8' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Tempo 3 x 8')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete Tempo 3 x 8' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(screen.queryByText('Tempo 3 x 8')).not.toBeInTheDocument()
    expect(await listWorkouts()).toEqual([])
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
})
