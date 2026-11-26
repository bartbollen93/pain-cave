import { describe, expect, it } from 'vitest'
import type { RideSample } from '../storage/rides'
import { distanceAndSpeed } from './distance'

const sample = (t: number, distanceM: number): RideSample => ({ t, watts: 200, cadence: 90, hr: 140, speedMs: 8, distanceM, targetW: null })

describe('distanceAndSpeed', () => {
  it('gives 4.8 km and 28.8 km/h for 600 s at a constant 8 m/s', () => {
    const samples = Array.from({ length: 600 }, (_, t) => sample(t, (t + 1) * 8))
    expect(distanceAndSpeed(samples, 600)).toEqual({ distanceKm: 4.8, avgSpeedKmh: 28.8 })
  })

  it('gives zero distance and no speed without samples', () => {
    expect(distanceAndSpeed([], 0)).toEqual({ distanceKm: 0, avgSpeedKmh: null })
  })

  it('gives no speed when the moving time is 0, whatever the samples say', () => {
    expect(distanceAndSpeed([sample(0, 8)], 0)).toEqual({ distanceKm: 0.008, avgSpeedKmh: null })
  })

  it('divides by moving time only, so a pause in the timeline does not lower the speed', () => {
    // 300 s moving, a 120 s pause (no samples, t jumps), 300 s moving again, 8 m/s throughout.
    const before = Array.from({ length: 300 }, (_, t) => sample(t, (t + 1) * 8))
    const after = Array.from({ length: 300 }, (_, i) => sample(420 + i, 2400 + (i + 1) * 8))
    expect(distanceAndSpeed([...before, ...after], 600)).toEqual({ distanceKm: 4.8, avgSpeedKmh: 28.8 })
  })
})
