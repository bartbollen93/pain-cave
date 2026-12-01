import { rollingAverage, normalizedPower, averagePower, addPower, powerTotalAverage, EMPTY_POWER, type Sample } from './power'
import { hrZoneFill, hrZoneUppers, hrZone, powerZone } from './zones'
import { marginState } from './margin'

describe('rollingAverage', () => {
  const samples: Sample[] = []
  for (let i = 0; i < 40; i++) samples.push({ t: i * 250, watts: i < 20 ? 100 : 200 })
  it('uses only samples inside the window', () => {
    // now = 10000 ms, 3 s window: t > 7000, samples 29..39 (t 7250..9750), all 200
    expect(rollingAverage(samples, 10000, 3)).toBe(200)
  })
  it('excludes the sample exactly on the window edge', () => {
    const s = [{ t: 7000, watts: 1000 }, { t: 8000, watts: 100 }]
    expect(rollingAverage(s, 10000, 3)).toBe(100)
  })
  it('returns null with no samples in the window', () => {
    expect(rollingAverage(samples, 100000, 3)).toBeNull()
    expect(rollingAverage([], 0, 1)).toBeNull()
  })
})

describe('normalizedPower', () => {
  it('is constant for constant power', () => {
    expect(normalizedPower(Array(600).fill(200))).toBeCloseTo(200, 6)
  })
  it('is null under 30 s', () => {
    expect(normalizedPower(Array(29).fill(200))).toBeNull()
  })
})

describe('hr zones', () => {
  it('derives uppers from max HR', () => {
    expect(hrZoneUppers({ kind: 'max', maxHr: 192 })).toEqual([114, 134, 153, 172])
  })
  it('derives uppers from LTHR', () => {
    expect(hrZoneUppers({ kind: 'threshold', lthr: 170 })).toEqual([136, 151, 158, 168])
  })
  it('passes custom uppers through', () => {
    expect(hrZoneUppers({ kind: 'custom', upper: [1, 2, 3, 4] })).toEqual([1, 2, 3, 4])
  })
  it('maps bpm to zones', () => {
    const u = hrZoneUppers({ kind: 'max', maxHr: 192 })
    expect(hrZone(148, u)).toBe(3)
    expect(hrZone(115, u)).toBe(2)
    expect(hrZone(173, u)).toBe(5)
    expect(hrZone(114, u)).toBe(1)
  })
})

describe('powerZone', () => {
  it('maps fraction of FTP', () => {
    expect(powerZone(140 / 236)).toBe(2)
    expect(powerZone(191 / 236)).toBe(3)
    expect(powerZone(1.1)).toBe(5)
    expect(powerZone(0.55)).toBe(1)
    expect(powerZone(1.05)).toBe(4)
  })
})

describe('marginState', () => {
  it('classifies against the target band', () => {
    expect(marginState(194, 192, 5)).toBe('in-range')
    expect(marginState(183, 192, 5)).toBe('in-range')
    expect(marginState(182, 192, 5)).toBe('near')
    expect(marginState(175, 192, 5)).toBe('near')
    expect(marginState(170, 192, 5)).toBe('out')
  })
})

describe('averagePower', () => {
  it('skips seconds without power and rounds', () => {
    expect(averagePower([100, null, 201, undefined])).toBe(151)
  })
  it('is null when no second has power', () => {
    expect(averagePower([])).toBeNull()
    expect(averagePower([null, null])).toBeNull()
  })
  it('gives the same result added second by second', () => {
    const total = [100, null, 201].reduce(addPower, EMPTY_POWER)
    expect(total).toEqual({ sum: 301, count: 2 })
    expect(powerTotalAverage(total)).toBe(151)
  })
})

describe('hrZoneFill', () => {
  // Max 192: Z1 to 114, Z2 115 to 134, Z3 135 to 153, Z4 154 to 172, Z5 above.
  const u = hrZoneUppers({ kind: 'max', maxHr: 192 })
  it('is 1 at the top of a zone and starts low again in the next', () => {
    expect(hrZoneFill(134, u)).toBe(1)
    expect(hrZoneFill(135, u)).toBeCloseTo(1 / 19)
    expect(hrZoneFill(144, u)).toBeCloseTo(10 / 19)
    expect(hrZoneFill(153, u)).toBe(1)
  })
  it('gives the open ends the width of the zone next to them', () => {
    expect(hrZoneFill(104, u)).toBeCloseTo(0.5) // Z1 spans 94 to 114, like Z2
    expect(hrZoneFill(181, u)).toBeCloseTo(9 / 19) // Z5 spans 172 to 191, like Z4
  })
  it('stays between 0 and 1 beyond the open ends', () => {
    expect(hrZoneFill(60, u)).toBe(0)
    expect(hrZoneFill(210, u)).toBe(1)
  })
})
