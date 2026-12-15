import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEmitter, createStateHolder } from '../devices/common'
import { createSimulatedTrainer } from '../devices/simulated'
import type { HeartRateDevice, TrainerData, TrainerDevice } from '../devices/types'
import { START_GEAR } from '../gears/gears'
import { steadySpeed } from '../physics/speed'
import { resetDb } from '../storage/db'
import { getSamples, listRides, type Ride } from '../storage/rides'
import { DEFAULT_SETTINGS, cdaForBike, type Settings } from '../storage/settings'
import type { Workout } from '../workout/types'
import { RideController } from './controller'
import { useRide } from './useRide'
import { act, renderHook } from '@testing-library/react'

const T0 = 1_000_000
let clock = T0
const now = () => clock
const at = (ms: number) => {
  clock = T0 + ms
}

// The ERG assists are off here so the other tests see the plain target; their own tests switch them on.
const settings: Settings = { ...DEFAULT_SETTINGS, ftp: 200, softStart: false, ergBailout: false, autoPause: false }
const assisted: Settings = { ...settings, softStart: true }
const bailing: Settings = { ...settings, softStart: true, ergBailout: true }
const pausing: Settings = { ...settings, softStart: true, autoPause: true }

// 100 W for 60 s, 160 W for 60 s, then a free block.
const workout: Workout = {
  id: 'w1',
  name: 'Test',
  description: '',
  blocks: [
    { kind: 'steady', durationSec: 60, power: 0.5 },
    { kind: 'steady', durationSec: 60, power: 0.8 },
    { kind: 'free', durationSec: 60 },
  ],
  totalSec: 180,
}

function fakeTrainer() {
  const data = createEmitter<[TrainerData]>()
  const state = createStateHolder('connected')
  const calls: string[] = []
  const trainer = {
    id: 'fake',
    name: 'Fake trainer',
    onData: (cb: (d: TrainerData) => void) => data.on(cb),
    onState: state.on,
    setTargetPower: vi.fn(async (w: number) => {
      calls.push(`power ${w}`)
    }),
    send: vi.fn(async () => {
      calls.push('send')
    }),
    dropLoad: vi.fn(async () => {
      calls.push('drop')
    }),
    disconnect: vi.fn(async () => {}),
  } satisfies TrainerDevice
  const emit = (watts: number | null, cadence: number | null = 90) =>
    data.emit({ t: 0, watts, cadence, speedKmh: null })
  return { trainer, emit, calls, setState: state.set }
}

function fakeHr(id = 'hr', name = 'HR') {
  const hr = createEmitter<[number, number]>()
  const state = createStateHolder('connected')
  const disconnect = vi.fn(async () => {})
  const device: HeartRateDevice = {
    id,
    name,
    onHr: cb => hr.on(cb),
    onState: state.on,
    disconnect,
  }
  return { device, emit: (bpm: number) => hr.emit(bpm, 0), setState: state.set, disconnect }
}

// Ticks once per second of ride time from `fromSec` to `toSec` inclusive.
async function rideSeconds(c: RideController, fromSec: number, toSec: number, startMs = 0) {
  for (let s = fromSec; s <= toSec; s++) {
    at(startMs + s * 1000)
    await c.tick()
  }
}

const controllers: RideController[] = []
function make(deps: Partial<ConstructorParameters<typeof RideController>[0]> & { trainer: TrainerDevice }) {
  const c = new RideController({ settings, workout, now, ...deps })
  controllers.push(c)
  return c
}

beforeEach(async () => {
  await resetDb()
  at(0)
})

afterEach(async () => {
  await Promise.all(controllers.splice(0).map(c => c.dispose()))
  vi.unstubAllGlobals()
})

describe('Soft start', () => {
  // Ticks every 250 ms from `fromMs` to `toMs` and returns the targets sent in that time.
  async function ride(c: RideController, f: ReturnType<typeof fakeTrainer>, fromMs: number, toMs: number) {
    const before = f.calls.length
    for (let ms = fromMs; ms <= toMs; ms += 250) {
      at(ms)
      await c.tick()
    }
    return f.calls.slice(before)
  }

  it('eases from half the target to the full target in ten one-second steps', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: assisted })
    await c.start()
    const sent = await ride(c, f, 0, 12_000)
    expect(sent).toEqual([50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100].map(w => `power ${w}`))
  })

  it('eases in again after a pause', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: assisted })
    await c.start()
    await ride(c, f, 0, 12_000)
    await c.togglePause()
    at(20_000)
    await c.togglePause()
    const sent = await ride(c, f, 20_000, 21_000)
    expect(sent).toEqual(['power 50', 'power 55'])
  })

  it('eases a block change in the middle of the ramp instead of jumping to the new target', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: assisted })
    await c.start()
    await ride(c, f, 0, 4_000)
    c.nextBlock()
    const sent = await ride(c, f, 5_000, 5_000)
    expect(sent).toEqual(['power 120'])
  })

  it('eases a target adjustment in the middle of the ramp too', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: assisted })
    await c.start()
    await ride(c, f, 0, 4_000)
    for (let i = 0; i < 4; i++) c.up()
    const sent = await ride(c, f, 5_000, 5_000)
    expect(sent).toEqual(['power 90'])
  })

  it('goes straight to the target when the soft start is off', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    expect(await ride(c, f, 0, 1_000)).toEqual(['power 100'])
  })

  it('reports the soft start and does not judge the power during it', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: assisted })
    await c.start()
    f.emit(60)
    await ride(c, f, 0, 3_000)
    expect(c.getSnapshot()).toMatchObject({ ergAssist: 'soft-start', targetW: 100, margin: null })
    await ride(c, f, 3_250, 10_750)
    f.emit(100)
    await ride(c, f, 11_000, 11_000)
    expect(c.getSnapshot().ergAssist).toBeNull()
    expect(c.getSnapshot().margin).not.toBeNull()
  })

  it('records the block target, not the eased power', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: assisted })
    await c.start()
    await ride(c, f, 0, 3_000)
    await c.dispose()
    expect((await getSamples(c.rideId)).map(x => x.targetW)).toEqual([100, 100, 100])
  })

  it('leaves the gears alone with ERG off', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: assisted })
    await c.start()
    c.toggleErg()
    const sent = await ride(c, f, 0, 2_000)
    expect(sent.every(x => x === 'send')).toBe(true)
    expect(c.getSnapshot().ergAssist).toBeNull()
  })
})

