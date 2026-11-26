import { describe, expect, it } from 'vitest'
import { powerForSpeed, type RiderParams } from '../physics/speed'
import { GEARS, START_GEAR, gearCommand, virtualSpeed } from './gears'

const rider: RiderParams = { riderKg: 75, bikeKg: 9, cda: 0.35 }

describe('GEARS', () => {
  it('has 24 gears from 34 x 34 to 50 x 11', () => {
    expect(GEARS).toHaveLength(24)
    expect(GEARS[0]).toMatchObject({ index: 1, ratio: 1, label: '34 x 34' })
    expect(GEARS[23].index).toBe(24)
    expect(GEARS[23].ratio).toBeCloseTo(50 / 11, 10)
    expect(GEARS[23].label).toBe('50 x 11')
  })

  it('has strictly increasing, geometrically spaced ratios', () => {
    for (let i = 1; i < GEARS.length; i++) {
      expect(GEARS[i].ratio).toBeGreaterThan(GEARS[i - 1].ratio)
    }
    const step = GEARS[1].ratio / GEARS[0].ratio
    for (let i = 1; i < GEARS.length; i++) {
      expect(GEARS[i].ratio / GEARS[i - 1].ratio).toBeCloseTo(step, 10)
    }
  })

  it('starts in gear 12', () => {
    expect(START_GEAR).toBe(12)
  })
})

describe('virtualSpeed', () => {
  it('uses a 2.105 m wheel', () => {
    const gear = { index: 1, ratio: 2, label: 'x' }
    expect(virtualSpeed(gear, 90)).toBeCloseTo((90 / 60) * 2 * 2.105, 10)
  })
})

describe('gearCommand, power method', () => {
  it('returns the rounded power for the virtual speed', () => {
    const gear = GEARS[START_GEAR - 1]
    expect(gearCommand(gear, 90, rider, 'power')).toEqual({
      kind: 'power',
      watts: Math.round(powerForSpeed(virtualSpeed(gear, 90), rider)),
    })
  })

  it('gives more watts in a higher gear at the same cadence', () => {
    const low = gearCommand(GEARS[5], 90, rider, 'power')
    const high = gearCommand(GEARS[18], 90, rider, 'power')
    expect(low.kind === 'power' && high.kind === 'power' && high.watts > low.watts).toBe(true)
  })

  it('gives 0 W at cadence 0', () => {
    expect(gearCommand(GEARS[10], 0, rider, 'power')).toEqual({ kind: 'power', watts: 0 })
  })

  it('never goes below 0 W', () => {
    const cmd = gearCommand(GEARS[10], -20, rider, 'power')
    expect(cmd).toEqual({ kind: 'power', watts: 0 })
  })

  it('clamps to 1000 W', () => {
    const cmd = gearCommand(GEARS[23], 150, rider, 'power')
    expect(cmd).toEqual({ kind: 'power', watts: 1000 })
  })

  it('treats cadence above 150 as 150', () => {
    expect(gearCommand(GEARS[15], 400, rider, 'power')).toEqual(
      gearCommand(GEARS[15], 150, rider, 'power'),
    )
  })
})

describe('gearCommand, grade method', () => {
  it('maps the gear offset to a grade', () => {
    expect(gearCommand(GEARS[START_GEAR - 1], 90, rider, 'grade', 1)).toEqual({
      kind: 'simulation',
      gradePercent: 0,
      crr: 0.004,
      cw: 0.51,
    })
    expect(gearCommand(GEARS[START_GEAR + 2], 90, rider, 'grade', 0.5)).toMatchObject({
      gradePercent: 1.5,
    })
    expect(gearCommand(GEARS[START_GEAR - 3], 90, rider, 'grade', 0.5)).toMatchObject({
      gradePercent: -1,
    })
  })

  it('clamps the grade to -10..+20 percent', () => {
    expect(gearCommand(GEARS[23], 90, rider, 'grade', 5)).toMatchObject({ gradePercent: 20 })
    expect(gearCommand(GEARS[0], 90, rider, 'grade', 5)).toMatchObject({ gradePercent: -10 })
  })
})
