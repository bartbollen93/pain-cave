import { beforeEach, describe, expect, it } from 'vitest'
import { resetDb } from './db'
import { DEFAULT_SETTINGS, loadSettings, mergeSettings, saveSettings } from './settings'
import { deleteWorkout, listWorkouts, saveWorkout } from './workouts'
import {
  activeRide, appendSamples, createRide, deleteAllRides, finishRide, getRide, getSamples, listRides, updateRide,
  type Ride, type RideSample,
} from './rides'
import { exportBackup, importBackup } from './backup'
import type { Workout } from '../workout/types'

beforeEach(async () => {
  await resetDb()
})

const sample = (t: number): RideSample => ({ t, watts: 200, cadence: 90, hr: 140, speedMs: 10, distanceM: t * 10, targetW: null })
const ride = (id: string, status: Ride['status'] = 'done'): Ride => ({
  id, workoutId: null, name: id, startedAt: 1000, status, session: null, laps: [], durationSec: 0,
})

describe('settings', () => {
  it('returns defaults when nothing is saved', async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.cda).toEqual({ hoods: 0.32, drops: 0.29, aero: 0.26 })
    expect(DEFAULT_SETTINGS.shortcuts.togglePause).toEqual({ key: ' ' })
  })
  it('round trips', async () => {
    const s = { ...DEFAULT_SETTINGS, ftp: 250 }
    await saveSettings(s)
    expect(await loadSettings()).toEqual(s)
  })
  it('merges a saved object missing newer keys with defaults', async () => {
    const { startGear: _g, ...old } = { ...DEFAULT_SETTINGS, ftp: 300 }
    void _g
    await saveSettings(old as never)
    const s = await loadSettings()
    expect(s.ftp).toBe(300)
    expect(s.startGear).toBe(12)
  })
})

describe('cursor settings', () => {
  it('hides the pointer after 5 seconds by default', () => {
    expect(mergeSettings(undefined)).toMatchObject({ hideCursor: true, hideCursorSec: 5 })
  })
  it('falls back to 5 seconds for a value out of range or not a whole number', () => {
    for (const bad of [0, 1, 61, 500, 2.5, '7', null]) {
      expect(mergeSettings({ hideCursorSec: bad as never }).hideCursorSec).toBe(5)
    }
  })
  it('keeps a valid number of seconds', () => {
    expect(mergeSettings({ hideCursorSec: 12 }).hideCursorSec).toBe(12)
    expect(mergeSettings({ hideCursorSec: 2 }).hideCursorSec).toBe(2)
    expect(mergeSettings({ hideCursorSec: 60 }).hideCursorSec).toBe(60)
  })
  it('keeps the pointer switched off', () => {
    expect(mergeSettings({ hideCursor: false }).hideCursor).toBe(false)
  })
})

describe('ERG assist settings', () => {
  it('eases in after a pause by default', () => {
    expect(mergeSettings(undefined).softStart).toBe(true)
    expect(mergeSettings({ softStart: false }).softStart).toBe(false)
  })
  it('eases off at low cadence by default', () => {
    expect(mergeSettings(undefined).ergBailout).toBe(true)
  })
  it('pauses on its own by default', () => {
    expect(mergeSettings(undefined).autoPause).toBe(true)
  })
})

describe('workouts', () => {
  it('saves, lists and deletes', async () => {
    const w = { id: 'w1', name: 'A' } as unknown as Workout
    await saveWorkout(w)
    expect(await listWorkouts()).toEqual([w])
    await deleteWorkout('w1')
    expect(await listWorkouts()).toEqual([])
  })
})

describe('rides', () => {
  it('returns appended samples in order', async () => {
    await createRide(ride('r1'))
    await appendSamples('r1', [sample(0), sample(1)])
    await appendSamples('r1', [sample(2)])
    await appendSamples('r1', [sample(3), sample(4)])
    expect((await getSamples('r1')).map((s) => s.t)).toEqual([0, 1, 2, 3, 4])
  })
  it('finds the active ride', async () => {
    await createRide(ride('a', 'done'))
    await createRide(ride('b', 'active'))
    expect((await activeRide())?.id).toBe('b')
    await updateRide(ride('b', 'done'))
    expect(await activeRide()).toBeNull()
  })
  it('finishes a ride and keeps its samples', async () => {
    await createRide(ride('b', 'active'))
    await appendSamples('b', [sample(0)])
    await finishRide('b')
    expect((await getRide('b'))?.status).toBe('done')
    expect(await getSamples('b')).toHaveLength(1)
    await expect(finishRide('missing')).resolves.toBeUndefined()
  })
})

describe('backup', () => {
  it('restores rides and samples', async () => {
    await createRide(ride('r1'))
    await appendSamples('r1', [sample(0), sample(1)])
    const json = await exportBackup()
    expect(JSON.parse(json).version).toBe(1)
    await deleteAllRides()
    expect(await listRides()).toEqual([])
    await importBackup(json)
    expect((await listRides()).map((r) => r.id)).toEqual(['r1'])
    expect(await getSamples('r1')).toHaveLength(2)
  })
  it('rejects a malformed backup and keeps existing data', async () => {
    await createRide(ride('r1'))
    await appendSamples('r1', [sample(0)])
    const bad = JSON.stringify({ version: 1, workouts: [], rides: [{ name: 'no id' }], samples: [] })
    await expect(importBackup(bad)).rejects.toThrow()
    expect((await listRides()).map((r) => r.id)).toEqual(['r1'])
    expect(await getSamples('r1')).toHaveLength(1)
  })
  it('keeps the rider welcomed and named when the backup is from before profiles', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, name: 'Sam', welcomed: true })
    const { name: _n, welcomed: _w, ...old } = { ...DEFAULT_SETTINGS, ftp: 250 }
    await importBackup(JSON.stringify({ version: 1, settings: old, workouts: [], rides: [], samples: [] }))
    expect(await loadSettings()).toMatchObject({ ftp: 250, name: 'Sam', welcomed: true })
  })

  it('takes the name and welcome from a backup that has them', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, name: 'Sam', welcomed: true })
    await importBackup(JSON.stringify({ version: 1, settings: { ...DEFAULT_SETTINGS, name: 'Alex', welcomed: true }, workouts: [], rides: [], samples: [] }))
    expect((await loadSettings()).name).toBe('Alex')
  })

  it('throws on wrong version', async () => {
    await expect(importBackup('{"version":2}')).rejects.toThrow()
  })
})