describe('Ease off at low cadence', () => {
  // Ticks every 250 ms from `fromMs` to `toMs`, sending `cadence` with each tick when given, and returns the targets sent.
  async function ride(c: RideController, f: ReturnType<typeof fakeTrainer>, fromMs: number, toMs: number, cadence?: number) {
    const before = f.calls.length
    for (let ms = fromMs; ms <= toMs; ms += 250) {
      at(ms)
      if (cadence !== undefined) f.emit(100, cadence)
      await c.tick()
    }
    return f.calls.slice(before).filter(x => x.startsWith('power'))
  }

  it('eases the trainer to half the target after 3 seconds under 50 rpm', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: bailing })
    await c.start()
    await ride(c, f, 0, 20_000, 90)
    expect(await ride(c, f, 20_250, 23_000, 40)).toEqual([])
    expect(await ride(c, f, 23_250, 23_250, 40)).toEqual(['power 50'])
    expect(c.getSnapshot()).toMatchObject({ ergAssist: 'bailout', targetW: 100, margin: null })
  })

  it('eases back in from half the target after 2 seconds at 70 rpm or more', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: bailing })
    await c.start()
    await ride(c, f, 0, 20_000, 90)
    await ride(c, f, 20_250, 25_000, 40)
    const sent = await ride(c, f, 25_250, 30_000, 90)
    expect(sent[0]).toBe('power 55')
    expect(c.getSnapshot().ergAssist).toBe('soft-start')
  })

  it('counts trainer data that stops coming as no cadence', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: bailing })
    await c.start()
    await ride(c, f, 0, 20_000, 90)
    // No data from 20 s: the cadence goes stale after 3 s, then counts as low for 3 more.
    await ride(c, f, 20_250, 26_000)
    expect(c.getSnapshot().ergAssist).toBeNull()
    await ride(c, f, 26_250, 26_250)
    expect(c.getSnapshot().ergAssist).toBe('bailout')
  })

  it('leaves the gears alone with ERG off', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: bailing })
    await c.start()
    c.toggleErg()
    await ride(c, f, 0, 10_000, 30)
    expect(c.getSnapshot().ergAssist).toBeNull()
    c.toggleErg()
    expect(await ride(c, f, 10_250, 10_250, 90)).toEqual(['power 100'])
  })

  it('never eases off when the setting is off', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: assisted })
    await c.start()
    await ride(c, f, 0, 20_000, 90)
    expect(await ride(c, f, 20_250, 30_000, 30)).toEqual([])
    expect(c.getSnapshot().ergAssist).toBeNull()
  })
})

describe('Auto-pause', () => {
  // Ticks every 250 ms from `fromMs` to `toMs`, sending `cadence` with each tick when given.
  async function ride(c: RideController, f: ReturnType<typeof fakeTrainer>, fromMs: number, toMs: number, cadence?: number) {
    const before = f.calls.length
    for (let ms = fromMs; ms <= toMs; ms += 250) {
      at(ms)
      if (cadence !== undefined) f.emit(cadence === 0 ? 0 : 100, cadence)
      await c.tick()
    }
    return f.calls.slice(before)
  }

  it('pauses 5 seconds after the rider stops pedalling, dropping the load first', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: pausing })
    await c.start()
    await ride(c, f, 0, 9_750, 90)
    await ride(c, f, 10_000, 14_750, 0)
    expect(c.getSnapshot().paused).toBe(false)
    const sent = await ride(c, f, 15_000, 15_000, 0)
    expect(sent).toContain('drop')
    expect(c.getSnapshot()).toMatchObject({ paused: true, autoPaused: true })
  })

  it('resumes after 2 seconds of pedalling and eases the trainer back in', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: pausing })
    await c.start()
    await ride(c, f, 0, 9_750, 90)
    await ride(c, f, 10_000, 15_000, 0)
    await ride(c, f, 15_250, 29_750, 0)
    expect(c.getSnapshot().paused).toBe(true)
    await ride(c, f, 30_000, 31_750, 50)
    expect(c.getSnapshot().paused).toBe(true)
    const sent = await ride(c, f, 32_000, 32_250, 50)
    expect(c.getSnapshot()).toMatchObject({ paused: false, autoPaused: false, ergAssist: 'soft-start' })
    expect(sent).toContain('power 50')
  })

  it('does not resume a ride the rider paused', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: pausing })
    await c.start()
    await ride(c, f, 0, 5_000, 90)
    await c.togglePause()
    await ride(c, f, 5_250, 15_000, 90)
    expect(c.getSnapshot()).toMatchObject({ paused: true, autoPaused: false })
  })

  it('never presses the first Start', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: pausing })
    await c.start({ paused: true })
    await ride(c, f, 0, 10_000, 90)
    expect(c.getSnapshot()).toMatchObject({ paused: true, begun: false })
  })

  it('does not resume without the trainer, and forgets the auto-pause when it disconnects', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: pausing })
    await c.start()
    await ride(c, f, 0, 9_750, 90)
    await ride(c, f, 10_000, 15_000, 0)
    f.setState('disconnected')
    expect(c.getSnapshot().autoPaused).toBe(false)
    await ride(c, f, 15_250, 25_000, 90)
    expect(c.getSnapshot().paused).toBe(true)
  })

  it('does not mark the ride auto-paused when the trainer drops while the load is released', async () => {
    const f = fakeTrainer()
    let release!: () => void
    const c = make({ trainer: f.trainer, settings: pausing })
    await c.start()
    await ride(c, f, 0, 9_750, 90)
    await ride(c, f, 10_000, 14_750, 0)
    f.trainer.dropLoad.mockImplementationOnce(() => new Promise<void>(r => { release = r }))
    at(15_000)
    const pausing_ = c.tick()
    await Promise.resolve()
    f.setState('disconnected')
    release()
    await pausing_
    expect(c.getSnapshot()).toMatchObject({ paused: true, autoPaused: false })
  })

  it('shows the auto-pause as soon as the load is released, before the ride is saved', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: pausing })
    await c.start()
    await ride(c, f, 0, 9_750, 90)
    await ride(c, f, 10_000, 14_750, 0)
    const seen: boolean[] = []
    c.subscribe(snap => { if (snap.paused) seen.push(snap.autoPaused) })
    await ride(c, f, 15_000, 15_000, 0)
    expect(seen[0]).toBe(true)
  })

  it('never pauses with ERG off', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: pausing })
    await c.start()
    c.toggleErg()
    await ride(c, f, 0, 20_000, 0)
    expect(c.getSnapshot().paused).toBe(false)
  })

  it('never pauses a free ride', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: pausing, workout: null })
    await c.start()
    await ride(c, f, 0, 20_000, 0)
    expect(c.getSnapshot().paused).toBe(false)
  })

  it('never pauses when the setting is off', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: { ...pausing, autoPause: false } })
    await c.start()
    await ride(c, f, 0, 20_000, 0)
    expect(c.getSnapshot().paused).toBe(false)
  })

  it('eases off first when the rider stops, pauses after, and eases in after the resume', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, settings: { ...pausing, ergBailout: true } })
    await c.start()
    await ride(c, f, 0, 9_750, 90)
    await ride(c, f, 10_000, 13_000, 0)
    expect(c.getSnapshot()).toMatchObject({ paused: false, ergAssist: 'bailout' })
    await ride(c, f, 13_250, 15_000, 0)
    expect(c.getSnapshot().paused).toBe(true)
    await ride(c, f, 15_250, 22_000, 80)
    expect(c.getSnapshot()).toMatchObject({ paused: false, ergAssist: 'soft-start' })
  })
})

