import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSimulatedTrainer } from '../../devices/simulated'
import { RideController } from '../../ride/controller'
import { resetDb } from '../../storage/db'
import { createRide, type Ride } from '../../storage/rides'
import { DEFAULT_SETTINGS, type Settings } from '../../storage/settings'
import { ThemeShortcut } from '../../theme/ThemeShortcut'
import type { Workout } from '../../workout/types'
import { RideScreen } from './RideScreen'

let clock = 0
const now = () => clock
const settings: Settings = { ...DEFAULT_SETTINGS, ftp: 200 }

// 100 W for 60 s, then 160 W for 60 s.
const workout: Workout = {
  id: 'w', name: 'Tempo test', description: '', totalSec: 120,
  blocks: [
    { kind: 'steady', durationSec: 60, power: 0.5 },
    { kind: 'steady', durationSec: 60, power: 0.8 },
  ],
}

const cleanup: (() => Promise<unknown>)[] = []
beforeEach(async () => {
  await resetDb()
  clock = 0
  document.documentElement.dataset.theme = 'dark'
})
afterEach(async () => {
  for (const f of cleanup.splice(0)) await f()
})

// Starts the controller paused, the way App does for every ride, and spies on every trainer command.
async function setup(opts: { workout?: Workout | null; resume?: Ride } = {}) {
  const sim = createSimulatedTrainer({ now })
  const setTargetPower = vi.spyOn(sim, 'setTargetPower')
  const send = vi.spyOn(sim, 'send')
  const dropLoad = vi.spyOn(sim, 'dropLoad')
  const w = opts.workout === undefined ? workout : opts.workout
  const c = new RideController({ trainer: sim, settings, workout: w, now, resume: opts.resume })
  cleanup.push(() => c.dispose(), () => sim.disconnect())
  await c.start({ paused: true })
  await c.tick()
  const onFinish = vi.fn()
  const onReconnect = vi.fn(async () => {})
  const user = userEvent.setup()
  render(
    <>
      <ThemeShortcut />
      <RideScreen controller={c} settings={settings} onFinish={onFinish} onReconnect={onReconnect} />
    </>,
  )
  return { c, sim, user, onFinish, onReconnect, setTargetPower, send, dropLoad }
}

const gate = () => screen.getByRole('dialog', { name: /.+/ })

async function startRiding(s: Awaited<ReturnType<typeof setup>>) {
  await s.user.click(screen.getByRole('button', { name: 'Start' }))
  await waitFor(() => expect(s.c.getSnapshot().paused).toBe(false))
}

