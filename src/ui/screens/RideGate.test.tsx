import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSimulatedTrainer } from '../../devices/simulated'
import { RideController } from '../../ride/controller'
import { resetDb } from '../../storage/db'
import { createRide, type Ride } from '../../storage/rides'
import { DEFAULT_SETTINGS, type Settings } from '../../storage/settings'
import { ThemeShortcut } from '../../theme/ThemeShortcut'
import type { Workout } from '../../workout/types'
import { playCue } from '../components/useCountdownSound'
import { RideScreen } from './RideScreen'

vi.mock('../components/useCountdownSound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/useCountdownSound')>()),
  playCue: vi.fn(),
}))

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
  // The countdown reads performance.now and checks it on an interval; IndexedDB keeps real timeouts.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
})
afterEach(async () => {
  vi.useRealTimers()
  for (const f of cleanup.splice(0)) await f()
})

// Moves the countdown clock (and its interval) forward.
async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}

// Starts the controller paused, the way App does for every ride, and spies on every trainer command.
async function setup(opts: { workout?: Workout | null; resume?: Ride; settings?: Settings } = {}) {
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
  const onCancel = vi.fn()
  const user = userEvent.setup()
  const view = render(
    <>
      <ThemeShortcut />
      <RideScreen controller={c} settings={opts.settings ?? settings} onFinish={onFinish} onReconnect={onReconnect} onCancel={onCancel} />
    </>,
  )
  return { c, sim, user, view, onFinish, onReconnect, onCancel, setTargetPower, send, dropLoad }
}

const gate = () => screen.getByRole('dialog', { name: /.+/ })

async function startRiding(s: Awaited<ReturnType<typeof setup>>) {
  await s.user.click(screen.getByRole('button', { name: 'Start' }))
  await advance(3000)
  expect(s.c.getSnapshot().paused).toBe(false)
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
    // The soft start eases in from half the 100 W target.
    expect(s.setTargetPower).toHaveBeenCalledWith(50)
    clock = 3000
    await act(() => s.c.tick())
    expect(s.c.getSnapshot().rideSec).toBe(3)
  })

  it('starts the ride on Space with focus on Start', async () => {
    const s = await setup()
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus()
    await s.user.keyboard(' ')
    expect(screen.getByRole('dialog', { name: 'Starting in' })).toBeInTheDocument()
    await advance(3000)
    expect(s.c.getSnapshot().paused).toBe(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await act(() => s.c.tick())
    // The soft start eases in from half the 100 W target.
    expect(s.setTargetPower).toHaveBeenCalledWith(50)
  })

  it('starts the ride on Enter with focus on Start', async () => {
    const s = await setup()
    await s.user.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: 'Starting in' })).toBeInTheDocument()
    await advance(3000)
    expect(s.c.getSnapshot().paused).toBe(false)
  })

  it('offers Cancel instead of End ride, which leaves without finishing a ride', async () => {
    const { c, user, onFinish, onCancel } = await setup()
    expect(within(gate()).queryByRole('button', { name: 'End ride' })).not.toBeInTheDocument()
    await user.click(within(gate()).getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onFinish).not.toHaveBeenCalled()
    expect(c.getSnapshot().finished).toBe(false)
  })

  it('shows neutral power colours behind the popup', async () => {
    const { c, sim } = await setup()
    // The released simulated trainer reads 40 W against a 100 W target.
    await advance(600)
    clock = 1000
    await act(() => c.tick())
    expect(c.getSnapshot().wattsAvg).toBe(40)
    expect(screen.queryByText(/Out of range/)).not.toBeInTheDocument()
    expect(screen.getByText('40')).not.toHaveClass('text-out')
    void sim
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
    await advance(3000)
    expect(s.c.getSnapshot().paused).toBe(false)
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
    // Nothing was ridden, so there is nothing to end: Cancel leaves without a summary.
    expect(within(dialog).queryByRole('button', { name: 'End ride' })).not.toBeInTheDocument()
    await s.user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(s.onCancel).toHaveBeenCalledOnce()
    expect(s.onFinish).not.toHaveBeenCalled()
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
    const end = within(gate()).getByRole('button', { name: 'Cancel' })
    expect(start).toHaveFocus()
    await s.user.tab()
    expect(end).toHaveFocus()
    await s.user.tab()
    expect(start).toHaveFocus()
    await s.user.tab({ shift: true })
    expect(end).toHaveFocus()
  })
})