describe('ERG target', () => {
  it('sends the target once per change', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    for (const ms of [0, 250, 500, 30_000]) {
      at(ms)
      await c.tick()
    }
    expect(f.trainer.setTargetPower).toHaveBeenCalledTimes(1)
    expect(f.trainer.setTargetPower).toHaveBeenLastCalledWith(100)
    at(60_000)
    await c.tick()
    at(60_250)
    await c.tick()
    expect(f.trainer.setTargetPower).toHaveBeenCalledTimes(2)
    expect(f.trainer.setTargetPower).toHaveBeenLastCalledWith(160)
  })

  it('retries a failed target on the next tick', async () => {
    const f = fakeTrainer()
    f.trainer.setTargetPower.mockRejectedValueOnce(new Error('timeout'))
    const c = make({ trainer: f.trainer })
    await c.start()
    await c.tick()
    at(250)
    await c.tick()
    at(500)
    await c.tick()
    expect(f.trainer.setTargetPower).toHaveBeenCalledTimes(2)
  })

  it('works with the simulated trainer', async () => {
    const sim = createSimulatedTrainer({ now })
    const spy = vi.spyOn(sim, 'setTargetPower')
    const c = make({ trainer: sim })
    await c.start()
    await c.tick()
    at(250)
    await c.tick()
    expect(spy).toHaveBeenCalledOnce()
    await sim.disconnect()
  })

  it('up adds the target step to the block, bigUp adds the session step', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await c.tick()
    c.up()
    at(250)
    await c.tick()
    expect(f.trainer.setTargetPower).toHaveBeenLastCalledWith(105)
    expect(c.getSnapshot().targetW).toBe(105)
    c.bigUp() // 0.5 * 200 * 1.01 = 101, plus 5
    at(500)
    await c.tick()
    expect(f.trainer.setTargetPower).toHaveBeenLastCalledWith(106)
    c.down()
    c.bigDown()
    at(750)
    await c.tick()
    expect(f.trainer.setTargetPower).toHaveBeenLastCalledWith(100)
  })

  it('reports margin against the averaged power', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    at(500)
    f.emit(102)
    at(1000)
    f.emit(98)
    await c.tick()
    const s = c.getSnapshot()
    expect(s.wattsAvg).toBe(100)
    expect(s.wattsNow).toBe(98)
    expect(s.margin).toBe('in-range')
  })

  it('next and previous block skip the session', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    c.nextBlock()
    expect(c.getSnapshot().session?.blockIndex).toBe(1)
    c.prevBlock()
    expect(c.getSnapshot().session?.blockIndex).toBe(0)
  })
})

describe('gears', () => {
  it('up in free mode shifts one gear, bigUp three, clamped to 1..24', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: null })
    await c.start()
    const s0 = c.getSnapshot()
    expect(s0.mode).toBe('free')
    expect(s0.session).toBeNull()
    expect(s0.gear.index).toBe(START_GEAR)
    c.up()
    expect(c.getSnapshot().gear.index).toBe(13)
    c.bigUp()
    expect(c.getSnapshot().gear.index).toBe(16)
    for (let i = 0; i < 5; i++) c.bigUp()
    expect(c.getSnapshot().gear.index).toBe(24)
    for (let i = 0; i < 10; i++) c.bigDown()
    c.down()
    expect(c.getSnapshot().gear.index).toBe(1)
  })

  it('sends a gear command at most once per second', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: null })
    await c.start()
    for (const ms of [0, 250, 500, 750, 1000, 1250]) {
      at(ms)
      f.emit(150)
      await c.tick()
    }
    expect(f.trainer.send).toHaveBeenCalledTimes(2)
    expect(f.trainer.setTargetPower).not.toHaveBeenCalled()
  })

  it('a free block in a workout uses gears', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    at(120_000)
    await c.tick()
    expect(c.getSnapshot().targetW).toBeNull()
    expect(f.trainer.send).toHaveBeenCalledOnce()
    c.up()
    expect(c.getSnapshot().gear.index).toBe(13)
  })

  it('toggleErg switches to gears and back, and resends the target', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await c.tick()
    c.toggleErg()
    expect(c.getSnapshot().mode).toBe('free')
    expect(c.getSnapshot().targetW).toBeNull()
    at(250)
    await c.tick()
    expect(f.trainer.send).toHaveBeenCalledOnce()
    c.up()
    expect(c.getSnapshot().gear.index).toBe(13)
    c.toggleErg()
    at(500)
    await c.tick()
    expect(f.trainer.setTargetPower).toHaveBeenCalledTimes(2)
    expect(c.getSnapshot().gear.index).toBe(13)
  })
})

describe('pause and disconnect', () => {
  it('drops the load before pausing the session', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    let pausedWhenDropped: boolean | null = null
    f.trainer.dropLoad.mockImplementation(async () => {
      pausedWhenDropped = c.getSnapshot().paused
      f.calls.push('drop')
    })
    await c.start()
    await c.tick()
    at(10_000)
    await c.togglePause()
    expect(pausedWhenDropped).toBe(false)
    expect(f.calls).toEqual(['power 100', 'drop'])
    const s = c.getSnapshot()
    expect(s.paused).toBe(true)
    expect(s.loadReleaseFailed).toBe(false)
    at(20_000)
    await c.tick()
    expect(c.getSnapshot().session?.elapsedMs).toBe(10_000)
    expect(c.getSnapshot().rideSec).toBe(10)
  })

  it('flushes samples on pause and resends the target on resume', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await rideSeconds(c, 0, 3)
    await c.togglePause()
    expect(await getSamples(c.rideId)).toHaveLength(3)
    at(60_000)
    await c.togglePause()
    await c.tick()
    expect(f.trainer.setTargetPower).toHaveBeenCalledTimes(2)
    at(61_000)
    await c.tick()
    expect(c.getSnapshot().rideSec).toBe(4)
    expect(c.getSnapshot().session?.elapsedMs).toBe(4000)
  })

  it('resends the target after resume when the old reply lands late', async () => {
    const f = fakeTrainer()
    let resolveFirst = () => {}
    f.trainer.setTargetPower.mockImplementationOnce(
      () => new Promise<void>(r => {
        resolveFirst = r
      }),
    )
    const c = make({ trainer: f.trainer })
    await c.start()
    await c.tick()
    await c.togglePause()
    at(5000)
    await c.togglePause()
    resolveFirst() // the reply to the command from before the pause
    await Promise.resolve()
    await Promise.resolve()
    await c.tick()
    expect(f.trainer.setTargetPower).toHaveBeenCalledTimes(2)
  })

  it('pauses with a warning flag when the load release fails', async () => {
    const f = fakeTrainer()
    f.trainer.dropLoad.mockRejectedValue(new Error('not confirmed'))
    const c = make({ trainer: f.trainer })
    await c.start()
    await c.togglePause()
    expect(c.getSnapshot().paused).toBe(true)
    expect(c.getSnapshot().loadReleaseFailed).toBe(true)
  })

  it('pauses and keeps the samples on disconnect', async () => {
    const sim = createSimulatedTrainer({ now })
    const drop = vi.spyOn(sim, 'dropLoad')
    const c = make({ trainer: sim })
    await c.start()
    await rideSeconds(c, 0, 3)
    sim.failNow()
    await vi.waitFor(async () => expect(await getSamples(c.rideId)).toHaveLength(3))
    const s = c.getSnapshot()
    expect(s.paused).toBe(true)
    expect(s.connection).toBe('disconnected')
    expect(drop).not.toHaveBeenCalled()
    at(10_000)
    await c.tick()
    expect(c.getSnapshot().rideSec).toBe(3)
  })

  it('lets no device rejection escape', async () => {
    const f = fakeTrainer()
    const fail = () => Promise.reject(new Error('gone'))
    f.trainer.setTargetPower.mockImplementation(fail)
    f.trainer.send.mockImplementation(fail)
    f.trainer.dropLoad.mockImplementation(fail)
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      const c = make({ trainer: f.trainer })
      await c.start()
      await rideSeconds(c, 0, 2)
      c.toggleErg()
      await rideSeconds(c, 3, 4)
      await c.togglePause()
      window.dispatchEvent(new Event('beforeunload'))
      await c.finish()
      await new Promise(r => setTimeout(r, 0))
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })
})

