import { describe, expect, it } from 'vitest'
import type { Ride } from '../storage/rides'
import { weekLine, weekTotals } from './week'

const ride = (startedAt: Date, extra: Partial<Ride> = {}): Ride => ({
  id: String(startedAt.getTime()), workoutId: null, name: 'r', startedAt: startedAt.getTime(), status: 'done', session: null, laps: [],
  durationSec: 1800, distanceM: 15_000, ...extra,
})
// Friday 27 November 2026; the week started on Monday 23 November at 00:00.
const now = new Date(2026, 10, 27, 15)

describe('weekTotals', () => {
  it('adds up the finished rides since Monday 00:00', () => {
    const rides = [
      ride(new Date(2026, 10, 23, 0, 0)),
      ride(new Date(2026, 10, 26, 19), { durationSec: 3600, distanceM: 30_500 }),
      ride(new Date(2026, 10, 22, 23, 59)),
      ride(new Date(2026, 10, 27, 14), { status: 'active' }),
      ride(new Date(2026, 10, 25, 7), { distanceM: undefined }),
    ]
    expect(weekTotals(rides, now)).toEqual({ rides: 3, sec: 7200, distanceM: 45_500 })
  })

  it('counts Sunday evening in the week that started the Monday before', () => {
    const sunday = new Date(2026, 10, 29, 21)
    expect(weekTotals([ride(new Date(2026, 10, 23, 8))], sunday).rides).toBe(1)
  })
})

describe('weekLine', () => {
  it('reads as a short sentence', () => {
    expect(weekLine({ rides: 0, sec: 0, distanceM: 0 })).toBe('No rides yet this week')
    expect(weekLine({ rides: 1, sec: 2700, distanceM: 18_240 })).toBe('This week: 1 ride, 45 min, 18.2 km')
    expect(weekLine({ rides: 3, sec: 8100, distanceM: 64_000 })).toBe('This week: 3 rides, 2 h 15 min, 64.0 km')
    expect(weekLine({ rides: 2, sec: 7200, distanceM: 50_000 })).toBe('This week: 2 rides, 2 h, 50.0 km')
    expect(weekLine({ rides: 1, sec: 3599, distanceM: 0 })).toBe('This week: 1 ride, 1 h, 0.0 km')
  })
})
