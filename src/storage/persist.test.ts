import { afterEach, describe, expect, it, vi } from 'vitest'
import { isStoragePersisted, persistStorage } from './persist'

function stubStorage(storage: Partial<StorageManager> | undefined) {
  vi.stubGlobal('navigator', { ...navigator, storage })
}

afterEach(() => vi.unstubAllGlobals())

describe('persistStorage', () => {
  it('asks for persistent storage when it is not yet granted', async () => {
    const persist = vi.fn(async () => true)
    stubStorage({ persisted: async () => false, persist })
    expect(await persistStorage()).toBe(true)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('does not ask again once it is granted', async () => {
    const persist = vi.fn(async () => true)
    stubStorage({ persisted: async () => true, persist })
    expect(await persistStorage()).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('reports false in a browser without the storage manager or when it throws', async () => {
    stubStorage(undefined)
    expect(await persistStorage()).toBe(false)
    expect(await isStoragePersisted()).toBe(false)
    stubStorage({ persisted: async () => { throw new Error('no') }, persist: async () => true })
    expect(await persistStorage()).toBe(false)
  })
})
