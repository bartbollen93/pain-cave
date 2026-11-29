import type { RideSample } from '../storage/rides'
import { rideDrift } from './blockScore'
import { averagePower } from './power'

export type RideStats = { avgPowerW: number | null; avgHr: number | null; distanceM: number; powerPerMin: number[]; hrDriftPct: number | null }

const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)

// Mean power of each whole or partial minute of moving time, for a sparkline. Seconds without power count as 0 W.
export function powerPerMinute(samples: RideSample[]): number[] {
  const bins: number[][] = []
  for (const s of samples) (bins[Math.floor(s.t / 60)] ??= []).push(s.watts ?? 0)
  return Array.from(bins, (b) => (b ? Math.round(b.reduce((x, y) => x + y, 0) / b.length) : 0))
}

// At most `max` bars, each the mean of neighbouring minutes, so a whole ride fits a small sparkline.
export function downsample(values: number[], max: number): number[] {
  if (values.length <= max) return values
  return Array.from({ length: max }, (_, i) => {
    const from = Math.floor((i * values.length) / max)
    const to = Math.max(from + 1, Math.floor(((i + 1) * values.length) / max))
    const part = values.slice(from, to)
    return Math.round(part.reduce((a, b) => a + b, 0) / part.length)
  })
}

// What the activity overview shows per ride. The controller computes it once at finish and caches it on the Ride.
export function rideStats(samples: RideSample[]): RideStats {
  return {
    avgPowerW: averagePower(samples.map((s) => s.watts)),
    avgHr: mean(samples.map((s) => s.hr).filter((h): h is number => h != null)),
    distanceM: samples.length ? samples[samples.length - 1].distanceM : 0,
    powerPerMin: powerPerMinute(samples),
    hrDriftPct: rideDrift(samples),
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

// h:mm:ss from an hour on, m:ss below it.
export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatDay(ms: number): string {
  const d = new Date(ms)
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
}
export function formatDateTime(ms: number): string {
  const d = new Date(ms)
  return `${formatDay(ms)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
