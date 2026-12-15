import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEmitter, createStateHolder } from '../../devices/common'
import { createSimulatedTrainer } from '../../devices/simulated'
import type { HeartRateDevice } from '../../devices/types'
import { RideController } from '../../ride/controller'
import { HR_RETRY_MS } from '../../ride/hrRecovery'
import { resetDb } from '../../storage/db'
import { DEFAULT_SETTINGS, type Settings } from '../../storage/settings'
import type { Workout } from '../../workout/types'
import { BUTTON } from '../components/buttons'
import { RideScreen } from './RideScreen'

let clock = 0
const now = () => clock
const settings: Settings = { ...DEFAULT_SETTINGS, ftp: 200, softStart: false, ergBailout: false, autoPause: false }

// 100 W for 60 s, then 160 W for 60 s.
const workout: Workout = {
  id: 'w', name: 'Tempo test', description: '', totalSec: 120,
  blocks: [
    { kind: 'steady', durationSec: 60, power: 0.5 },
    { kind: 'steady', durationSec: 60, power: 0.8 },
  ],
}

function fakeStrap(id = 'strap', name = 'Polar H10') {
  const state = createStateHolder('connected')
  const device: HeartRateDevice = {
    id, name, onHr: cb => createEmitter<[number, number]>().on(cb), onState: state.on, disconnect: vi.fn(async () => {}),
  }
  return { device, setState: state.set }
}

const cleanup: (() => Promise<unknown>)[] = []
beforeEach(async () => {
  await resetDb()
  clock = 0
})
afterEach(async () => {
  for (const f of cleanup.splice(0)) await f()
})

async function setup(opts: {
  workout?: Workout | null; failDrop?: boolean; ftpTest?: { avgW: number | null; seconds: number } | null
  settings?: Settings; start?: boolean; hr?: HeartRateDevice
  reconnectHeartRate?: (id: string) => Promise<HeartRateDevice | null>
  onConnectHr?: () => Promise<void>
} = {}) {
  const rideSettings = opts.settings ?? settings
  const sim = createSimulatedTrainer({ now })
  if (opts.failDrop) vi.spyOn(sim, 'dropLoad').mockRejectedValue(new Error('not confirmed'))
  const c = new RideController({ trainer: sim, hr: opts.hr, settings: rideSettings, workout: opts.workout === undefined ? workout : opts.workout, now })
  cleanup.push(() => c.dispose(), () => sim.disconnect())
  await c.start({ paused: opts.start === false })
  await c.tick()
  if (opts.ftpTest !== undefined) {
    const real = c.getSnapshot()
    vi.spyOn(c, 'getSnapshot').mockReturnValue({ ...real, ftpTest: opts.ftpTest })
  }
  const onFinish = vi.fn()
  const onReconnect = vi.fn(async () => {})
  const user = userEvent.setup()
  render(<RideScreen controller={c} settings={rideSettings} onFinish={onFinish} onReconnect={onReconnect} onCancel={() => {}}
    reconnectHeartRate={opts.reconnectHeartRate ?? (async () => null)} onConnectHr={opts.onConnectHr} />)
  return { c, sim, user, onFinish, onReconnect }
}

describe('RideScreen cadence', () => {
  const cadenceWorkout: Workout = {
    id: 'wc', name: 'Easy spin', description: '', totalSec: 120,
    blocks: [
      { kind: 'steady', durationSec: 60, power: 0.725, cadence: { low: 105, high: 110 } },
      { kind: 'steady', durationSec: 60, power: 0.5 },
    ],
  }

  it('adds the cadence range to the block line and the cadence card', async () => {
    await setup({ workout: cadenceWorkout })
    expect(screen.getByText('Block 1 of 2 at 145 W, cadence 105 to 110')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^(Cadence|No cadence).*105 to 110 rpm$/ })).toBeInTheDocument()
  })

  it('keeps the range on the cadence card with ERG off', async () => {
    const { c } = await setup({ workout: cadenceWorkout })
    act(() => c.toggleErg())
    expect(screen.getByRole('img', { name: /^(Cadence|No cadence).*105 to 110 rpm$/ })).toBeInTheDocument()
  })
})