describe('split trainer packets', () => {
  it('keeps the last power and cadence when a packet lacks them, until they go stale', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: null })
    await c.start()
    f.emit(200, 90)
    f.emit(null, 92)
    await c.tick()
    expect(c.getSnapshot().wattsNow).toBe(200)
    expect(c.getSnapshot().cadence).toBe(92)
    f.emit(210, null)
    await c.tick()
    expect(c.getSnapshot().wattsNow).toBe(210)
    expect(c.getSnapshot().cadence).toBe(92)

    // Only cadence keeps coming: after 3 s without power the power shows a dash.
    for (const ms of [1000, 2000, 3000, 3500]) {
      at(ms)
      f.emit(null, 88)
      await c.tick()
    }
    expect(c.getSnapshot().wattsNow).toBeNull()
    expect(c.getSnapshot().cadence).toBe(88)
    await c.dispose()
    expect((await getSamples(c.rideId)).map(x => x.cadence)).toEqual([88, 88, 88])
  })

  it('shows a dash for cadence when only power keeps coming', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: null })
    await c.start()
    f.emit(200, 90)
    for (const ms of [1000, 2000, 3000, 3500]) {
      at(ms)
      f.emit(200, null)
      await c.tick()
    }
    expect(c.getSnapshot().wattsNow).toBe(200)
    expect(c.getSnapshot().cadence).toBeNull()
  })
})

describe('recording', () => {
  it('records one sample per ride second and flushes in batches of 5', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    for (let s = 0; s <= 4; s++) {
      at(s * 1000)
      f.emit(100)
      await c.tick()
    }
    expect(await getSamples(c.rideId)).toHaveLength(0)
    at(5000)
    f.emit(100)
    await c.tick()
    const samples = await getSamples(c.rideId)
    expect(samples.map(s => s.t)).toEqual([0, 1, 2, 3, 4])
    expect(samples[4]).toMatchObject({ watts: 100, cadence: 90, targetW: 100 })
    const [ride] = await listRides()
    expect(ride.status).toBe('active')
    expect(ride.durationSec).toBe(5)
    expect(ride.session?.elapsedMs).toBe(5000)
    expect(ride.startedAt).toBe(T0)
  })

  it('catches up on a late tick', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    at(7300)
    await c.tick()
    const samples = await getSamples(c.rideId)
    expect(samples.map(s => s.t)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(c.getSnapshot().rideSec).toBe(7)
  })

  it('uses steadySpeed of the 1 s power in ERG, with 75 kg when no weight is set', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    at(500)
    f.emit(200)
    at(1000)
    await c.tick()
    const v = steadySpeed(200, { riderKg: 75, bikeKg: 9, cda: 0.32 })
    expect(c.getSnapshot().speedKmh).toBeCloseTo(v * 3.6, 6)
    expect(c.getSnapshot().distanceKm).toBeCloseTo(v / 1000, 6)
  })

  it('carries momentum in free mode', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: null })
    await c.start()
    at(500)
    f.emit(200)
    at(1000)
    await c.tick()
    const steady = steadySpeed(200, { riderKg: 75, bikeKg: 9, cda: 0.32 }) * 3.6
    const s = c.getSnapshot().speedKmh
    expect(s).toBeGreaterThan(0)
    expect(s).toBeLessThan(steady)
  })

  it('shows heart rate with its zone', async () => {
    const f = fakeTrainer()
    const h = fakeHr()
    const c = make({ trainer: f.trainer, hr: h.device })
    await c.start()
    h.emit(148)
    await c.tick()
    expect(c.getSnapshot().hr).toBe(148)
    expect(c.getSnapshot().hrZone).toBe(3)
  })

  it('reports the strap connection, null without a strap', async () => {
    const f = fakeTrainer()
    const h = fakeHr()
    const c = make({ trainer: f.trainer, hr: h.device })
    await c.start()
    expect(c.getSnapshot().hrConnection).toBe('connected')
    const bare = make({ trainer: fakeTrainer().trainer })
    expect(bare.getSnapshot().hrConnection).toBeNull()
    expect(bare.heartRate).toBeUndefined()
  })

  it('drops the reading and reports the strap as disconnected when it goes away', async () => {
    const f = fakeTrainer()
    const h = fakeHr()
    const c = make({ trainer: f.trainer, hr: h.device })
    await c.start()
    h.emit(148)
    await c.tick()
    const seen: (string | null)[] = []
    c.subscribe(s => seen.push(s.hrConnection))
    h.setState('disconnected')
    expect(seen).toContain('disconnected')
    expect(c.getSnapshot()).toMatchObject({ hr: null, hrConnection: 'disconnected' })
  })

  it('swaps in a new strap: the old one is let go and its readings ignored', async () => {
    const f = fakeTrainer()
    const first = fakeHr('hr-1', 'Strap one')
    const second = fakeHr('hr-2', 'Strap two')
    const c = make({ trainer: f.trainer, hr: first.device })
    await c.start()
    first.setState('disconnected')
    c.setHeartRate(second.device)
    expect(first.disconnect).toHaveBeenCalledTimes(1)
    expect(c.heartRate).toBe(second.device)
    expect(c.hrName).toBe('Strap two')
    expect(c.getSnapshot().hrConnection).toBe('connected')
    first.emit(120)
    await c.tick()
    expect(c.getSnapshot().hr).toBeNull()
    second.emit(150)
    await c.tick()
    expect(c.getSnapshot().hr).toBe(150)
  })

  it('does not disconnect the old object of the same strap, which shares its connection', async () => {
    const f = fakeTrainer()
    const old = fakeHr('hr-1')
    const again = fakeHr('hr-1')
    const c = make({ trainer: f.trainer, hr: old.device })
    await c.start()
    c.setHeartRate(again.device)
    expect(old.disconnect).not.toHaveBeenCalled()
    expect(c.heartRate).toBe(again.device)
  })

  it('takes a strap into a ride that started without one', async () => {
    const f = fakeTrainer()
    const h = fakeHr('hr-1', 'Strap')
    const c = make({ trainer: f.trainer })
    await c.start()
    c.setHeartRate(h.device)
    h.emit(140)
    await c.tick()
    expect(c.getSnapshot()).toMatchObject({ hr: 140, hrConnection: 'connected' })
    expect(c.hrName).toBe('Strap')
  })

  it('lets a strap go that arrives after the ride was disposed', async () => {
    const f = fakeTrainer()
    const first = fakeHr('hr-1')
    const late = fakeHr('hr-2')
    const c = make({ trainer: f.trainer, hr: first.device })
    await c.start()
    await c.dispose()
    c.setHeartRate(late.device)
    expect(late.disconnect).toHaveBeenCalledTimes(1)
    expect(c.heartRate).toBe(first.device)
  })

  it('treats 0 bpm as no heart rate, on screen and in the samples', async () => {
    const f = fakeTrainer()
    const h = fakeHr()
    const c = make({ trainer: f.trainer, hr: h.device })
    await c.start()
    h.emit(148)
    await rideSeconds(c, 0, 1)
    h.emit(0)
    await rideSeconds(c, 2, 3)
    expect(c.getSnapshot().hr).toBeNull()
    expect(c.getSnapshot().hrZone).toBeNull()
    await c.dispose()
    expect((await getSamples(c.rideId)).map(x => x.hr)).toEqual([148, null, null])
  })

  it('records laps in ride seconds', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await rideSeconds(c, 0, 12)
    c.lap()
    expect(c.getSnapshot().laps).toEqual([12])
  })
})

