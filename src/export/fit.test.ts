import { Decoder, Stream } from '@garmin/fitsdk'
import { describe, expect, it } from 'vitest'
import type { Ride, RideSample } from '../storage/rides'
import { rideToFit } from './fit'

function makeRide(laps: number[], withHr = true): { ride: Ride; samples: RideSample[] } {
  const samples: RideSample[] = Array.from({ length: 600 }, (_, t) => ({
    t,
    watts: 150 + (t % 10),
    cadence: 90,
    hr: withHr ? 120 + (t % 5) : null,
    speedMs: 8,
    distanceM: t * 8,
    targetW: 150,
  }))
  const ride: Ride = { id: 'r1', workoutId: 'w1', name: 'Test', startedAt: Date.UTC(2026, 10, 26, 8, 0, 0), status: 'done', session: null, laps, durationSec: 600 }
  return { ride, samples }
}

function decode(bytes: Uint8Array) {
  const d = new Decoder(Stream.fromByteArray(Array.from(bytes)))
  return { isFit: d.isFIT(), ...d.read() }
}

describe('rideToFit', () => {
  it('encodes a decodable activity with records, laps and a session', () => {
    const { ride, samples } = makeRide([300])
    const { isFit, messages, errors } = decode(rideToFit(ride, samples))
    expect(isFit).toBe(true)
    expect(errors).toEqual([])
    expect(messages.recordMesgs).toHaveLength(600)
    expect(messages.recordMesgs![0].power).toBe(150)
    expect(messages.recordMesgs![0].heartRate).toBe(120)
    expect(messages.sessionMesgs![0].sport).toBe('cycling')
    expect(messages.sessionMesgs![0].subSport).toBe('indoorCycling')
    expect(messages.sessionMesgs![0].totalDistance).toBeCloseTo(599 * 8, 0)
    expect(messages.lapMesgs).toHaveLength(2)
    expect(messages.fileIdMesgs![0].type).toBe('activity')
    expect(messages.activityMesgs).toHaveLength(1)
  })

  it('names the activity after the ride and labels it Indoor fietsen', () => {
    const { ride, samples } = makeRide([])
    const { errors, messages } = decode(rideToFit({ ...ride, name: 'Sweet Spot 2x20' }, samples))
    expect(errors).toEqual([])
    expect(messages.workoutMesgs![0].wktName).toBe('Sweet Spot 2x20')
    expect(messages.sportMesgs![0]).toMatchObject({ sport: 'cycling', subSport: 'indoorCycling', name: 'Indoor fietsen' })
    expect(messages.sessionMesgs![0].sportProfileName).toBe('Indoor fietsen')
  })

  it('writes one lap when there are no lap marks', () => {
    const { ride, samples } = makeRide([])
    expect(decode(rideToFit(ride, samples)).messages.lapMesgs).toHaveLength(1)
  })

  it('omits heartRate when the ride has none', () => {
    const { ride, samples } = makeRide([], false)
    const { errors, messages } = decode(rideToFit(ride, samples))
    expect(errors).toEqual([])
    expect('heartRate' in messages.recordMesgs![0]).toBe(false)
    expect('avgHeartRate' in messages.sessionMesgs![0]).toBe(false)
  })
})

// Blocks of 60, 30, 30 and 180 s, like the start of a workout.
function withBlocks(samples: RideSample[]): RideSample[] {
  return samples.map((s) => ({ ...s, block: s.t < 60 ? 0 : s.t < 90 ? 1 : s.t < 120 ? 2 : s.t < 300 ? 3 : 4 }))
}

describe('rideToFit laps from workout blocks', () => {
  it('starts a lap at every block change, so Strava shows the blocks', () => {
    const { ride, samples } = makeRide([])
    const { messages } = decode(rideToFit(ride, withBlocks(samples)))
    expect(messages.lapMesgs!.map((l) => l.totalElapsedTime)).toEqual([60, 30, 30, 180, 300])
    expect(messages.lapMesgs!.map((l) => l.lapTrigger)).toEqual(['time', 'time', 'time', 'time', 'sessionEnd'])
    expect(messages.sessionMesgs![0].numLaps).toBe(5)
  })

  it('gives each block lap its own averages and distance', () => {
    const { ride, samples } = makeRide([])
    const lap = decode(rideToFit(ride, withBlocks(samples))).messages.lapMesgs![1]
    expect(lap.startTime).toEqual(new Date(ride.startedAt + 60_000))
    expect(lap.totalDistance).toBeCloseTo(29 * 8, 0)
    expect(lap.avgPower).toBe(155)
  })

  it('splits a block where the rider pressed lap, without doubling a mark on a block change', () => {
    const { ride, samples } = makeRide([60, 200])
    const { messages } = decode(rideToFit(ride, withBlocks(samples)))
    expect(messages.lapMesgs!.map((l) => l.totalElapsedTime)).toEqual([60, 30, 30, 80, 100, 300])
    expect(messages.lapMesgs!.map((l) => l.lapTrigger)).toEqual(['manual', 'time', 'time', 'manual', 'time', 'sessionEnd'])
  })

  it('ends a lap where the workout ends and the ride goes on without a block', () => {
    const { ride, samples } = makeRide([])
    const ended = samples.map((s) => ({ ...s, block: s.t < 400 ? 0 : null }))
    expect(decode(rideToFit(ride, ended)).messages.lapMesgs!.map((l) => l.totalElapsedTime)).toEqual([400, 200])
  })

  it('writes one lap for a ride without blocks', () => {
    const { ride, samples } = makeRide([])
    const free = samples.map((s) => ({ ...s, block: null }))
    expect(decode(rideToFit(ride, free)).messages.lapMesgs).toHaveLength(1)
  })
})

describe('rideToFit averages', () => {
  it('skips seconds without power in the average power', () => {
    const { ride, samples } = makeRide([])
    const mixed = samples.map((s) => ({ ...s, watts: s.t % 2 === 0 ? 200 : null }))
    expect(decode(rideToFit(ride, mixed)).messages.sessionMesgs![0].avgPower).toBe(200)
  })
})