describe('Ride popup, ready state', () => {
  it('shows the workout, its length and first block, the devices and a focused Start', async () => {
    await setup()
    const dialog = screen.getByRole('dialog', { name: 'Tempo test' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(within(dialog).getByText('2 min, starts at 100 W')).toBeInTheDocument()
    expect(within(dialog).getByText('Simulated trainer connected')).toBeInTheDocument()
    expect(within(dialog).getByText('Heart rate not connected, optional')).toBeInTheDocument()
    expect(within(dialog).getByText('Press Space or Enter')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Start' })).toHaveFocus()
  })

  it('shows Free ride with ERG off for a ride without a workout', async () => {
    await setup({ workout: null })
    const dialog = screen.getByRole('dialog', { name: 'Free ride' })
    expect(within(dialog).getByText('ERG off, virtual gears')).toBeInTheDocument()
  })

  it('sends nothing to the trainer and keeps the clock at 0 while it waits', async () => {
    const { c, setTargetPower, send } = await setup()
    clock = 5000
    await act(() => c.tick())
    clock = 9000
    await act(() => c.tick())
    expect(setTargetPower).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    expect(c.getSnapshot().rideSec).toBe(0)
    expect(c.getSnapshot().session?.elapsedMs).toBe(0)
  })

  it('starts the ride on a click on Start and sends the first target', async () => {
    const s = await setup()
    await startRiding(s)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await act(() => s.c.tick())
    expect(s.setTargetPower).toHaveBeenCalledWith(100)
    clock = 3000
    await act(() => s.c.tick())
    expect(s.c.getSnapshot().rideSec).toBe(3)
  })

  it('starts the ride on Space with focus on Start', async () => {
    const s = await setup()
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus()
    await s.user.keyboard(' ')
    await waitFor(() => expect(s.c.getSnapshot().paused).toBe(false))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await act(() => s.c.tick())
    expect(s.setTargetPower).toHaveBeenCalledWith(100)
  })

  it('starts the ride on Enter with focus on Start', async () => {
    const s = await setup()
    await s.user.keyboard('{Enter}')
    await waitFor(() => expect(s.c.getSnapshot().paused).toBe(false))
  })

  it('ends the ride from the popup and hands it over', async () => {
    const { user, onFinish } = await setup()
    await user.click(within(gate()).getByRole('button', { name: 'End ride' }))
    await vi.waitFor(() => expect(onFinish).toHaveBeenCalledOnce())
    expect(onFinish.mock.calls[0][0]).toMatchObject({ status: 'done' })
  })
})

describe('Ride popup, paused state', () => {
  it('Space during the ride drops the load first, then shows Paused with Resume focused', async () => {
    const s = await setup()
    await startRiding(s)
    clock = 4000
    await act(() => s.c.tick())
    const pausedAtDrop: boolean[] = []
    s.dropLoad.mockImplementation(async () => {
      pausedAtDrop.push(s.c.getSnapshot().paused)
    })
    await s.user.keyboard(' ')
    const dialog = await screen.findByRole('dialog', { name: 'Paused' })
    expect(pausedAtDrop).toEqual([false])
    expect(s.c.getSnapshot().paused).toBe(true)
    expect(within(dialog).getByRole('button', { name: 'Resume' })).toHaveFocus()
    expect(within(dialog).getByRole('button', { name: 'End ride' })).toBeInTheDocument()
    expect(within(dialog).getByText('Press Space to resume')).toBeInTheDocument()
    expect(within(dialog).getByText('0:04')).toBeInTheDocument()
    expect(within(dialog).getByText('1:56')).toBeInTheDocument()
  })

  it('Resume continues the ride', async () => {
    const s = await setup()
    await startRiding(s)
    await s.user.keyboard(' ')
    await screen.findByRole('dialog', { name: 'Paused' })
    await s.user.keyboard(' ')
    await waitFor(() => expect(s.c.getSnapshot().paused).toBe(false))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('End ride from the paused popup reaches the hand-over', async () => {
    const s = await setup()
    await startRiding(s)
    await s.user.keyboard(' ')
    const dialog = await screen.findByRole('dialog', { name: 'Paused' })
    await s.user.click(within(dialog).getByRole('button', { name: 'End ride' }))
    await vi.waitFor(() => expect(s.onFinish).toHaveBeenCalledOnce())
  })
})

describe('Ride popup, restored and disconnected', () => {
  it('shows Ride restored for a resumed ride', async () => {
    const saved: Ride = {
      id: 'r1', workoutId: null, name: 'Free ride', startedAt: 0, status: 'active',
      session: null, laps: [], durationSec: 60,
    }
    await createRide(saved)
    await setup({ workout: null, resume: saved })
    const dialog = screen.getByRole('dialog', { name: 'Ride restored' })
    expect(within(dialog).getByRole('button', { name: 'Resume' })).toHaveFocus()
    expect(within(dialog).getByText('1:00')).toBeInTheDocument()
  })

  it('shows Trainer disconnected with Reconnect and no Resume', async () => {
    const s = await setup()
    await startRiding(s)
    act(() => s.sim.failNow())
    const dialog = await screen.findByRole('dialog', { name: 'Trainer disconnected' })
    expect(within(dialog).queryByRole('button', { name: 'Resume' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
    const reconnect = within(dialog).getByRole('button', { name: 'Reconnect trainer' })
    expect(reconnect).toHaveFocus()
    expect(within(dialog).getByRole('button', { name: 'End ride' })).toBeInTheDocument()
    await s.user.click(reconnect)
    expect(s.onReconnect).toHaveBeenCalledOnce()
  })

  it('hides Start when the trainer drops before the first start', async () => {
    const s = await setup()
    act(() => s.sim.failNow())
    const dialog = await screen.findByRole('dialog', { name: 'Trainer disconnected' })
    expect(within(dialog).queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
  })

  it('keeps the load release warning visible while paused', async () => {
    const s = await setup()
    await startRiding(s)
    s.dropLoad.mockRejectedValue(new Error('not confirmed'))
    await s.user.keyboard(' ')
    const dialog = await screen.findByRole('dialog', { name: 'Paused' })
    expect(within(dialog).getByRole('alert')).toHaveTextContent('The trainer did not confirm the load release')
  })
})

describe('Ride popup, keys and focus', () => {
  it('ignores ride shortcuts while open, but help and theme still work', async () => {
    const s = await setup()
    const before = s.c.getSnapshot()
    await s.user.keyboard('{ArrowUp}')
    await s.user.keyboard('e')
    await s.user.keyboard('{ArrowRight}')
    const after = s.c.getSnapshot()
    expect(after.mode).toBe('erg')
    expect(after.targetW).toBe(before.targetW)
    expect(after.session?.blockIndex).toBe(0)
    expect(after.gear).toBe(before.gear)

    await s.user.keyboard('t')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('insert-coin'))

    await s.user.keyboard('?')
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument()
    await s.user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Tempo test' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus()
  })

  it('does not close on Escape', async () => {
    const s = await setup()
    await s.user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Tempo test' })).toBeInTheDocument()
    expect(s.c.getSnapshot().paused).toBe(true)
  })

  it('traps focus: Tab cycles through the popup buttons only', async () => {
    const s = await setup()
    const start = screen.getByRole('button', { name: 'Start' })
    const end = within(gate()).getByRole('button', { name: 'End ride' })
    expect(start).toHaveFocus()
    await s.user.tab()
    expect(end).toHaveFocus()
    await s.user.tab()
    expect(start).toHaveFocus()
    await s.user.tab({ shift: true })
    expect(end).toHaveFocus()
  })
})
