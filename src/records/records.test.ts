import { beforeEach, describe, expect, it } from 'vitest'
import { resetDb } from '../storage/db'
import { appendSamples, createRide, getRide, type Ride, type RideSample } from '../storage/rides'
import { bestPowers, loadPersonalRecords, personalRecords, recordLabel } from './records'

const sample = (t: number, watts: number | null): RideSample => ({ t, watts, cadence: 90, hr: null, speedMs: 8, distanceM: t * 8, targetW: null })
const seconds = (watts: (number | null)[]) => watts.map((w, i) => sample(i, w))
const ride = (id: string, startedAt: number, bests: Ride['bestPowers'], extra: Partial<Ride> = {}): Ride => ({
  id, workoutId: null, name: `Ride ${id}`, startedAt, status: 'done', session: null, laps: [], durationSec: 60, bestPowers: bests, ...extra,
})

describe('bestPowers', () => {
  it('takes the best rolling average for each duration the ride is long enough for', () => {
    const watts = [...Array(55).fill(100), 400, 400, 400, 400, 400, ...Array(10).fill(100)]
    expect(bestPowers(seconds(watts))).toEqual({ 5: 400, 60: 125 })
  })

  it('counts seconds without power as 0 W', () => {
    expect(bestPowers(seconds([300, null, 300, 300, 300]))).toEqual({ 5: 240 })
  })

  it('is empty for a ride shorter than 5 seconds', () => {
    expect(bestPowers(seconds([500, 500]))).toEqual({})
  })
})

describe('personalRecords', () => {
  it('keeps the best of every duration with the ride that set it, the earlier ride on a tie', () => {
    const records = personalRecords([
      ride('a', 1, { 5: 500, 60: 300 }),
      ride('b', 2, { 5: 520, 60: 300, 300: 260 }),
      ride('c', 3, { 5: 900 }, { status: 'active' }),
    ])
    expect(records).toEqual([
      { sec: 5, watts: 520, rideId: 'b', rideName: 'Ride b', startedAt: 2 },
      { sec: 60, watts: 300, rideId: 'a', rideName: 'Ride a', startedAt: 1 },
      { sec: 300, watts: 260, rideId: 'b', rideName: 'Ride b', startedAt: 2 },
    ])
  })

  it('labels the durations', () => {
    expect([5, 60, 300, 1200].map(recordLabel)).toEqual(['5 s', '1 min', '5 min', '20 min'])
  })
})

describe('loadPersonalRecords', () => {
  beforeEach(async () => { await resetDb() })

  it('works out and stores the best powers of rides saved before records existed', async () => {
    await createRide(ride('old', 1, undefined))
    await appendSamples('old', seconds([200, 200, 200, 200, 200, 200]))
    expect(await loadPersonalRecords()).toEqual([{ sec: 5, watts: 200, rideId: 'old', rideName: 'Ride old', startedAt: 1 }])
    expect((await getRide('old'))?.bestPowers).toEqual({ 5: 200 })
  })
})
