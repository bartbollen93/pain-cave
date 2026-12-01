import type { RideSample } from '../storage/rides'
import { cadenceState, marginState } from './margin'
import { averagePower } from './power'

// How one ridden block went. A block ridden twice (back with Left) gives two scores, one per stretch.
export type BlockScore = {
  block: number
  sec: number
  avgW: number | null
  // Mean ERG target over the seconds that had one; null in a free block or with ERG off.
  targetW: number | null
  // Share of the judged seconds within the power margin, 0 to 100. Null without a target.
  onTargetPct: number | null
  avgHr: number | null
  // Heart rate drift against power (Pa:HR decoupling) in percent; only on long steady blocks with heart rate.
  driftPct: number | null
  // The block's cadence range and the share of judged seconds inside it, 0 to 100. Null without a range.
  cadenceRange: [number, number] | null
  cadenceInRangePct: number | null
}

// ERG needs a few seconds to settle on a new target: those seconds are not judged.
const SETTLE_SEC = 5
// Drift needs a long, steady block. The first minutes are skipped while the heart rate climbs to the new effort.
export const DRIFT_MIN_SEC = 600
const DRIFT_SKIP_SEC = 120
const DRIFT_COVERAGE = 0.8

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

// Efficiency (power per beat) of the first half against the second half; positive when the heart rate drifts up.
export function hrDrift(samples: RideSample[]): number | null {
  if (samples.length < DRIFT_MIN_SEC) return null
  const targets = new Set(samples.map((s) => s.targetW))
  if (targets.size !== 1 || samples[0].targetW === null) return null
  const used = samples.slice(DRIFT_SKIP_SEC)
  const half = Math.floor(used.length / 2)
  const efficiency = (part: RideSample[]) => {
    const both = part.filter((s) => s.watts != null && s.hr != null && s.hr > 0)
    if (both.length < part.length * DRIFT_COVERAGE) return null
    const w = mean(both.map((s) => s.watts as number))
    const h = mean(both.map((s) => s.hr as number))
    return w === null || h === null || h === 0 ? null : w / h
  }
  const first = efficiency(used.slice(0, half))
  const second = efficiency(used.slice(half))
  if (first === null || second === null || first === 0) return null
  return Math.round(((first - second) / first) * 1000) / 10
}

export function blockScore(samples: RideSample[], marginPct: number): BlockScore | null {
  if (samples.length === 0) return null
  const targeted = samples.filter((s) => s.targetW !== null)
  const judged = targeted.slice(Math.min(SETTLE_SEC, Math.max(0, targeted.length - 1)))
  const onTarget = judged.filter((s) => s.watts != null && marginState(s.watts, s.targetW as number, marginPct) === 'in-range').length
  const hr = samples.map((s) => s.hr).filter((h): h is number => h != null && h > 0)
  const avgHr = mean(hr)
  const target = mean(targeted.map((s) => s.targetW as number))
  // Cadence is judged like power: the first seconds go to changing cadence, a very short block keeps its last second.
  const ranged = samples.filter((s) => s.cadenceRange != null)
  const cadenceJudged = ranged.slice(Math.min(SETTLE_SEC, Math.max(0, ranged.length - 1)))
  const inRange = cadenceJudged.filter((s) => {
    const [low, high] = s.cadenceRange as [number, number]
    return cadenceState(s.cadence, low, high) === 'in-range'
  }).length
  return {
    block: samples[0].block ?? 0,
    sec: samples.length,
    avgW: averagePower(samples.map((s) => s.watts)),
    targetW: target === null ? null : Math.round(target),
    onTargetPct: judged.length ? Math.round((onTarget / judged.length) * 100) : null,
    avgHr: avgHr === null ? null : Math.round(avgHr),
    driftPct: hrDrift(samples),
    cadenceRange: ranged[0]?.cadenceRange ?? null,
    cadenceInRangePct: cadenceJudged.length ? Math.round((inRange / cadenceJudged.length) * 100) : null,
  }
}

// Consecutive samples of the same block, in ride order. Samples without a block (free rides, older rides) are left out.
export function blockRuns(samples: RideSample[]): RideSample[][] {
  const runs: RideSample[][] = []
  let run: RideSample[] = []
  for (const s of samples) {
    if (s.block == null) continue
    if (run.length && run[0].block !== s.block) {
      runs.push(run)
      run = []
    }
    run.push(s)
  }
  if (run.length) runs.push(run)
  return runs
}

export function blockScores(samples: RideSample[], marginPct: number): BlockScore[] {
  return blockRuns(samples)
    .map((run) => blockScore(run, marginPct))
    .filter((s): s is BlockScore => s !== null)
}

// The ride's drift: the mean over its long steady blocks, or null when it had none with heart rate.
export function rideDrift(samples: RideSample[]): number | null {
  const drifts = blockRuns(samples)
    .map(hrDrift)
    .filter((d): d is number => d !== null)
  const m = mean(drifts)
  return m === null ? null : Math.round(m * 10) / 10
}
