import { describe, expect, it } from 'vitest'
import { cadenceState } from './margin'

describe('cadenceState', () => {
  it('is in range from low to high, near within 5 rpm outside, out beyond', () => {
    expect([105, 110, 107].map((r) => cadenceState(r, 105, 110))).toEqual(['in-range', 'in-range', 'in-range'])
    expect([100, 115].map((r) => cadenceState(r, 105, 110))).toEqual(['near', 'near'])
    expect([99, 116].map((r) => cadenceState(r, 105, 110))).toEqual(['out', 'out'])
  })

  it('counts no cadence as out', () => {
    expect(cadenceState(null, 90, 100)).toBe('out')
    expect(cadenceState(0, 90, 100)).toBe('out')
  })
})
