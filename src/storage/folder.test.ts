import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ride, RideSample } from './rides'

// A directory handle holds functions, which IndexedDB in the tests cannot clone, so the settings store is a Map here.
const store = new Map<string, unknown>()
vi.mock('./db', () => ({
  getDb: async () => ({
    get: async (_s: string, k: string) => store.get(k),
    put: async (_s: string, v: unknown, k: string) => { store.set(k, v) },
    delete: async (_s: string, k: string) => { store.delete(k) },
  }),
}))
vi.mock('./backup', () => ({ exportBackup: async () => '{"version":1}', backupFileName: () => 'trainer-backup-2026-12-02.json' }))

const { chooseFolder, folderAccess, folderSupported, forgetFolder, getFolder, saveRideToFolder } = await import('./folder')

type Written = Record<string, Blob>
function fakeFolder(name: string, permission: PermissionState = 'granted', grant: PermissionState = 'granted') {
  const written: Written = {}
  const handle = {
    name,
    queryPermission: vi.fn(async () => permission),
    requestPermission: vi.fn(async () => grant),
    getFileHandle: vi.fn(async (file: string) => ({
      createWritable: async () => {
        let data: Blob | null = null
        return { write: async (d: Blob) => { data = d }, close: async () => { written[file] = data! }, abort: async () => {} }
      },
    })),
  }
  return { handle, written }
}

const ride: Ride = { id: 'r1', workoutId: null, name: 'Over/Unders', startedAt: new Date(2026, 11, 2, 7, 0).getTime(), status: 'done', session: null, laps: [], durationSec: 2 }
const samples: RideSample[] = [0, 1].map((t) => ({ t, watts: 200, cadence: 90, hr: 140, speedMs: 8, distanceM: t * 8, targetW: null }))

beforeEach(() => store.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('folder', () => {
  it('is supported only where the browser has the folder picker', () => {
    expect(folderSupported()).toBe(false)
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    expect(folderSupported()).toBe(true)
  })

  it('keeps the chosen folder and forgets it again', async () => {
    const { handle } = fakeFolder('pain-cave')
    const pick = vi.fn(async () => handle)
    vi.stubGlobal('showDirectoryPicker', pick)
    expect(await chooseFolder()).toBe(handle)
    expect(pick).toHaveBeenCalledWith(expect.objectContaining({ mode: 'readwrite' }))
    expect(await getFolder()).toBe(handle)
    await forgetFolder()
    expect(await getFolder()).toBeNull()
  })

  it('keeps nothing when the picker is cancelled', async () => {
    vi.stubGlobal('showDirectoryPicker', vi.fn(async () => { throw new DOMException('cancelled', 'AbortError') }))
    expect(await chooseFolder()).toBeNull()
    expect(await getFolder()).toBeNull()
  })

  it('asks for permission only when told to', async () => {
    const { handle } = fakeFolder('pain-cave', 'prompt')
    expect(await folderAccess(handle as never, false)).toBe(false)
    expect(handle.requestPermission).not.toHaveBeenCalled()
    expect(await folderAccess(handle as never, true)).toBe(true)
  })
})

describe('saveRideToFolder', () => {
  it('does nothing without a folder', async () => {
    expect(await saveRideToFolder(ride, samples)).toEqual({ status: 'none' })
  })

  it('writes the .fit and the backup, with a slash in the name made safe', async () => {
    const { handle, written } = fakeFolder('pain-cave')
    store.set('folder', handle)
    const result = await saveRideToFolder(ride, samples)
    expect(result).toEqual({ status: 'saved', folder: 'pain-cave', files: ['2026-12-02-Over-Unders.fit', 'trainer-backup-2026-12-02.json'] })
    expect(written['2026-12-02-Over-Unders.fit'].size).toBeGreaterThan(0)
    expect(await written['trainer-backup-2026-12-02.json'].text()).toBe('{"version":1}')
  })

  it('reports that it needs access instead of prompting outside a click', async () => {
    const { handle, written } = fakeFolder('pain-cave', 'prompt')
    store.set('folder', handle)
    expect(await saveRideToFolder(ride, samples)).toEqual({ status: 'needs-access', folder: 'pain-cave' })
    expect(Object.keys(written)).toEqual([])
    expect((await saveRideToFolder(ride, samples, true)).status).toBe('saved')
  })

  it('reports a folder that was moved or deleted', async () => {
    const { handle } = fakeFolder('pain-cave')
    handle.getFileHandle.mockRejectedValue(new DOMException('gone', 'NotFoundError'))
    store.set('folder', handle)
    expect(await saveRideToFolder(ride, samples)).toEqual({ status: 'failed', folder: 'pain-cave', error: 'the folder is gone' })
  })
})