describe('Ride popup, held keys', () => {
  it('a held Space after the pause does not resume the ride', async () => {
    const s = await setup()
    await startRiding(s)
    await s.user.keyboard(' ')
    const resume = await screen.findByRole('button', { name: 'Resume' })
    expect(resume).toHaveFocus()
    const notPrevented = fireEvent.keyDown(resume, { key: ' ', code: 'Space', repeat: true })
    expect(notPrevented).toBe(false)
    fireEvent.keyUp(resume, { key: ' ', code: 'Space' })
    // Whatever the browser does with the release, a keyboard click without a fresh press is ignored.
    fireEvent.click(resume, { detail: 0 })
    expect(s.c.getSnapshot().paused).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Paused' })).toBeInTheDocument()
    await s.user.keyboard(' ')
    await advance(3000)
    expect(s.c.getSnapshot().paused).toBe(false)
  })

  it('a held Enter does not press Start', async () => {
    const s = await setup()
    const start = screen.getByRole('button', { name: 'Start' })
    const notPrevented = fireEvent.keyDown(start, { key: 'Enter', code: 'Enter', repeat: true })
    expect(notPrevented).toBe(false)
    fireEvent.click(start, { detail: 0 })
    expect(s.c.getSnapshot().paused).toBe(true)
    expect(s.setTargetPower).not.toHaveBeenCalled()
    await s.user.keyboard('{Enter}')
    await advance(3000)
    expect(s.c.getSnapshot().paused).toBe(false)
  })

  it('a mouse click on Start still works without a key press', async () => {
    const s = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }), { detail: 1 })
    await advance(3000)
    expect(s.c.getSnapshot().paused).toBe(false)
  })
})

