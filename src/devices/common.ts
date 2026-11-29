import type { ConnectionState } from './types'

export function createEmitter<T extends unknown[]>() {
  const subs = new Set<(...args: T) => void>()
  return {
    on(cb: (...args: T) => void): () => void {
      subs.add(cb)
      return () => {
        subs.delete(cb)
      }
    },
    emit(...args: T): void {
      for (const cb of [...subs]) cb(...args)
    },
  }
}

// Holds the connection state and only emits real changes; new subscribers get the current state.
export function createStateHolder(initial: ConnectionState) {
  let state = initial
  const em = createEmitter<[ConnectionState]>()
  return {
    get: () => state,
    set(next: ConnectionState) {
      if (next === state) return
      state = next
      em.emit(next)
    },
    on(cb: (s: ConnectionState) => void): () => void {
      cb(state)
      return em.on(cb)
    },
  }
}

export function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    p.then(
      v => {
        clearTimeout(timer)
        resolve(v)
      },
      (e: unknown) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

const REMEMBERED_CONNECT_MS = 3000
// Without a rider waiting on the picker, a reconnect after a page load can give the device a little longer.
export const AUTO_RECONNECT_MS = 6000

type Gatt = { device: BluetoothDevice; server: BluetoothRemoteGATTServer }

// Connects a device this site was already allowed to use, without the picker, so it needs no click.
// Null when the browser has no getDevices(), the device is forgotten, out of range or does not answer in time.
export async function reconnectGatt(rememberedId: string, timeoutMs = REMEMBERED_CONNECT_MS): Promise<Gatt | null> {
  const bt = navigator.bluetooth
  if (!bt || typeof bt.getDevices !== 'function') return null
  try {
    const device = (await bt.getDevices()).find(d => d.id === rememberedId)
    if (!device?.gatt) return null
    const server = await withTimeout(device.gatt.connect(), timeoutMs, 'Remembered device did not answer')
    return { device, server }
  } catch {
    return null
  }
}

// Reconnects a remembered device when the browser supports getDevices(), otherwise opens the picker.
export async function connectGatt(service: BluetoothServiceUUID, rememberedId?: string): Promise<Gatt> {
  const bt = navigator.bluetooth
  if (!bt) throw new Error('Web Bluetooth is not available in this browser')
  if (rememberedId) {
    // Out of range or forgotten: fall back to the picker.
    const remembered = await reconnectGatt(rememberedId)
    if (remembered) return remembered
  }
  const device = await bt.requestDevice({ filters: [{ services: [service] }] })
  if (!device.gatt) throw new Error('This device has no GATT server')
  return { device, server: await device.gatt.connect() }
}
