import { describe, expect, it } from 'vitest'
import { BUILTIN_WORKOUTS, TEST_RIDE_WORKOUT, isBuiltin } from './builtin'

describe('TEST_RIDE_WORKOUT', () => {
  it('lasts under five minutes and adds up its blocks', () => {
    const sum = TEST_RIDE_WORKOUT.blocks.reduce((s, b) => s + b.durationSec, 0)
    expect(TEST_RIDE_WORKOUT.totalSec).toBe(sum)
    expect(TEST_RIDE_WORKOUT.totalSec).toBeLessThan(300)
  })

  it('has a steady, a ramp and a free block, so ERG targets, a ramp and the virtual gears all get a turn', () => {
    const kinds = new Set(TEST_RIDE_WORKOUT.blocks.map(b => b.kind))
    expect(kinds).toEqual(new Set(['steady', 'ramp', 'free']))
  })

  it('steps the ERG target up and down', () => {
    const steady = TEST_RIDE_WORKOUT.blocks.flatMap(b => (b.kind === 'steady' ? [b.power] : []))
    expect(steady.some((p, i) => i > 0 && p > steady[i - 1])).toBe(true)
    expect(steady.some((p, i) => i > 0 && p < steady[i - 1])).toBe(true)
  })

  it('stays easy: no target above FTP and no FTP test block', () => {
    for (const b of TEST_RIDE_WORKOUT.blocks) {
      if (b.kind === 'steady') expect(b.power).toBeLessThanOrEqual(1)
      if (b.kind === 'ramp') expect(Math.max(b.powerLow, b.powerHigh)).toBeLessThanOrEqual(1)
      if (b.kind === 'free') expect(b.ftpTest).toBeUndefined()
    }
  })

  it('is a built-in in development builds, listed after the FTP test', () => {
    expect(import.meta.env.DEV).toBe(true)
    expect(BUILTIN_WORKOUTS.map(w => w.id)).toEqual(['builtin-ftp-test', 'builtin-test-ride'])
    expect(isBuiltin('builtin-test-ride')).toBe(true)
  })
})
