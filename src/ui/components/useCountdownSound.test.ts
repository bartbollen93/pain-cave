import { describe, expect, it } from 'vitest'
import { cueFor } from './useCountdownSound'

const m = (blockIndex: number, secondsLeft: 1 | 2 | 3 | null) => ({ blockIndex, secondsLeft })

describe('cueFor', () => {
  it('ticks on every new countdown second', () => {
    expect(cueFor(m(0, null), m(0, 3))).toBe('tick')
    expect(cueFor(m(0, 3), m(0, 2))).toBe('tick')
    expect(cueFor(m(0, 2), m(0, 1))).toBe('tick')
  })

  it('stays silent while the same second is shown, for example while paused', () => {
    expect(cueFor(m(0, 2), m(0, 2))).toBeNull()
  })

  it('plays go when the countdown runs into the next block', () => {
    expect(cueFor(m(0, 1), m(1, null))).toBe('go')
  })

  it('stays silent on a skip without a countdown and on the first snapshot', () => {
    expect(cueFor(m(0, null), m(1, null))).toBeNull()
    expect(cueFor(m(2, 1), m(1, null))).toBeNull()
    expect(cueFor(null, m(0, 3))).toBeNull()
  })
})
