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