describe('resume', () => {
  it('continues at the saved session position', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    for (let s = 0; s <= 72; s++) {
      at(s * 1000)
      f.emit(150)
      await c.tick()
    }
    // The tab reloads: no pause and no dispose, the last flush was at 70 s.
    const [saved] = await listRides()
    expect(saved.durationSec).toBe(70)
    const distanceBefore = (await getSamples(saved.id)).at(-1)!.distanceM

    clock = 5_000_000
    const f2 = fakeTrainer()
    const c2 = make({ trainer: f2.trainer, resume: saved })
    expect(c2.rideId).toBe(saved.id)
    await c2.start()
    await c2.tick()
    const s = c2.getSnapshot()
    expect(s.session?.elapsedMs).toBe(70_000)
    expect(s.session?.blockIndex).toBe(1)
    expect(s.rideSec).toBe(70)
    expect(s.distanceKm * 1000).toBeCloseTo(distanceBefore, 6)
    expect(f2.trainer.setTargetPower).toHaveBeenLastCalledWith(160)

    for (let i = 1; i <= 5; i++) {
      clock = 5_000_000 + i * 1000
      await c2.tick()
    }
    const ts = (await getSamples(saved.id)).map(x => x.t)
    expect(ts.slice(-6)).toEqual([69, 70, 71, 72, 73, 74])
    expect(new Set(ts).size).toBe(75)
    const [after] = await listRides()
    expect(after.startedAt).toBe(T0)
  })
})

describe('resume state', () => {
  it('restores ERG off, the gear and the position after a reload', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await rideSeconds(c, 0, 2)
    c.toggleErg()
    c.bigUp()
    c.cyclePosition()
    await rideSeconds(c, 3, 6)
    // The tab reloads: no pause, the last flush was at 5 s.
    const [saved] = await listRides()
    expect(saved).toMatchObject({ mode: 'free', gearIndex: 15, position: 'drops' })

    const c2 = make({ trainer: fakeTrainer().trainer, resume: saved })
    await c2.start({ paused: true })
    const s = c2.getSnapshot()
    expect(s.mode).toBe('free')
    expect(s.gear.index).toBe(15)
    expect(s.position).toBe('drops')
    expect(s.paused).toBe(true)
  })

  it('uses the defaults for an old ride without the fields', async () => {
    const old: Ride = {
      id: 'old', workoutId: 'w1', name: 'Test', startedAt: T0, status: 'active',
      session: { workout, ftp: 200, elapsedMs: 5000, runningSince: null, sessionPercent: 0, blockOffsetW: {} },
      laps: [], durationSec: 5,
    }
    const c = make({ trainer: fakeTrainer().trainer, resume: old, settings: { ...settings, startGear: 10 } })
    await c.start({ paused: true })
    const s = c.getSnapshot()
    expect(s.mode).toBe('erg')
    expect(s.gear.index).toBe(10)
    expect(s.position).toBe('hoods')
  })

  it('falls back to the defaults for a gear or position that is not valid', async () => {
    const gravel = { ...settings, bikeType: 'gravel' as const, cda: cdaForBike('gravel') }
    const bad: Ride = {
      id: 'bad', workoutId: null, name: 'Free ride', startedAt: T0, status: 'active',
      session: null, laps: [], durationSec: 5, mode: 'erg', gearIndex: 30, position: 'aero',
    }
    const c = make({ trainer: fakeTrainer().trainer, resume: bad, settings: gravel, workout: null })
    await c.start({ paused: true })
    const s = c.getSnapshot()
    expect(s.mode).toBe('free')
    expect(s.gear.index).toBe(12)
    expect(s.position).toBe('hoods')
  })
})

describe('start guard and dispose', () => {
  it('does not start the clock while the trainer is disconnected', async () => {
    const f = fakeTrainer()
    f.setState('disconnected')
    const c = make({ trainer: f.trainer })
    await c.start()
    expect(c.getSnapshot().paused).toBe(true)
    at(5000)
    await c.tick()
    expect(c.getSnapshot().rideSec).toBe(0)
    expect(c.getSnapshot().session?.elapsedMs).toBe(0)
    f.setState('connected')
    await c.togglePause()
    expect(c.getSnapshot().paused).toBe(false)
    at(7000)
    await c.tick()
    expect(c.getSnapshot().rideSec).toBe(2)
  })

  it('can start paused, and Space resumes', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start({ paused: true })
    expect(c.getSnapshot().paused).toBe(true)
    at(3000)
    await c.togglePause()
    at(4000)
    await c.tick()
    expect(c.getSnapshot().rideSec).toBe(1)
  })

  it('dispose resolves once the buffered samples and the ride record are saved', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await rideSeconds(c, 0, 3)
    expect(await getSamples(c.rideId)).toHaveLength(0)
    await c.dispose()
    expect(await getSamples(c.rideId)).toHaveLength(3)
    const [stored] = await listRides()
    expect(stored.durationSec).toBe(3)
    expect(stored.session?.elapsedMs).toBe(3000)
  })

  it('dispose records the seconds ridden since the last tick', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await rideSeconds(c, 0, 3)
    at(5000)
    await c.dispose()
    expect(await getSamples(c.rideId)).toHaveLength(5)
    at(9000)
    await c.tick()
    expect(await getSamples(c.rideId)).toHaveLength(5)
  })
})

