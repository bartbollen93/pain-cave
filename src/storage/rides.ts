import type { SessionState } from '../engine/session'
import type { Position } from '../physics/speed'
import { getDb } from './db'

export type RideSample = { t: number; watts: number | null; cadence: number | null; hr: number | null; speedMs: number; distanceM: number; targetW: number | null }
// mode, gearIndex and position are optional: rides saved before they existed resume with the defaults.
export type Ride = {
  id: string; workoutId: string | null; name: string; startedAt: number; status: 'active' | 'done'
  session: SessionState | null; laps: number[]; durationSec: number
  mode?: 'erg' | 'free'; gearIndex?: number; position?: Position
}

export async function createRide(r: Ride): Promise<void> {
  await (await getDb()).put('rides', r)
}
export async function updateRide(r: Ride): Promise<void> {
  await (await getDb()).put('rides', r)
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
