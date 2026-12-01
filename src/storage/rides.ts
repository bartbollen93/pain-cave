import type { SessionState } from '../engine/session'
import type { Position } from '../physics/speed'
import type { PowerTotal } from '../metrics/power'
import type { BestPowers } from '../records/records'
import { getDb } from './db'

export type RideSample = { t: number; watts: number | null; cadence: number | null; hr: number | null; speedMs: number; distanceM: number; targetW: number | null
  // The workout block this second was ridden in. Missing on free rides and on rides saved before it existed.
  block?: number | null
  // The cadence range [low, high] of the block this second was ridden in, in any mode. Absent on older rides.
  cadenceRange?: [number, number] | null }
// mode, gearIndex and position are optional: rides saved before they existed resume with the defaults.
export type Ride = {
  id: string; workoutId: string | null; name: string; startedAt: number; status: 'active' | 'done'
  session: SessionState | null; laps: number[]; durationSec: number
  mode?: 'erg' | 'free'; gearIndex?: number; position?: Position
  // Written at finish so the activity overview needs no samples. Older rides lack them and are computed on demand.
  avgPowerW?: number | null; avgHr?: number | null; distanceM?: number; powerPerMin?: number[]
  // Heart rate drift over the long steady blocks, in percent. Null when the ride had none with heart rate.
  hrDriftPct?: number | null
  // Power of the FTP test block, on rides of a workout that has one. The summary reads the FTP from it.
  ftpTestPower?: PowerTotal
  // Best average power over the record durations, written at finish. Older rides get it when the records are first read.
  bestPowers?: BestPowers
}

export async function createRide(r: Ride): Promise<void> {
  await (await getDb()).put('rides', r)
}
export async function updateRide(r: Ride): Promise<void> {
  await (await getDb()).put('rides', r)
}
/** Merges derived fields into a ride only while it still exists, in one transaction, so a delete in between is never undone. */
export async function patchRideIfExists(id: string, patch: Partial<Ride>): Promise<void> {
  const tx = (await getDb()).transaction('rides', 'readwrite')
  const current = await tx.store.get(id)
  if (current) await tx.store.put({ ...current, ...patch })
  await tx.done
}
export async function appendSamples(rideId: string, samples: RideSample[]): Promise<void> {
  const tx = (await getDb()).transaction('samples', 'readwrite')
  await Promise.all([...samples.map((s) => tx.store.put({ ...s, rideId })), tx.done])
}
export async function getSamples(rideId: string): Promise<RideSample[]> {
  const rows = await (await getDb()).getAllFromIndex('samples', 'rideId', rideId)
  return rows
    .sort((a, b) => a.t - b.t)
    .map(({ rideId: _r, ...s }) => { void _r; return s as RideSample })
}
export async function getRide(id: string): Promise<Ride | null> {
  return (await (await getDb()).get('rides', id)) ?? null
}
// Marks a ride done without touching its samples, so it can still be exported. A missing id is a no-op.
export async function finishRide(id: string): Promise<void> {
  const ride = await getRide(id)
  if (ride && ride.status !== 'done') await updateRide({ ...ride, status: 'done' })
}
export async function activeRide(): Promise<Ride | null> {
  const all = await listRides()
  return all.find((r) => r.status === 'active') ?? null
}
export async function listRides(): Promise<Ride[]> {
  return (await getDb()).getAll('rides')
}
export async function deleteAllRides(): Promise<void> {
  const tx = (await getDb()).transaction(['rides', 'samples'], 'readwrite')
  await Promise.all([tx.objectStore('rides').clear(), tx.objectStore('samples').clear(), tx.done])
}
// Removes a ride and its samples in one transaction.
export async function deleteRide(id: string): Promise<void> {
  const tx = (await getDb()).transaction(['rides', 'samples'], 'readwrite')
  const keys = await tx.objectStore('samples').index('rideId').getAllKeys(id)
  await Promise.all([tx.objectStore('rides').delete(id), ...keys.map((k) => tx.objectStore('samples').delete(k)), tx.done])
}
