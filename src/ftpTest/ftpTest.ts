import type { PowerTotal } from '../metrics/power'
import type { Block, Workout } from '../workout/types'

export const FTP_FACTOR = 0.95
// A 20 minute test block ridden for at least 19 minutes (1140 s) still counts.
export const MIN_TEST_SEC = 1140

export type FtpTestResult =
  | { complete: true; avgW: number; ftpW: number }
  | { complete: false; seconds: number }

// total holds the power of the test block only. Null when the block was never ridden.
export function ftpFromTest(total: PowerTotal): FtpTestResult | null {
  if (total.count === 0) return null
  if (total.count < MIN_TEST_SEC) return { complete: false, seconds: total.count }
  const exact = total.sum / total.count
  return { complete: true, avgW: Math.round(exact), ftpW: Math.round(exact * FTP_FACTOR) }
}

export function isTestBlock(b: Block): boolean {
  return b.kind === 'free' && b.ftpTest === true
}

export function hasFtpTest(workout: Workout): boolean {
  return workout.blocks.some(isTestBlock)
}