describe('RideScreen ERG assist', () => {
  it('says the trainer eases in during the soft start, and shows the target after it', async () => {
    const { c } = await setup({ settings: { ...settings, softStart: true } })
    expect(screen.getByText('ERG easing in to 100 W')).toBeInTheDocument()
    clock = 10_000
    await act(() => c.tick())
    expect(screen.getByText('ERG 100 W')).toBeInTheDocument()
  })
})

describe('RideScreen low cadence', () => {
  it('says ERG eased off and asks to spin up while the cadence is low, and clears it after', async () => {
    const { c } = await setup({ settings: { ...settings, ergBailout: true } })
    vi.spyOn(c, 'getSnapshot').mockReturnValue({ ...c.getSnapshot(), ergAssist: 'bailout' })
    await act(() => c.tick())
    expect(screen.getByText('ERG eased off')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Cadence low, ERG eased off. Spin up to resume.')
    vi.mocked(c.getSnapshot).mockRestore()
    await act(() => c.tick())
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('RideScreen auto-pause', () => {
  it('asks to start pedalling after the ride paused itself', async () => {
    const { c } = await setup({ settings: { ...settings, autoPause: true } })
    vi.spyOn(c, 'getSnapshot').mockReturnValue({ ...c.getSnapshot(), paused: true, autoPaused: true })
    await act(() => c.tick())
    const dialog = screen.getByRole('dialog', { name: 'Paused' })
    expect(within(dialog).getByText('Paused, start pedalling to resume')).toBeInTheDocument()
  })

  it('keeps the usual hint after a pause by the rider', async () => {
    const { c } = await setup({ settings: { ...settings, autoPause: true } })
    await act(() => c.togglePause())
    const dialog = await screen.findByRole('dialog', { name: 'Paused' })
    expect(within(dialog).getByText('Press Space to resume')).toBeInTheDocument()
  })
})

describe('RideScreen ride times', () => {
  it('shows elapsed and left as large readouts during a workout', async () => {
    await setup()
    const times = document.querySelector('[data-part="ride-times"]') as HTMLElement
    expect(within(times).getByText('Elapsed')).toHaveAttribute('data-part', 'label')
    expect(within(times).getByText('Left')).toHaveAttribute('data-part', 'label')
    for (const name of ['elapsed', 'left']) {
      const readout = times.querySelector(`[data-readout="${name}"]`) as HTMLElement
      expect(readout).toHaveClass('text-[32px]', 'sm:text-[40px]')
      expect(readout.textContent).toMatch(/^\d+:\d\d$/)
    }
  })

  it('shows only elapsed as a large readout in a free ride', async () => {
    await setup({ workout: null })
    const times = document.querySelector('[data-part="ride-times"]') as HTMLElement
    expect(times.querySelector('[data-readout="elapsed"]')).toHaveClass('text-[32px]')
    expect(times.querySelector('[data-readout="left"]')).toBeNull()
  })
})

describe('RideScreen mouse pointer', () => {
  afterEach(() => vi.useRealTimers())
  const root = () => document.querySelector('[data-cursor]') as HTMLElement
  // Only the timeouts are faked, and they still advance on their own, so the ride setup runs as usual.
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true }))

  it('hides the pointer after the idle time and shows it again on a mouse move', async () => {
    await setup({ settings: { ...settings, hideCursor: true, hideCursorSec: 5 } })
    expect(root()).toHaveAttribute('data-cursor', 'shown')
    act(() => vi.advanceTimersByTime(5000))
    expect(root()).toHaveAttribute('data-cursor', 'hidden')
    expect(root()).toHaveClass('cursor-none')
    fireEvent.mouseMove(document)
    expect(root()).toHaveAttribute('data-cursor', 'shown')
    expect(root()).not.toHaveClass('cursor-none')
  })

  it('shows the pointer on a mouse move while the ride popup is open', async () => {
    await setup({ settings: { ...settings, hideCursor: true, hideCursorSec: 5 }, start: false })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(5000))
    expect(root()).toHaveAttribute('data-cursor', 'hidden')
    fireEvent.mouseMove(document)
    expect(root()).toHaveAttribute('data-cursor', 'shown')
  })

  it('keeps the pointer when the setting is off', async () => {
    await setup({ settings: { ...settings, hideCursor: false, hideCursorSec: 5 } })
    act(() => vi.advanceTimersByTime(60_000))
    expect(root()).toHaveAttribute('data-cursor', 'shown')
  })
})

describe('RideScreen heart rate strap', () => {
  it('offers Reconnect heart rate in the paused popup when the strap dropped', async () => {
    const strap = fakeStrap()
    const onConnectHr = vi.fn(async () => {})
    const { user } = await setup({ hr: strap.device, start: false, onConnectHr })
    act(() => strap.setState('disconnected'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reconnect heart rate' }))
    expect(onConnectHr).toHaveBeenCalledTimes(1)
  })

  it('offers Connect heart rate in a ride without a strap', async () => {
    await setup({ start: false, onConnectHr: async () => {} })
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Connect heart rate' })).toBeInTheDocument()
  })

  it('offers no strap button while the strap is connected', async () => {
    await setup({ hr: fakeStrap().device, start: false, onConnectHr: async () => {} })
    expect(screen.queryByRole('button', { name: /heart rate/ })).toBeNull()
  })

  it('shows Connecting heart rate while it connects, then the error when it fails', async () => {
    const strap = fakeStrap()
    let fail!: (e: Error) => void
    const onConnectHr = vi.fn(() => new Promise<void>((_, reject) => { fail = reject }))
    const { user } = await setup({ hr: strap.device, start: false, onConnectHr })
    act(() => strap.setState('disconnected'))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reconnect heart rate' }))
    expect(within(dialog).getByRole('button', { name: 'Connecting heart rate' })).toBeDisabled()
    await act(async () => fail(new Error('out of range')))
    expect(within(dialog).getByText('Could not connect the heart rate strap: out of range')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Reconnect heart rate' })).toBeEnabled()
  })

  it('drops the strap error once the strap is back', async () => {
    const strap = fakeStrap('strap')
    const back = fakeStrap('strap')
    const onConnectHr = vi.fn(async () => {
      throw new Error('out of range')
    })
    const { c, user } = await setup({ hr: strap.device, start: false, onConnectHr })
    act(() => strap.setState('disconnected'))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reconnect heart rate' }))
    expect(within(dialog).getByText(/Could not connect the heart rate strap/)).toBeInTheDocument()
    act(() => c.setHeartRate(back.device))
    expect(within(dialog).queryByText(/Could not connect the heart rate strap/)).toBeNull()
  })

  it('shows no error when the rider closes the picker', async () => {
    const strap = fakeStrap()
    const onConnectHr = vi.fn(async () => {
      throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError')
    })
    const { user } = await setup({ hr: strap.device, start: false, onConnectHr })
    act(() => strap.setState('disconnected'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reconnect heart rate' }))
    expect(screen.queryByText(/Could not connect the heart rate strap/)).toBeNull()
  })

  it('offers only the trainer reconnect while the trainer is gone', async () => {
    const strap = fakeStrap()
    const { sim } = await setup({ hr: strap.device, start: false, onConnectHr: async () => {} })
    act(() => strap.setState('disconnected'))
    act(() => sim.failNow())
    expect(await screen.findByText('Trainer disconnected')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /heart rate/ })).toBeNull()
  })

  it('turns the header pill into a reconnect button while riding, and a tap on it does not pause', async () => {
    const strap = fakeStrap()
    const onConnectHr = vi.fn(async () => {})
    const { c } = await setup({ hr: strap.device, onConnectHr })
    expect(screen.queryByRole('button', { name: 'Reconnect heart rate' })).toBeNull()
    act(() => strap.setState('disconnected'))
    const pill = screen.getByRole('button', { name: 'Reconnect heart rate' })
    fireEvent.pointerDown(pill, { pointerType: 'touch' })
    fireEvent.click(pill)
    expect(onConnectHr).toHaveBeenCalledTimes(1)
    expect(c.getSnapshot().paused).toBe(false)
  })

  it('shows a connected strap with a green dot in the header and the ride popup', async () => {
    const strap = fakeStrap()
    await setup({ hr: strap.device, start: false })
    const pill = screen.getByText('Polar H10', { selector: 'header *' })
    expect(pill.querySelector('[data-part="chip-dot"]')).toHaveClass('bg-in-range')
    expect(within(screen.getByRole('dialog')).getByText('Polar H10 connected')).toBeInTheDocument()
  })

  it('reconnects a dropped strap on its own', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    try {
      const strap = fakeStrap('strap')
      const back = fakeStrap('strap')
      const reconnectHeartRate = vi.fn(async () => back.device)
      const { c } = await setup({ hr: strap.device, start: false, reconnectHeartRate })
      act(() => strap.setState('disconnected'))
      await act(() => vi.advanceTimersByTimeAsync(HR_RETRY_MS))
      expect(reconnectHeartRate).toHaveBeenCalledWith('strap')
      expect(c.heartRate).toBe(back.device)
      expect(within(screen.getByRole('dialog')).getByText('Polar H10 connected')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows a dropped strap with a red dot in the header and as disconnected in the ride popup', async () => {
    const strap = fakeStrap()
    await setup({ hr: strap.device, start: false })
    act(() => strap.setState('disconnected'))
    const pill = screen.getByText('Polar H10', { selector: 'header *' })
    expect(pill.querySelector('[data-part="chip-dot"]')).toHaveClass('bg-out')
    const line = within(screen.getByRole('dialog')).getByText('Polar H10 disconnected')
    expect(line.parentElement?.querySelector('[data-status]')).toHaveAttribute('data-status', 'off')
  })
})

describe('RideScreen in ERG', () => {
  it('shows the workout, the block line and the next block', async () => {
    await setup()
    expect(screen.getByRole('heading', { name: 'Tempo test' })).toBeInTheDocument()
    expect(screen.getByText('Block 1 of 2 at 100 W')).toBeInTheDocument()
    expect(screen.getByText('ERG 100 W')).toBeInTheDocument()
    expect(screen.getByText('Simulated trainer')).toBeInTheDocument()
    expect(screen.getByText('Interval left')).toBeInTheDocument()
    expect(screen.getByText('1:00')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Up next' })).getByText('1:00 @ 160 W')).toBeInTheDocument()
    expect(screen.queryByText(/^Next:/)).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Workout profile' })).toBeInTheDocument()
  })

  it('says Last block once the ride is in the last block', async () => {
    const { user } = await setup()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByText('Last block')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Up next' })).not.toBeInTheDocument()
  })

  it('raises the shown target by 5 on ArrowUp', async () => {
    const { user } = await setup()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByText('ERG 105 W')).toBeInTheDocument()
  })

  it('switches to the gear card on e', async () => {
    const { user } = await setup()
    await user.keyboard('e')
    expect(screen.queryByText('Interval left')).not.toBeInTheDocument()
    expect(screen.getByText('of 24')).toBeInTheDocument()
    expect(screen.getByText('ERG off')).toBeInTheDocument()
  })

  it('shows the speed without a riding position', async () => {
    await setup()
    expect(screen.getByText('Speed')).toBeInTheDocument()
    expect(screen.queryByText('Hoods')).not.toBeInTheDocument()
  })

  it('shows a paused state on Space', async () => {
    const { user } = await setup()
    await user.keyboard(' ')
    expect(await screen.findByText('Paused')).toBeInTheDocument()
  })

  // A tap is a touch pointerdown followed by a click; a scroll gesture ends without a click.
  const tap = (el: Element, pointerType = 'touch') => {
    fireEvent.pointerDown(el, { pointerType })
    fireEvent.click(el)
  }

  it('pauses on a tap anywhere on a touch screen', async () => {
    await setup()
    tap(screen.getByText('Tempo test'))
    expect(await screen.findByText('Paused')).toBeInTheDocument()
  })

  it('does not pause on a mouse click', async () => {
    const { c } = await setup()
    tap(screen.getByText('Tempo test'), 'mouse')
    expect(c.getSnapshot().paused).toBe(false)
  })

  it('does not resume on a tap while paused: the Resume button does that', async () => {
    const { c, user } = await setup()
    await user.keyboard(' ')
    await screen.findByText('Paused')
    const toggle = vi.spyOn(c, 'togglePause')
    tap(screen.getByText('Paused'))
    expect(toggle).not.toHaveBeenCalled()
  })

  it('opens the shortcut list on ?', async () => {
    const { user } = await setup()
    await user.keyboard('?')
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ignores ride shortcuts while the shortcut list is open', async () => {
    const { c, user } = await setup()
    const toggle = vi.spyOn(c, 'togglePause')
    await user.keyboard('?')
    await user.keyboard('{ArrowUp}')
    await user.keyboard('e')
    expect(screen.getByText('ERG 100 W')).toBeInTheDocument()
    await user.keyboard(' ')
    expect(toggle).not.toHaveBeenCalled()
    expect(c.getSnapshot().paused).toBe(false)
  })

  it('records a lap on l', async () => {
    const { c, user } = await setup()
    clock = 4000
    await act(() => c.tick())
    await user.keyboard('l')
    expect(c.getSnapshot().laps).toEqual([4])
  })
})

describe('RideScreen on disconnect and failures', () => {
  it('shows a Reconnect trainer button that calls onReconnect', async () => {
    const { sim, user, onReconnect } = await setup()
    act(() => sim.failNow())
    const button = await screen.findByRole('button', { name: 'Reconnect trainer' })
    await user.click(button)
    expect(onReconnect).toHaveBeenCalledOnce()
  })

  it('says so when reconnecting fails', async () => {
    const { sim, user, onReconnect } = await setup()
    onReconnect.mockRejectedValueOnce(new Error('No device chosen'))
    act(() => sim.failNow())
    await user.click(await screen.findByRole('button', { name: 'Reconnect trainer' }))
    expect(await screen.findByText('Could not reconnect: No device chosen')).toBeInTheDocument()
  })

  it('shows a dismissible banner when the load release failed', async () => {
    const { user } = await setup({ failDrop: true })
    await user.keyboard(' ')
    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent('The trainer did not confirm the load release')
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('RideScreen buttons use the shared kinds', () => {
  const allShared = () => {
    const buttons = [...document.querySelectorAll('button')]
    expect(buttons.length).toBeGreaterThan(0)
    for (const b of buttons) expect(b.classList.contains(BUTTON), b.textContent ?? '').toBe(true)
  }

  it('when disconnected (Reconnect trainer, End ride)', async () => {
    const { sim } = await setup()
    act(() => sim.failNow())
    await screen.findByRole('button', { name: 'Reconnect trainer' })
    expect(screen.getByRole('button', { name: 'End ride' })).toBeInTheDocument()
    allShared()
  })

  it('when the load release failed (Dismiss, End ride)', async () => {
    const { user } = await setup({ failDrop: true })
    await user.keyboard(' ')
    await screen.findByRole('button', { name: 'Dismiss' })
    allShared()
  })
})

describe('RideScreen finish', () => {
  it('ends the ride from the paused state and hands over the finished ride', async () => {
    const { user, onFinish } = await setup()
    await user.keyboard(' ')
    await user.click(await screen.findByRole('button', { name: 'End ride' }))
    await vi.waitFor(() => expect(onFinish).toHaveBeenCalledOnce())
    expect(onFinish.mock.calls[0][0]).toMatchObject({ status: 'done', name: 'Tempo test' })
  })

  it('Space on a focused End ride button ends the ride and does not resume it', async () => {
    const { c, user, onFinish } = await setup()
    await user.keyboard(' ')
    const end = await screen.findByRole('button', { name: 'End ride' })
    const toggle = vi.spyOn(c, 'togglePause')
    end.focus()
    await user.keyboard(' ')
    await vi.waitFor(() => expect(onFinish).toHaveBeenCalledOnce())
    expect(toggle).not.toHaveBeenCalled()
    expect(onFinish.mock.calls[0][0]).toMatchObject({ status: 'done' })
  })

  it('hands over the ride when the workout ends by itself', async () => {
    const { c, onFinish } = await setup()
    clock = 121_000
    await act(() => c.tick())
    await vi.waitFor(() => expect(onFinish).toHaveBeenCalledOnce())
  })
})

describe('RideScreen in free ride', () => {
  it('shows Free ride with the gear card, and ArrowUp shifts a gear', async () => {
    const { user } = await setup({ workout: null })
    expect(screen.getByRole('heading', { name: 'Free ride' })).toBeInTheDocument()
    expect(screen.getByText('Flat road, virtual gears')).toBeInTheDocument()
    expect(screen.getByText('ERG off')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Workout profile' })).not.toBeInTheDocument()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByText('13')).toBeInTheDocument()
  })

  it('shifts with the plus and minus buttons for touch screens', async () => {
    const { user } = await setup({ workout: null })
    await user.click(screen.getByRole('button', { name: 'Heavier gear' }))
    expect(screen.getByText('13')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Lighter gear' }))
    await user.click(screen.getByRole('button', { name: 'Lighter gear' }))
    expect(screen.getByText('11')).toBeInTheDocument()
  })

  it('does not pause on a tap on a shift button', async () => {
    const { c } = await setup({ workout: null })
    const plus = screen.getByRole('button', { name: 'Heavier gear' })
    fireEvent.pointerDown(plus, { pointerType: 'touch' })
    fireEvent.click(plus)
    expect(c.getSnapshot().paused).toBe(false)
    expect(screen.getByText('13')).toBeInTheDocument()
  })

  it('does not pause on a tap in a gap of the touch controls', async () => {
    const { c } = await setup({ workout: null })
    const strip = document.querySelector('[data-part="touch-controls"]')!
    fireEvent.pointerDown(strip, { pointerType: 'touch' })
    fireEvent.click(strip)
    expect(c.getSnapshot().paused).toBe(false)
  })

  it('shows no shift buttons while ERG holds the target', async () => {
    await setup()
    expect(screen.queryByRole('button', { name: 'Heavier gear' })).not.toBeInTheDocument()
  })
})

describe('RideScreen touch controls in ERG', () => {
  it('raises the target and skips a block with the touch keys', async () => {
    const { c, user } = await setup()
    const before = c.getSnapshot().targetW!
    await user.click(screen.getByRole('button', { name: 'Raise target 5 W' }))
    expect(c.getSnapshot().targetW).toBe(before + 5)
    await user.click(screen.getByRole('button', { name: 'Next block' }))
    expect(c.getSnapshot().session?.blockIndex).toBe(1)
  })
})

describe('RideScreen ERG hint', () => {
  it('hides Back to ERG in a ride without a workout', async () => {
    await setup({ workout: null })
    expect(screen.getByText('Shift one gear')).toBeInTheDocument()
    expect(screen.queryByText('Back to ERG')).not.toBeInTheDocument()
  })

  it('shows Back to ERG after switching ERG off in a workout', async () => {
    const { user } = await setup()
    await user.keyboard('e')
    expect(screen.getByText('Back to ERG')).toBeInTheDocument()
  })
})

describe('RideScreen in a free block of an ERG workout', () => {
  const withFree: Workout = {
    id: 'wf', name: 'Free then tempo', description: '', totalSec: 120,
    blocks: [
      { kind: 'free', durationSec: 60 },
      { kind: 'steady', durationSec: 60, power: 0.8 },
    ],
  }

  it('shows the gear card and the gear hints while the gears drive the trainer', async () => {
    const { c, user } = await setup({ workout: withFree })
    expect(c.getSnapshot().mode).toBe('erg')
    expect(screen.getByText('of 24')).toBeInTheDocument()
    expect(screen.getByText('Shift one gear')).toBeInTheDocument()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByText('13')).toBeInTheDocument()
  })
})

describe('RideScreen in the FTP test block', () => {
  const testWorkout: Workout = {
    id: 'ftp', name: 'FTP test', description: '', totalSec: 120,
    blocks: [
      { kind: 'free', durationSec: 60, ftpTest: true },
      { kind: 'steady', durationSec: 60, power: 0.5 },
    ],
  }

  it('shows the test average, the test block line and the block time left', async () => {
    await setup({ workout: testWorkout, ftpTest: { avgW: 263, seconds: 300 } })
    expect(screen.getByText('Test average')).toBeInTheDocument()
    expect(screen.getByText('263 W')).toHaveAttribute('data-readout', 'test-avg')
    expect(screen.getByText('Block 1 of 2, FTP test, hold your best steady effort')).toBeInTheDocument()
    expect(screen.getByText('Block left 1:00')).toBeInTheDocument()
  })

  it('shows -- before the first reading', async () => {
    await setup({ workout: testWorkout, ftpTest: { avgW: null, seconds: 0 } })
    expect(screen.getByText('--')).toHaveAttribute('data-readout', 'test-avg')
  })

  it('shows no test average outside the test block', async () => {
    await setup({ workout: testWorkout, ftpTest: null })
    expect(document.querySelector('[data-readout="test-avg"]')).toBeNull()
    expect(screen.queryByText('Test average')).not.toBeInTheDocument()
  })
})
