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

describe('ease off at low cadence', () => {
  const on = { bailout: true, softStart: true }
  // Steps the assist every 250 ms from `fromMs` to `toMs` with one cadence.
  function run(a: ReturnType<typeof normalAssist>, fromMs: number, toMs: number, cadence: number | null) {
    for (let t = fromMs; t <= toMs; t += 250) a = stepAssist(a, t, cadence, on)
    return a
  }

  it('eases off after 3 seconds under 50 rpm, not before', () => {
    expect(run(normalAssist(), 0, 2750, 45).phase).toBe('normal')
    const a = run(normalAssist(), 0, 3000, 45)
    expect(a.phase).toBe('bailout')
    expect(assistFactor(a, 3000)).toBe(0.5)
  })

  it('starts counting again when the cadence comes back up for a moment', () => {
    let a = run(normalAssist(), 0, 2000, 45)
    a = run(a, 2250, 3000, 60)
    a = run(a, 3250, 5750, 45)
    expect(a.phase).toBe('normal')
    expect(run(a, 6000, 6250, 45).phase).toBe('bailout')
  })

  it('counts a missing cadence as low', () => {
    expect(run(normalAssist(), 0, 3000, null).phase).toBe('bailout')
  })

  it('also eases off during a soft start', () => {
    expect(run(softStart(0, true), 0, 3000, 30).phase).toBe('bailout')
  })

  it('soft-starts again after 2 seconds at 70 rpm or more', () => {
    let a = run(normalAssist(), 0, 3000, 40)
    a = run(a, 3250, 5000, 75)
    expect(a.phase).toBe('bailout')
    a = run(a, 5250, 5250, 75)
    expect(a.phase).toBe('soft-start')
    expect(a.since).toBe(5250)
    expect(assistFactor(a, 5250)).toBe(0.5)
  })

  it('stays eased off when the cadence drops under 70 before 2 seconds', () => {
    let a = run(normalAssist(), 0, 3000, 40)
    a = run(a, 3250, 5000, 75)
    a = run(a, 5250, 8000, 65)
    expect(a.phase).toBe('bailout')
  })

  it('goes straight back to the full target when the soft start is off', () => {
    let a = run(normalAssist(), 0, 3000, 40)
    for (let t = 3250; t <= 5250; t += 250) a = stepAssist(a, t, 80, { bailout: true, softStart: false })
    expect(a.phase).toBe('normal')
  })

  it('never eases off when switched off', () => {
    let a = normalAssist()
    for (let t = 0; t <= 10_000; t += 250) a = stepAssist(a, t, 20, { bailout: false, softStart: true })
    expect(a.phase).toBe('normal')
  })
})
