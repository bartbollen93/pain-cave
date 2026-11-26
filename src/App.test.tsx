import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, vi } from 'vitest'
import type { TrainerDevice } from './devices/types'
import { resetDb } from './storage/db'
import { createRide, getRide } from './storage/rides'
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
})

it('renders the start screen title', () => {
  render(<App />)
  expect(screen.getByText('Trainer')).toBeInTheDocument()
})

it('opens settings and comes back', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Settings' }))
  expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.getByText('Trainer')).toBeInTheDocument()
})

it('rides, ends the ride, shows the summary and goes back to start', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Use simulated trainer' }))
  await screen.findByText(/connected$/)
  await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
  expect(await screen.findByRole('heading', { name: 'Free ride' })).toBeInTheDocument()
  await user.keyboard(' ')
  await user.click(await screen.findByRole('button', { name: 'End ride' }))
  expect(await screen.findByText('Ride complete')).toBeInTheDocument()
  expect(created[0].disconnect).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.getByText('Trainer')).toBeInTheDocument()
  expect(created[0].disconnect).toHaveBeenCalled()
  const card = screen.getByRole('group', { name: 'Smart trainer' })
  expect(within(card).getByText('Not connected')).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: 'Use simulated trainer' })).toBeInTheDocument()
})

it('resumes an active ride paused until Space', async () => {
  await createRide({
    id: 'r1', workoutId: null, name: 'Free ride', startedAt: Date.now() - 60_000, status: 'active',
    session: null, laps: [], durationSec: 60,
  })
  const user = userEvent.setup()
  render(<App />)
  const banner = await screen.findByRole('region', { name: 'Resume ride' })
  await user.click(screen.getByRole('button', { name: 'Use simulated trainer' }))
  await screen.findByText(/connected$/)
  await user.click(within(banner).getByRole('button', { name: 'Resume' }))
  expect(await screen.findByRole('heading', { name: 'Free ride' })).toBeInTheDocument()
  expect(screen.getByText(/paused/i)).toBeInTheDocument()
  expect((await getRide('r1'))?.status).toBe('active')
})

it('carries a failed load release to the summary', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Use simulated trainer' }))
  await screen.findByText(/connected$/)
  vi.spyOn(created[0], 'dropLoad').mockRejectedValue(new Error('not confirmed'))
  await user.click(screen.getByRole('button', { name: 'Ride Free ride' }))
  expect(await screen.findByRole('heading', { name: 'Free ride' })).toBeInTheDocument()
  await user.keyboard(' ')
  await user.click(await screen.findByRole('button', { name: 'End ride' }))
  expect(await screen.findByText('Ride complete')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Load release failed, stop pedalling hard')
})
