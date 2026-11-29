import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSimulatedTrainer } from './simulated'
import {
  createSimulatedHeartRate,
  SIM_HR_INTERVAL_MS,
  SIM_HR_REST,
  SIMULATED_HR_ID,
  simulatedHrTarget,
} from './simulatedHeartRate'
import type { ConnectionState } from './types'

describe('createSimulatedHeartRate', () => {
  let clock = 0
  const now = () => clock
  // 0.5 gives zero noise, so the lag can be checked exactly.
  const quiet = () => 0.5

  beforeEach(() => {
    vi.useFakeTimers()
    clock = 0
  })
  afterEach(() => vi.useRealTimers())

  // Advances the fake timers and the injected clock together, one trainer tick at a time.
  function run(ms: number) {
    for (let i = 0; i < ms / 250; i++) {
      clock += 250
      vi.advanceTimersByTime(250)
    }
  }

  function rig(opts: { random?: () => number; maxHr?: number; ftp?: number } = {}) {
    const trainer = createSimulatedTrainer({ now })
    const hr = createSimulatedHeartRate({ trainer, maxHr: opts.maxHr ?? 190, ftp: opts.ftp ?? 250, now, random: opts.random ?? quiet })
    const beats: { bpm: number; t: number }[] = []
    hr.onHr((bpm, t) => beats.push({ bpm, t }))
    return { trainer, hr, beats, last: () => beats.at(-1)!.bpm }
  }

  it('is a connected device with a clear name that emits a resting value once a second', () => {
    const { hr, beats } = rig()
    expect(hr.id).toBe(SIMULATED_HR_ID)
    expect(hr.name).toBe('Simulated heart rate')
    const states: ConnectionState[] = []
    hr.onState(s => states.push(s))
    expect(states).toEqual(['connected'])
    run(3000)
    expect(beats.map(b => b.t)).toEqual([1000, 2000, 3000])
    // The released trainer gives 40 W, so it sits a little above rest.
    for (const b of beats) expect(Math.abs(b.bpm - SIM_HR_REST)).toBeLessThanOrEqual(12)
    expect(SIM_HR_INTERVAL_MS).toBe(1000)
  })

  it('maps power to a target between rest and just below max', () => {
    expect(simulatedHrTarget(0, 250, 190)).toBe(SIM_HR_REST)
    expect(simulatedHrTarget(250, 250, 190)).toBeGreaterThan(150)
    expect(simulatedHrTarget(250, 250, 190)).toBeLessThan(170)
    expect(simulatedHrTarget(2000, 250, 190)).toBe(185)
    // A max below rest still gives a sane target.
    expect(simulatedHrTarget(300, 250, 50)).toBe(SIM_HR_REST)
  })

  it('rises toward the target with a 30 s time constant', async () => {
    const { trainer, last } = rig()
    await trainer.setTargetPower(250)
    run(30_000)
    const start = SIM_HR_REST
    const target = simulatedHrTarget(250, 250, 190)
    // One time constant covers about 63 percent of the gap.
    const expected = start + (target - start) * (1 - Math.exp(-1))
    expect(Math.abs(last() - expected)).toBeLessThanOrEqual(2)
    run(300_000)
    expect(Math.abs(last() - target)).toBeLessThanOrEqual(1)
  })

  it('falls slower than it rises', async () => {
    const { trainer, last } = rig()
    await trainer.setTargetPower(250)
    run(300_000)
    const high = last()
    const low = simulatedHrTarget(40, 250, 190)
    await trainer.dropLoad()
    run(30_000)
    const fallen = (high - last()) / (high - low)
    // A 60 s time constant covers about 39 percent in 30 s, against 63 percent going up.
    expect(fallen).toBeGreaterThan(0.33)
    expect(fallen).toBeLessThan(0.45)
  })

  it('stays below max HR at any power, noise included', async () => {
    const { trainer, beats } = rig({ random: () => 1, maxHr: 180 })
    await trainer.setTargetPower(1000)
    run(600_000)
    expect(Math.max(...beats.map(b => b.bpm))).toBeLessThan(180)
  })

  it('adds a little noise that the injected random source decides', () => {
    const low = rig({ random: () => 0 })
    const high = rig({ random: () => 1 })
    run(5000)
    const gap = high.last() - low.last()
    expect(gap).toBeGreaterThan(0)
    expect(gap).toBeLessThanOrEqual(4)
  })

  it('settles back to rest when the trainer goes quiet', async () => {
    const { trainer, last } = rig()
    await trainer.setTargetPower(250)
    run(300_000)
    trainer.failNow()
    run(600_000)
    expect(Math.abs(last() - SIM_HR_REST)).toBeLessThanOrEqual(1)
  })

  it('stops emitting and lets the trainer go on disconnect', async () => {
    const trainer = createSimulatedTrainer({ now })
    const off = vi.fn()
    const onData = vi.spyOn(trainer, 'onData').mockImplementation(() => off)
    const hr = createSimulatedHeartRate({ trainer, now, random: quiet })
    expect(onData).toHaveBeenCalledTimes(1)
    const beats: number[] = []
    const states: ConnectionState[] = []
    hr.onHr(bpm => beats.push(bpm))
    hr.onState(s => states.push(s))
    await hr.disconnect()
    run(5000)
    expect(beats).toEqual([])
    expect(states).toEqual(['connected', 'disconnected'])
    expect(off).toHaveBeenCalled()
    await trainer.disconnect()
  })
})