describe('Countdown before the ride starts', () => {
  const number = () => screen.getByTestId('countdown')
  const cues = () => vi.mocked(playCue).mock.calls.map(([cue]) => cue)
  beforeEach(() => vi.mocked(playCue).mockClear())

  it('beeps on 3, 2 and 1 and plays the go tone as the ride starts', async () => {
    const s = await setup()
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    expect(cues()).toEqual(['tick'])
    await advance(1000)
    expect(cues()).toEqual(['tick', 'tick'])
    await advance(1000)
    expect(cues()).toEqual(['tick', 'tick', 'tick'])
    await advance(1000)
    expect(cues()).toEqual(['tick', 'tick', 'tick', 'go'])
  })

  it('plays no go tone when the countdown is cancelled', async () => {
    const s = await setup()
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    await advance(1000)
    await s.user.click(screen.getByRole('button', { name: 'Cancel' }))
    await advance(3000)
    expect(cues()).toEqual(['tick', 'tick'])
  })

  it('stays silent when the countdown beep is off', async () => {
    const s = await setup({ settings: { ...settings, blockSound: false } })
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    await advance(3000)
    expect(cues()).toEqual([])
  })

  it('counts 3, 2, 1 and only then resumes, once', async () => {
    const s = await setup()
    const toggle = vi.spyOn(s.c, 'togglePause')
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    const dialog = screen.getByRole('dialog', { name: 'Starting in' })
    expect(number()).toHaveTextContent('3')
    expect(number()).toHaveAttribute('aria-live', 'assertive')
    await advance(999)
    expect(number()).toHaveTextContent('3')
    await advance(1)
    expect(number()).toHaveTextContent('2')
    await advance(1000)
    expect(number()).toHaveTextContent('1')
    await advance(900)
    expect(toggle).not.toHaveBeenCalled()
    expect(s.c.getSnapshot().paused).toBe(true)
    await act(() => s.c.tick())
    expect(s.setTargetPower).not.toHaveBeenCalled()
    expect(dialog).toBeInTheDocument()
    await advance(100)
    expect(toggle).toHaveBeenCalledOnce()
    expect(s.c.getSnapshot().paused).toBe(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await advance(5000)
    expect(toggle).toHaveBeenCalledOnce()
  })

  it('focuses Cancel during the countdown and blocks ride shortcuts', async () => {
    const s = await setup()
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await s.user.keyboard('{ArrowUp}')
    await s.user.keyboard('e')
    expect(s.c.getSnapshot().targetW).toBe(100)
    expect(s.c.getSnapshot().mode).toBe('erg')
  })

  for (const [how, act_] of [
    ['Space', (s: Awaited<ReturnType<typeof setup>>) => s.user.keyboard(' ')],
    ['Enter', (s: Awaited<ReturnType<typeof setup>>) => s.user.keyboard('{Enter}')],
    ['Escape', (s: Awaited<ReturnType<typeof setup>>) => s.user.keyboard('{Escape}')],
    ['the Cancel button', (s: Awaited<ReturnType<typeof setup>>) => s.user.click(screen.getByRole('button', { name: 'Cancel' }))],
  ] as const) {
    it(`${how} cancels it and returns to the ready state without resuming`, async () => {
      const s = await setup()
      const toggle = vi.spyOn(s.c, 'togglePause')
      await s.user.click(screen.getByRole('button', { name: 'Start' }))
      await advance(1200)
      await act_(s)
      expect(screen.getByRole('dialog', { name: 'Tempo test' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus()
      await advance(5000)
      expect(toggle).not.toHaveBeenCalled()
      expect(s.c.getSnapshot().paused).toBe(true)
      expect(screen.getByRole('dialog', { name: 'Tempo test' })).toBeInTheDocument()
    })
  }

  it('a repeat keydown neither cancels nor restarts it', async () => {
    const s = await setup()
    const toggle = vi.spyOn(s.c, 'togglePause')
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    await advance(1500)
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    for (const key of [' ', 'Enter', 'Escape']) {
      expect(fireEvent.keyDown(cancel, { key, repeat: true })).toBe(false)
    }
    expect(number()).toHaveTextContent('2')
    await advance(1500)
    expect(toggle).toHaveBeenCalledOnce()
  })

  it('the Space or Enter that pressed Start does not cancel it', async () => {
    const s = await setup()
    await s.user.keyboard(' ')
    expect(screen.getByRole('dialog', { name: 'Starting in' })).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: ' ', repeat: true })
    expect(screen.getByRole('dialog', { name: 'Starting in' })).toBeInTheDocument()
    await advance(3000)
    expect(s.c.getSnapshot().paused).toBe(false)
  })

  it('a trainer disconnect aborts it and shows Trainer disconnected', async () => {
    const s = await setup()
    const toggle = vi.spyOn(s.c, 'togglePause')
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    await advance(1000)
    act(() => s.sim.failNow())
    expect(screen.getByRole('dialog', { name: 'Trainer disconnected' })).toBeInTheDocument()
    await advance(5000)
    expect(toggle).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Trainer disconnected' })).toBeInTheDocument()
  })

  it('never resumes after the screen unmounts', async () => {
    const s = await setup()
    const toggle = vi.spyOn(s.c, 'togglePause')
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    await advance(1000)
    s.view.unmount()
    await advance(5000)
    expect(toggle).not.toHaveBeenCalled()
    expect(s.c.getSnapshot().paused).toBe(true)
  })

  it('Resume from Paused resumes at once, without a countdown', async () => {
    const s = await setup()
    await startRiding(s)
    await s.user.keyboard(' ')
    await screen.findByRole('dialog', { name: 'Paused' })
    const toggle = vi.spyOn(s.c, 'togglePause')
    await s.user.click(screen.getByRole('button', { name: 'Resume' }))
    expect(toggle).toHaveBeenCalledOnce()
    expect(s.c.getSnapshot().paused).toBe(false)
    expect(screen.queryByTestId('countdown')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Resume from Ride restored resumes at once, without a countdown', async () => {
    const saved: Ride = {
      id: 'r2', workoutId: null, name: 'Free ride', startedAt: 0, status: 'active',
      session: null, laps: [], durationSec: 60,
    }
    await createRide(saved)
    const s = await setup({ workout: null, resume: saved })
    await screen.findByRole('dialog', { name: 'Ride restored' })
    const toggle = vi.spyOn(s.c, 'togglePause')
    await s.user.keyboard(' ')
    expect(toggle).toHaveBeenCalledOnce()
    expect(s.c.getSnapshot().paused).toBe(false)
    expect(screen.queryByTestId('countdown')).not.toBeInTheDocument()
  })
})

describe('Ride popup footer', () => {
  const footer = () => screen.getByTestId('gate-footer')
  const group = () => screen.getByTestId('gate-actions')
  // DOM order is primary first, which is also the Tab order and the top-to-bottom order on phones.
  // From sm up the group is row-reverse, so the eye reads it right to left: [secondary] [primary].
  const domOrder = () => within(group()).getAllByRole('button').map(b => b.textContent)
  const wideOrder = () => {
    expect(group()).toHaveClass('flex-col', 'sm:flex-row-reverse')
    expect(group()).not.toHaveClass('flex-col-reverse')
    return [...domOrder()].reverse()
  }

  it('holds the hint and Cancel then Start in the ready state', async () => {
    await setup()
    expect(within(footer()).getByText('Press Space or Enter')).toBeInTheDocument()
    expect(domOrder()).toEqual(['Start', 'Cancel'])
    expect(wideOrder()).toEqual(['Cancel', 'Start'])
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus()
  })

  it('holds the hint and End ride then Resume when paused', async () => {
    const s = await setup()
    await startRiding(s)
    await s.user.keyboard(' ')
    await screen.findByRole('dialog', { name: 'Paused' })
    expect(within(footer()).getByText('Press Space to resume')).toBeInTheDocument()
    expect(domOrder()).toEqual(['Resume', 'End ride'])
    expect(wideOrder()).toEqual(['End ride', 'Resume'])
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveFocus()
  })

  it('holds End ride then Reconnect trainer when the trainer drops during a ride', async () => {
    const s = await setup()
    await startRiding(s)
    act(() => s.sim.failNow())
    await screen.findByRole('dialog', { name: 'Trainer disconnected' })
    expect(within(footer()).getByText('Ride paused')).toBeInTheDocument()
    expect(wideOrder()).toEqual(['End ride', 'Reconnect trainer'])
    expect(screen.getByRole('button', { name: 'Reconnect trainer' })).toHaveFocus()
  })

  it('holds Cancel then Reconnect trainer when the trainer drops before the first Start', async () => {
    const s = await setup()
    act(() => s.sim.failNow())
    await screen.findByRole('dialog', { name: 'Trainer disconnected' })
    expect(wideOrder()).toEqual(['Cancel', 'Reconnect trainer'])
  })

  it('holds the hint and only Cancel during the countdown', async () => {
    const s = await setup()
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    expect(within(footer()).getByText('Space, Enter or Escape cancels')).toBeInTheDocument()
    expect(domOrder()).toEqual(['Cancel'])
  })

  it('pins the body height for Ready and the countdown, and truncates long device names', async () => {
    const s = await setup()
    const body = screen.getByTestId('gate-body')
    expect(body).toHaveClass('h-36', 'justify-center')
    const items = within(screen.getByRole('list', { name: 'Devices' })).getAllByRole('listitem')
    for (const item of items) expect(item.querySelector('.truncate')).not.toBeNull()
    await s.user.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByTestId('gate-body')).toHaveClass('h-36')
    expect(screen.getByTestId('countdown').firstElementChild).toHaveClass('text-[144px]')
  })

  it('shows each device with a status dot', async () => {
    await setup()
    const devices = screen.getByRole('list', { name: 'Devices' })
    const items = within(devices).getAllByRole('listitem')
    expect(items.map(i => i.textContent)).toEqual(['Simulated trainer connected', 'Heart rate not connected, optional'])
    expect(items[0].querySelector('[data-status="on"]')).not.toBeNull()
    expect(items[1].querySelector('[data-status="off"]')).not.toBeNull()
  })
})
