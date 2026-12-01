import { describe, expect, it } from 'vitest'
import type { RideSample } from '../storage/rides'
import { blockScore, blockScores, hrDrift, rideDrift } from './blockScore'

const s = (t: number, block: number | null, watts: number | null, targetW: number | null, hr: number | null = null): RideSample =>
  ({ t, watts, cadence: 90, hr, speedMs: 8, distanceM: t * 8, targetW, block })

const run = (n: number, block: number, at: (i: number) => Partial<RideSample>) =>
  Array.from({ length: n }, (_, i) => ({ ...s(i, block, 200, 200, 140), ...at(i) }))

describe('blockScore', () => {
  it('averages power and heart rate and judges the seconds after the settle time', () => {
    // 5 settle seconds at 100 W are not judged; of the 10 judged seconds, 8 are within 5 % of 200 W.
    const samples = run(15, 2, (i) => ({ watts: i < 5 ? 100 : i < 13 ? 205 : 150 }))
    const score = blockScore(samples, 5)!
    expect(score.block).toBe(2)
    expect(score.sec).toBe(15)
    expect(score.targetW).toBe(200)
    expect(score.onTargetPct).toBe(80)
    expect(score.avgHr).toBe(140)
    expect(score.avgW).toBe(Math.round((5 * 100 + 8 * 205 + 2 * 150) / 15))
  })

  it('has no target score in a free block', () => {
    const score = blockScore(run(30, 0, () => ({ targetW: null })), 5)!
    expect(score.targetW).toBeNull()
    expect(score.onTargetPct).toBeNull()
  })

  it('counts a second without power as off target', () => {
    const score = blockScore(run(15, 0, (i) => ({ watts: i >= 5 && i < 10 ? null : 200 })), 5)!
    expect(score.onTargetPct).toBe(50)
  })
})

describe('blockScore cadence', () => {
  const range = [105, 110] as [number, number]
  it('scores the share of judged seconds in the cadence range', () => {
    // 5 settle seconds not judged; of the 10 judged, 6 in 105 to 110, 2 near (not in range), 2 without cadence.
    const samples = run(15, 1, (i) => ({ cadenceRange: range, cadence: i < 5 ? 90 : i < 11 ? 108 : i < 13 ? 102 : null }))
    const score = blockScore(samples, 5)!
    expect(score.cadenceRange).toEqual([105, 110])
    expect(score.cadenceInRangePct).toBe(60)
  })

  it('has no cadence score without a range, also for older samples', () => {
    expect(blockScore(run(30, 0, () => ({})), 5)!.cadenceInRangePct).toBeNull()
    expect(blockScore(run(30, 0, () => ({ cadenceRange: null })), 5)!.cadenceRange).toBeNull()
  })

  it('scores cadence with ERG off, where the block has no power target', () => {
    const score = blockScore(run(15, 0, () => ({ targetW: null, cadenceRange: [90, 100], cadence: 95 })), 5)!
    expect(score.onTargetPct).toBeNull()
    expect(score.cadenceInRangePct).toBe(100)
  })

  it('judges a block shorter than the settle time on its last second, like power', () => {
    const score = blockScore(run(3, 0, () => ({ cadenceRange: [90, 100], cadence: 95 })), 5)!
    expect(score.cadenceInRangePct).toBe(100)
  })
})

describe('hrDrift', () => {
  it('is positive when the heart rate climbs at the same power', () => {
    // After the 2 skipped minutes: first half at 140 bpm, second half at 150 bpm.
    const samples = run(720, 0, (i) => ({ hr: i < 120 + 300 ? 140 : 150 }))
    expect(hrDrift(samples)).toBeCloseTo(6.7, 1)
  })

  it('needs a long steady block with heart rate', () => {
    expect(hrDrift(run(599, 0, () => ({})))).toBeNull()
    expect(hrDrift(run(720, 0, (i) => ({ targetW: i < 360 ? 200 : 210 })))).toBeNull()
    expect(hrDrift(run(720, 0, () => ({ hr: null })))).toBeNull()
    expect(hrDrift(run(720, 0, () => ({ targetW: null })))).toBeNull()
  })
})

describe('blockScores and rideDrift', () => {
  it('scores each stretch of a block in ride order and skips samples without a block', () => {
    const samples = [s(0, null, 100, null), ...run(10, 0, () => ({})), ...run(10, 1, () => ({})), ...run(10, 0, () => ({}))]
    expect(blockScores(samples, 5).map((x) => x.block)).toEqual([0, 1, 0])
  })

  it('averages the drift of the long blocks', () => {
    const steady = run(720, 1, () => ({}))
    const drifting = run(720, 3, (i) => ({ hr: i < 420 ? 140 : 150 }))
    expect(rideDrift([...steady, ...run(60, 2, () => ({})), ...drifting])).toBe(3.4)
    expect(rideDrift(run(60, 0, () => ({})))).toBeNull()
  })
})
