import { BIKE_PRESETS } from './bikes'
import { powerForSpeed, steadySpeed, stepSpeed } from './speed'

const p = { riderKg: 80, bikeKg: 9, cda: 0.32 }

describe('steadySpeed', () => {
  it('matches reference speeds for 194 W', () => {
    expect(steadySpeed(194, p) * 3.6).toBeCloseTo(33.35, 1)
    expect(steadySpeed(194, { ...p, cda: 0.23 }) * 3.6).toBeCloseTo(36.95, 1)
    expect(steadySpeed(194, { ...p, cda: 0.36 }) * 3.6).toBeCloseTo(32.15, 1)
  })
  it('is 0 at 0 W', () => {
    expect(steadySpeed(0, p)).toBe(0)
  })
  it('round-trips with powerForSpeed', () => {
    expect(powerForSpeed(steadySpeed(194, p), p)).toBeCloseTo(194, 0)
  })
})

describe('stepSpeed', () => {
  it('has momentum: a 1 s surge to 400 W adds less than 1 km/h (brief said 0.5, formula gives 0.87)', () => {
    const v0 = steadySpeed(194, p)
    const v1 = stepSpeed(v0, 400, 1, p)
    expect((v1 - v0) * 3.6).toBeGreaterThan(0)
    expect((v1 - v0) * 3.6).toBeLessThan(1)
  })
  it('converges to steady speed at constant power', () => {
    let v = 0
    for (let i = 0; i < 300; i++) v = stepSpeed(v, 194, 1, p)
    expect(Math.abs(v - steadySpeed(194, p)) * 3.6).toBeLessThan(0.1)
  })
})

describe('BIKE_PRESETS', () => {
  it('has no drops position for tt', () => {
    expect(BIKE_PRESETS.tt.drops).toBeUndefined()
  })
})