describe('averages', () => {
  it('reports the session average over moving time', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: null })
    await c.start()
    expect(c.getSnapshot().sessionAvgW).toBeNull()
    expect(c.getSnapshot().intervalAvgW).toBeNull()
    for (let s = 0; s <= 4; s++) {
      at(s * 1000)
      f.emit(s < 3 ? 100 : 200)
      await c.tick()
    }
    // seconds 0..3 recorded: 100, 100, 200, 200
    expect(c.getSnapshot().sessionAvgW).toBe(150)
    await c.togglePause()
    at(60_000)
    await c.tick()
    expect(c.getSnapshot().sessionAvgW).toBe(150)
    expect(c.getSnapshot().intervalAvgW).toBeNull()
  })

  it('skips seconds without power, like the summary and the .fit file', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    for (let s = 0; s <= 6; s++) {
      at(s * 1000)
      // Power for the first two seconds, then the power meter goes quiet.
      if (s < 2) f.emit(100)
      await c.tick()
    }
    expect(c.getSnapshot().sessionAvgW).toBe(100)
    expect(c.getSnapshot().intervalAvgW).toBe(100)
    await c.togglePause()
    const [saved] = await listRides()
    const c2 = make({ trainer: fakeTrainer().trainer, resume: saved })
    await c2.start({ paused: true })
    expect(c2.getSnapshot().sessionAvgW).toBe(100)
  })

  it('scores a block once the ride moves into the next one, and keeps it across a resume', async () => {
    const f = fakeTrainer()
    const h = fakeHr()
    const c = make({ trainer: f.trainer, hr: h.device })
    await c.start()
    for (let s = 0; s <= 62; s++) {
      at(s * 1000)
      f.emit(100)
      h.emit(130)
      await c.tick()
    }
    const score = c.getSnapshot().lastBlock
    expect(score).toMatchObject({ block: 0, sec: 60, avgW: 100, targetW: 100, onTargetPct: 100, avgHr: 130 })
    const samples = await (async () => { await c.togglePause(); return getSamples(c.rideId) })()
    expect(samples[0].block).toBe(0)
    expect(samples.at(-1)!.block).toBe(1)
    const [saved] = await listRides()
    const c2 = make({ trainer: fakeTrainer().trainer, resume: saved })
    await c2.start({ paused: true })
    expect(c2.getSnapshot().lastBlock).toMatchObject({ block: 0, sec: 60 })
  })

  it('reports the interval average for the current block only', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    for (let s = 0; s <= 62; s++) {
      at(s * 1000)
      f.emit(s <= 60 ? 100 : 160)
      await c.tick()
    }
    const snap = c.getSnapshot()
    expect(snap.session?.blockIndex).toBe(1)
    expect(snap.intervalAvgW).toBe(160)
    expect(snap.sessionAvgW).toBe(Math.round((60 * 100 + 2 * 160) / 62))
    c.toggleErg()
    expect(c.getSnapshot().intervalAvgW).toBeNull()
  })

  it('restores the session average on resume', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    for (let s = 0; s <= 5; s++) {
      at(s * 1000)
      f.emit(120)
      await c.tick()
    }
    await c.togglePause()
    const [saved] = await listRides()
    const c2 = make({ trainer: fakeTrainer().trainer, resume: saved })
    await c2.start({ paused: true })
    expect(c2.getSnapshot().sessionAvgW).toBe(120)
  })
})

describe('finish', () => {
  it('marks the ride done with durationSec', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await rideSeconds(c, 0, 12)
    const ride: Ride = await c.finish()
    expect(ride.status).toBe('done')
    expect(ride.durationSec).toBe(12)
    expect(f.trainer.dropLoad).toHaveBeenCalledOnce()
    const [stored] = await listRides()
    expect(stored).toMatchObject({ status: 'done', durationSec: 12, workoutId: 'w1', name: 'Test' })
    expect(await getSamples(ride.id)).toHaveLength(12)
    expect(c.getSnapshot().finished).toBe(true)
  })

  it('finishes once when the workout ends', async () => {
    const f = fakeTrainer()
    const short: Workout = { ...workout, blocks: [{ kind: 'steady', durationSec: 3, power: 0.5 }], totalSec: 3 }
    const c = make({ trainer: f.trainer, workout: short })
    await c.start()
    await rideSeconds(c, 0, 3)
    at(3500)
    await c.tick()
    expect(c.getSnapshot().finished).toBe(true)
    expect(c.getSnapshot().paused).toBe(true)
    expect(f.trainer.dropLoad).toHaveBeenCalledOnce()
    const [stored] = await listRides()
    expect(stored.status).toBe('done')
    expect(stored.durationSec).toBe(3)
    const again = await c.finish()
    expect(again.id).toBe(stored.id)
    expect(f.trainer.dropLoad).toHaveBeenCalledOnce()
  })
})

describe('position, wake lock and unload', () => {
  it('cycles through the positions that have a CdA', async () => {
    const f = fakeTrainer()
    const road = { ...settings, bikeType: 'road' as const, cda: cdaForBike('road') }
    const c = make({ trainer: f.trainer, settings: road })
    expect(c.getSnapshot().position).toBe('hoods')
    c.cyclePosition()
    expect(c.getSnapshot().position).toBe('drops')
    c.cyclePosition()
    expect(c.getSnapshot().position).toBe('hoods')
    const tt = { ...settings, bikeType: 'tt' as const, cda: cdaForBike('tt') }
    const c2 = make({ trainer: f.trainer, settings: tt })
    c2.cyclePosition()
    expect(c2.getSnapshot().position).toBe('aero')
  })

  it('requests the wake lock on start and releases it on pause and finish', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async () => ({ release }))
    vi.stubGlobal('navigator', { ...navigator, wakeLock: { request } })
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    expect(request).toHaveBeenCalledWith('screen')
    await c.togglePause()
    expect(release).toHaveBeenCalledOnce()
    await c.togglePause()
    expect(request).toHaveBeenCalledTimes(2)
    await c.finish()
    expect(release).toHaveBeenCalledTimes(2)
  })

  it('leaves no unreleased sentinel when two requests overlap', async () => {
    const sentinels: { release: ReturnType<typeof vi.fn> }[] = []
    const pending: (() => void)[] = []
    const request = vi.fn(
      () =>
        new Promise<{ release: () => Promise<void> }>(resolve => {
          const s = { release: vi.fn(async () => {}) }
          sentinels.push(s)
          pending.push(() => resolve(s))
        }),
    )
    vi.stubGlobal('navigator', { ...navigator, wakeLock: { request } })
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    document.dispatchEvent(new Event('visibilitychange'))
    for (const r of pending) r()
    await new Promise(r => setTimeout(r, 0))
    await c.finish()
    await new Promise(r => setTimeout(r, 0))
    expect(sentinels.length).toBeGreaterThan(0)
    for (const s of sentinels) expect(s.release).toHaveBeenCalledOnce()
  })

  it('re-requests the wake lock when the page becomes visible while riding', async () => {
    const request = vi.fn(async () => ({ release: async () => {} }))
    vi.stubGlobal('navigator', { ...navigator, wakeLock: { request } })
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2))
  })

  it('skips the wake lock when keepAwake is off or the API is missing', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await expect(c.start()).resolves.toBeUndefined()
    const request = vi.fn(async () => ({ release: async () => {} }))
    vi.stubGlobal('navigator', { ...navigator, wakeLock: { request } })
    const c2 = make({ trainer: fakeTrainer().trainer, settings: { ...settings, keepAwake: false } })
    await c2.start()
    expect(request).not.toHaveBeenCalled()
  })

  it('drops the load on beforeunload as a best effort', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    window.dispatchEvent(new Event('beforeunload'))
    expect(f.trainer.dropLoad).toHaveBeenCalledOnce()
  })
})

