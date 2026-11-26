import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach } from 'vitest'
import { resetDb } from './storage/db'
import App from './App'

beforeEach(async () => {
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
  await user.click(await screen.findByRole('button', { name: 'Simulated free ride' }))
  expect(await screen.findByRole('heading', { name: 'Free ride' })).toBeInTheDocument()
  await user.keyboard(' ')
  await user.click(await screen.findByRole('button', { name: 'End ride' }))
  expect(await screen.findByText('Ride complete')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.getByText('Trainer')).toBeInTheDocument()
})
