import { getSamples, listRides, patchRideIfExists, type Ride, type RideSample } from '../storage/rides'

// The durations a personal record is kept for, in seconds.
export const RECORD_SECONDS = [5, 60, 300, 1200] as const

// The best average power of a ride over each record duration it was long enough for, in W.
export type BestPowers = { [sec: number]: number }

export type PersonalRecord = { sec: number; watts: number; rideId: string; rideName: string; startedAt: number }

export function recordLabel(sec: number): string {
  return sec < 60 ? `${sec} s` : `${sec / 60} min`
}

// A rolling sum over the per-second samples; seconds without power count as 0 W, like the averages elsewhere.
export function bestPowers(samples: RideSample[]): BestPowers {
  const watts = samples.map((s) => s.watts ?? 0)
  const best: BestPowers = {}
  for (const sec of RECORD_SECONDS) {
    if (watts.length < sec) continue
    let sum = 0
    let max = 0
    for (let i = 0; i < watts.length; i++) {
      sum += watts[i]
      if (i >= sec) sum -= watts[i - sec]
      if (i >= sec - 1) max = Math.max(max, sum)
    }
    best[sec] = Math.round(max / sec)
  }
  return best
}

// The best finished ride for every duration. On a tie the earlier ride keeps the record.
export function personalRecords(rides: Ride[]): PersonalRecord[] {
  const done = rides.filter((r) => r.status === 'done' && r.bestPowers).sort((a, b) => a.startedAt - b.startedAt)
  const records: PersonalRecord[] = []
  for (const sec of RECORD_SECONDS) {
    let best: PersonalRecord | null = null
    for (const r of done) {
      const watts = r.bestPowers![sec]
      if (watts != null && watts > 0 && (!best || watts > best.watts)) best = { sec, watts, rideId: r.id, rideName: r.name, startedAt: r.startedAt }
    }
    if (best) records.push(best)
  }
  return records
}

// Rides saved before records existed get their best powers worked out once and stored, like the overview statistics.
export async function loadPersonalRecords(): Promise<PersonalRecord[]> {
  const rides = await listRides()
  const filled = await Promise.all(rides.map(async (r) => {
    if (r.status !== 'done' || r.bestPowers) return r
    const best = bestPowers(await getSamples(r.id))
    await patchRideIfExists(r.id, { bestPowers: best })
    return { ...r, bestPowers: best }
  }))
  return personalRecords(filled)
}
