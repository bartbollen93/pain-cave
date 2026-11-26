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

describe('rideToFit averages', () => {
  it('skips seconds without power in the average power', () => {
    const { ride, samples } = makeRide([])
    const mixed = samples.map((s) => ({ ...s, watts: s.t % 2 === 0 ? 200 : null }))
    expect(decode(rideToFit(ride, mixed)).messages.sessionMesgs![0].avgPower).toBe(200)
  })
})
