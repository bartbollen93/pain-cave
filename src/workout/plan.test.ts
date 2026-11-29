import { describe, expect, it } from 'vitest'
import { parsePlannedRide } from './plan'

const good = {
  ride: {
    planId: 'w7-thu-bike',
    date: '2026-11-26',
    workout: {
      id: 'plan-w7-thu-bike',
      name: 'Tempo 3 x 8',
      description: 'Steady tempo',
      blocks: [
        { kind: 'steady', durationSec: 600, power: 0.636 },
        { kind: 'free', durationSec: 1200, note: 'All out' },
      ],
      totalSec: 1,
    },
  },
}

describe('parsePlannedRide', () => {
  it('reads the session and recounts the total time from the blocks', () => {
    const ride = parsePlannedRide(good)!
    expect(ride.planId).toBe('w7-thu-bike')
    expect(ride.workout.totalSec).toBe(1800)
    expect(ride.workout.blocks[1]).toEqual({ kind: 'free', durationSec: 1200, note: 'All out' })
  })

  it('is null when the plan has no open session', () => {
    expect(parsePlannedRide({ ride: null })).toBeNull()
  })

  it('refuses an answer with a block it cannot ride', () => {
    const bad = (b: unknown) => ({ ride: { ...good.ride, workout: { ...good.ride.workout, blocks: [b] } } })
    expect(parsePlannedRide(bad({ kind: 'steady', durationSec: 60, power: 5 }))).toBeNull()
    expect(parsePlannedRide(bad({ kind: 'steady', durationSec: -1, power: 0.5 }))).toBeNull()
    expect(parsePlannedRide(bad({ kind: 'ramp', durationSec: 60 }))).toBeNull()
    expect(parsePlannedRide({ ride: { ...good.ride, workout: { ...good.ride.workout, blocks: [] } } })).toBeNull()
    expect(parsePlannedRide('nonsense')).toBeNull()
  })
})