describe('subscribe', () => {
  it('notifies subscribers on tick and on actions', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: null })
    const cb = vi.fn()
    const off = c.subscribe(cb)
    await c.start()
    await c.tick()
    c.up()
    const n = cb.mock.calls.length
    expect(n).toBeGreaterThanOrEqual(3)
    off()
    c.up()
    expect(cb).toHaveBeenCalledTimes(n)
  })
})

describe('useRide', () => {
  it('returns null without a controller', () => {
    const { result } = renderHook(() => useRide(null))
    expect(result.current).toBeNull()
  })

  it('follows the snapshot and ticks every 250 ms', () => {
    vi.useFakeTimers()
    try {
      const f = fakeTrainer()
      const c = make({ trainer: f.trainer, workout: null })
      const tick = vi.spyOn(c, 'tick').mockResolvedValue()
      const { result, unmount } = renderHook(() => useRide(c))
      expect(result.current?.gear.index).toBe(START_GEAR)
      act(() => c.up())
      expect(result.current?.gear.index).toBe(START_GEAR + 1)
      vi.advanceTimersByTime(1000)
      expect(tick).toHaveBeenCalledTimes(4)
      unmount()
      vi.advanceTimersByTime(1000)
      expect(tick).toHaveBeenCalledTimes(4)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('ride popup: nothing stored or judged before Start', () => {
  it('keeps no ride record before the first Start and creates it at Start', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start({ paused: true })
    at(4000)
    await c.tick()
    expect(await listRides()).toHaveLength(0)
    expect(c.hasRecord).toBe(false)
    await c.togglePause()
    expect(c.hasRecord).toBe(true)
    await c.dispose()
    const [stored] = await listRides()
    expect(stored.status).toBe('active')
    expect(stored.startedAt).toBe(T0 + 4000)
  })

  it('dispose and finish before the first Start store nothing', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start({ paused: true })
    await c.dispose()
    expect(await listRides()).toHaveLength(0)
    const c2 = make({ trainer: f.trainer })
    await c2.start({ paused: true })
    await c2.finish()
    expect(await listRides()).toHaveLength(0)
  })

  it('a restored ride has a record from the start', async () => {
    const saved: Ride = {
      id: 'r', workoutId: null, name: 'Free ride', startedAt: T0, status: 'active',
      session: null, laps: [], durationSec: 5,
    }
    const c = make({ trainer: fakeTrainer().trainer, resume: saved, workout: null })
    await c.start({ paused: true })
    expect(c.hasRecord).toBe(true)
  })

  it('reports no margin while paused or before the first Start', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start({ paused: true })
    f.emit(40)
    at(1000)
    await c.tick()
    expect(c.getSnapshot().wattsAvg).toBe(40)
    expect(c.getSnapshot().targetW).toBe(100)
    expect(c.getSnapshot().margin).toBeNull()
    await c.togglePause()
    f.emit(40)
    await c.tick()
    expect(c.getSnapshot().margin).toBe('out')
    await c.togglePause()
    expect(c.getSnapshot().margin).toBeNull()
  })
})

describe('togglePause after dispose', () => {
  it('never resumes a disposed controller', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start({ paused: true })
    await c.dispose()
    await c.togglePause()
    expect(c.getSnapshot().paused).toBe(true)
    expect(c.hasRecord).toBe(false)
  })
})

describe('intensity in the snapshot', () => {
  it('carries the block offset and the session percentage after up and bigUp', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    expect(c.getSnapshot().blockOffsetW).toBe(0)
    expect(c.getSnapshot().sessionPercent).toBe(0)
    c.up()
    c.up()
    c.bigUp()
    expect(c.getSnapshot().blockOffsetW).toBe(10)
    expect(c.getSnapshot().sessionPercent).toBe(1)
    c.down()
    c.bigDown()
    expect(c.getSnapshot().blockOffsetW).toBe(5)
    expect(c.getSnapshot().sessionPercent).toBe(0)
  })

  it('follows the current block after a skip', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    c.up()
    expect(c.getSnapshot().blockOffsetW).toBe(5)
    c.nextBlock()
    expect(c.getSnapshot().session?.blockIndex).toBe(1)
    expect(c.getSnapshot().blockOffsetW).toBe(0)
    c.prevBlock()
    expect(c.getSnapshot().blockOffsetW).toBe(5)
  })

  it('is null in free mode and without a session', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: null })
    await c.start()
    expect(c.getSnapshot().blockOffsetW).toBeNull()
    expect(c.getSnapshot().sessionPercent).toBeNull()
    const g = make({ trainer: fakeTrainer().trainer })
    await g.start()
    g.toggleErg()
    expect(g.getSnapshot().blockOffsetW).toBeNull()
    expect(g.getSnapshot().sessionPercent).toBeNull()
  })

  it('numbers each press so the screen can react to it', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    expect(c.getSnapshot().adjust).toBeNull()
    c.up()
    expect(c.getSnapshot().adjust).toEqual({ seq: 1, dir: 'up', size: 'block', target: 'target' })
    c.bigDown()
    expect(c.getSnapshot().adjust).toEqual({ seq: 2, dir: 'down', size: 'session', target: 'target' })
    const g = make({ trainer: fakeTrainer().trainer, workout: null })
    await g.start()
    g.up()
    expect(g.getSnapshot().adjust).toEqual({ seq: 1, dir: 'up', size: 'block', target: 'gear' })
  })
})

