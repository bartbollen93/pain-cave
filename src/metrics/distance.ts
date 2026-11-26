import type { RideSample } from '../storage/rides'

// Total distance is the last sample's distance, as in the .fit export. Average speed divides it by
// moving time (the ride time shown on the summary), so paused time never lowers it.
export function distanceAndSpeed(samples: RideSample[], movingSec: number): { distanceKm: number; avgSpeedKmh: number | null } {
  const distanceM = samples.length ? samples[samples.length - 1].distanceM : 0
  return {
    distanceKm: distanceM / 1000,
    avgSpeedKmh: movingSec > 0 ? (distanceM / movingSec) * 3.6 : null,
  }
}
