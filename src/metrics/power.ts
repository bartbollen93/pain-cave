export type Sample = { t: number; watts: number } // t in ms

export function rollingAverage(samples: Sample[], now: number, windowSec: 1 | 3 | 10): number | null {
  const from = now - windowSec * 1000
  let sum = 0
  let n = 0
  for (const s of samples) {
    if (s.t > from && s.t <= now) {
      sum += s.watts
      n++
    }
  }
  return n === 0 ? null : sum / n
}

// Average power has one rule everywhere (ride screen, summary, .fit): a second without power is
// skipped, not counted as 0 W. PowerTotal lets the ride screen add it up second by second.
export type PowerTotal = { sum: number; count: number }
export const EMPTY_POWER: PowerTotal = { sum: 0, count: 0 }

export function addPower(total: PowerTotal, watts: number | null | undefined): PowerTotal {
  return watts == null ? total : { sum: total.sum + watts, count: total.count + 1 }
}

export function powerTotalAverage(total: PowerTotal): number | null {
  return total.count === 0 ? null : Math.round(total.sum / total.count)
}

export function averagePower(watts: readonly (number | null | undefined)[]): number | null {
  return powerTotalAverage(watts.reduce(addPower, EMPTY_POWER))
}

const NP_WINDOW = 30

export function normalizedPower(perSecondWatts: number[]): number | null {
  if (perSecondWatts.length < NP_WINDOW) return null
  let windowSum = 0
  let fourth = 0
  let count = 0
  for (let i = 0; i < perSecondWatts.length; i++) {
    windowSum += perSecondWatts[i]
    if (i >= NP_WINDOW) windowSum -= perSecondWatts[i - NP_WINDOW]
    if (i >= NP_WINDOW - 1) {
      fourth += (windowSum / NP_WINDOW) ** 4
      count++
    }
  }
  return (fourth / count) ** 0.25
}