describe('FTP test', () => {
  // 60 s warm-up at 100 W, the 120 s test block, 60 s cool-down.
  const testWorkout: Workout = {
    id: 'ftp',
    name: 'FTP test',
    description: '',
    blocks: [
      { kind: 'steady', durationSec: 60, power: 0.5 },
      { kind: 'free', durationSec: 120, ftpTest: true },
      { kind: 'steady', durationSec: 60, power: 0.5 },
    ],
    totalSec: 240,
  }
  // The reading of tick s is recorded as second s - 1: 100 W through second 59, 250 W from second 60.
  const watts = (s: number) => (s <= 60 ? 100 : 250)

  async function rideWithPower(
    c: RideController, f: ReturnType<typeof fakeTrainer>, fromSec: number, toSec: number, startMs = 0,
  ) {
    for (let s = fromSec; s <= toSec; s++) {
      at(startMs + s * 1000)
      f.emit(watts(s))
      await c.tick()
    }
  }

  async function storedTestPower() {
    const [stored] = await listRides()
    return stored.ftpTestPower
  }

  it('averages the power of the test block only', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: testWorkout })
    await c.start()
    await rideWithPower(c, f, 0, 180)
    expect(c.getSnapshot().ftpTest).toBeNull()
    await c.finish()
    expect(await storedTestPower()).toEqual({ sum: 250 * 120, count: 120 })
  })

  it('shows the live test average during the test block', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: testWorkout })
    await c.start()
    await rideWithPower(c, f, 0, 59)
    expect(c.getSnapshot().ftpTest).toBeNull()
    await rideWithPower(c, f, 60, 90)
    expect(c.getSnapshot().ftpTest).toEqual({ avgW: 250, seconds: 30 })
  })

  it('leaves paused time out of the test', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: testWorkout })
    await c.start()
    await rideWithPower(c, f, 0, 90)
    await c.togglePause()
    at(150_000)
    await c.tick()
    await c.togglePause()
    await rideWithPower(c, f, 91, 180, 60_000)
    await c.finish()
    expect((await storedTestPower())?.count).toBe(120)
  })

  it('keeps counting and stays on gears when ERG is toggled during the test', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: testWorkout })
    await c.start()
    await rideWithPower(c, f, 0, 59)
    const targetsBefore = f.trainer.setTargetPower.mock.calls.length
    f.trainer.send.mockClear()
    await rideWithPower(c, f, 60, 90)
    c.toggleErg()
    expect(c.getSnapshot().mode).toBe('free')
    await rideWithPower(c, f, 91, 120)
    c.toggleErg()
    expect(c.getSnapshot().mode).toBe('erg')
    await rideWithPower(c, f, 121, 179)
    expect(f.trainer.setTargetPower).toHaveBeenCalledTimes(targetsBefore)
    expect(f.trainer.send).toHaveBeenCalled()
    await rideWithPower(c, f, 180, 180)
    await c.finish()
    expect((await storedTestPower())?.count).toBe(120)
  })

  it('restores the test power after a reload', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: testWorkout })
    await c.start()
    await rideWithPower(c, f, 0, 120)
    await c.dispose()
    expect((await storedTestPower())?.count).toBe(60)

    const f2 = fakeTrainer()
    const c2 = make({ trainer: f2.trainer, workout: testWorkout, resume: (await listRides())[0] })
    await c2.start()
    expect(c2.getSnapshot().ftpTest).toEqual({ avgW: 250, seconds: 60 })
    await rideWithPower(c2, f2, 121, 180)
    await c2.finish()
    expect(await storedTestPower()).toEqual({ sum: 250 * 120, count: 120 })
  })

  // Rides wall seconds fromSec..toSec with a per-second power function.
  async function rideWith(
    c: RideController, f: ReturnType<typeof fakeTrainer>, fromSec: number, toSec: number,
    w: (s: number) => number | null,
  ) {
    for (let s = fromSec; s <= toSec; s++) {
      at(s * 1000)
      f.emit(w(s))
      await c.tick()
    }
  }

  it('measures only the latest attempt after going back to the recovery', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: testWorkout })
    await c.start()
    await rideWith(c, f, 0, 120, s => (s <= 60 ? 100 : 300))
    expect(c.getSnapshot().ftpTest?.seconds).toBe(60)
    c.prevBlock()
    expect(c.getSnapshot().ftpTest).toBeNull()
    // Session is back at the start of the recovery at wall 120 s: the test begins at wall 180 s.
    await rideWith(c, f, 121, 180, () => 100)
    await rideWith(c, f, 181, 300, s => (s === 200 ? null : 200))
    await c.finish()
    const stored = await storedTestPower()
    expect(stored?.count).toBeLessThanOrEqual(120)
    expect(stored?.sum).toBe(200 * (stored?.count ?? 0))
    expect(stored?.count).toBeGreaterThan(100)
  })

  it('resets the total when going back from the cool-down', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: testWorkout })
    await c.start()
    await rideWithPower(c, f, 0, 190)
    expect(c.getSnapshot().ftpTest).toBeNull()
    c.prevBlock()
    // Back at the start of the test block, nothing counted yet.
    expect(c.getSnapshot().ftpTest).toEqual({ avgW: null, seconds: 0 })
    await c.finish()
    expect((await storedTestPower())?.count ?? 0).toBe(0)
  })

  it('stops counting when skipping forward out of the test', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: testWorkout })
    await c.start()
    await rideWithPower(c, f, 0, 90)
    c.nextBlock()
    await rideWithPower(c, f, 91, 120)
    await c.finish()
    expect((await storedTestPower())?.count).toBe(30)
  })

  it('stores no ftpTestPower for a workout without a test block', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer })
    await c.start()
    await rideWithPower(c, f, 0, 70)
    expect(c.getSnapshot().ftpTest).toBeNull()
    await c.finish()
    const [stored] = await listRides()
    expect(stored).not.toHaveProperty('ftpTestPower')
  })
})

describe('cadence range', () => {
  // 60 s at 90 to 100 rpm, then 60 s without a range.
  const cadenceWorkout: Workout = {
    id: 'wc',
    name: 'Cadence',
    description: '',
    blocks: [
      { kind: 'steady', durationSec: 60, power: 0.5, cadence: { low: 90, high: 100 } },
      { kind: 'steady', durationSec: 60, power: 0.5 },
    ],
    totalSec: 120,
  }

  // Ticks once per second with a fresh cadence reading each time.
  async function rideAt(c: RideController, emit: (w: number, rpm: number) => void, rpm: number, fromSec: number, toSec: number) {
    for (let s = fromSec; s <= toSec; s++) {
      at(s * 1000)
      emit(150, rpm)
      await c.tick()
    }
  }

  it('records the block cadence range with every second and judges the cadence', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: cadenceWorkout })
    await c.start()
    await rideAt(c, f.emit, 95, 0, 3)
    expect(c.getSnapshot().cadenceRange).toEqual([90, 100])
    expect(c.getSnapshot().cadenceState).toBe('in-range')
    await c.togglePause()
    expect((await getSamples(c.rideId)).map((s) => s.cadenceRange)).toEqual([[90, 100], [90, 100], [90, 100]])
  })

  it('keeps the cadence range with ERG off', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: cadenceWorkout })
    await c.start()
    c.toggleErg()
    await rideAt(c, f.emit, 104, 0, 2)
    expect(c.getSnapshot().targetW).toBeNull()
    expect(c.getSnapshot().cadenceRange).toEqual([90, 100])
    expect(c.getSnapshot().cadenceState).toBe('near')
    await c.togglePause()
    expect((await getSamples(c.rideId)).every((s) => s.targetW === null && s.cadenceRange?.[0] === 90)).toBe(true)
  })

  it('has no cadence range in a block without one', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: cadenceWorkout })
    await c.start()
    await rideAt(c, f.emit, 95, 0, 63)
    expect(c.getSnapshot().cadenceRange).toBeNull()
    expect(c.getSnapshot().cadenceState).toBeNull()
    await c.togglePause()
    expect((await getSamples(c.rideId)).at(-1)?.cadenceRange).toBeNull()
  })

  it('does not judge the cadence while paused', async () => {
    const f = fakeTrainer()
    const c = make({ trainer: f.trainer, workout: cadenceWorkout })
    await c.start()
    await rideAt(c, f.emit, 95, 0, 2)
    await c.togglePause()
    expect(c.getSnapshot().cadenceRange).toEqual([90, 100])
    expect(c.getSnapshot().cadenceState).toBeNull()
  })
})
