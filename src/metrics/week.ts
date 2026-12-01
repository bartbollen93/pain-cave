import type { Ride } from '../storage/rides'

export type WeekTotals = { rides: number; sec: number; distanceM: number }

// Monday 00:00 of the week `now` falls in, local time.
function weekStart(now: Date): number {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

// The finished rides of this week. A ride saved before distance was stored counts as 0 km.
export function weekTotals(rides: Ride[], now: Date): WeekTotals {
  const from = weekStart(now)
  const week = rides.filter((r) => r.status === 'done' && r.startedAt >= from)
  return {
    rides: week.length,
    sec: week.reduce((a, r) => a + r.durationSec, 0),
    distanceM: week.reduce((a, r) => a + (r.distanceM ?? 0), 0),
  }
}

// Ride time of a week: "45 min", "2 h", "1 h 5 min".
export function weekTime(sec: number): string {
  const total = Math.round(sec / 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

export function weekLine(t: WeekTotals): string {
  if (t.rides === 0) return 'No rides yet this week'
  return `This week: ${t.rides} ${t.rides === 1 ? 'ride' : 'rides'}, ${weekTime(t.sec)}, ${(t.distanceM / 1000).toFixed(1)} km`
}
