import { describe, expect, it } from 'vitest'
import { assistFactor, normalAssist, softStart, stepAssist } from './ergAssist'

const opts = { bailout: false, softStart: true }

describe('soft start', () => {
  it('starts at half the target and rises one tenth of the way each second', () => {
    const a = softStart(0, true)
    expect(assistFactor(a, 0)).toBe(0.5)
    expect(assistFactor(a, 999)).toBe(0.5)
    expect(assistFactor(a, 1000)).toBeCloseTo(0.55)
    expect(assistFactor(a, 9000)).toBeCloseTo(0.95)
    expect(assistFactor(a, 10_000)).toBe(1)
  })

  it('goes straight to the full target when switched off', () => {
    expect(softStart(0, false)).toEqual(normalAssist())
    expect(assistFactor(softStart(0, false), 0)).toBe(1)
  })

  it('ends after 10 seconds', () => {
    const a = softStart(0, true)
    expect(stepAssist(a, 9999, 90, opts).phase).toBe('soft-start')
    expect(stepAssist(a, 10_000, 90, opts)).toEqual(normalAssist())
  })
})
