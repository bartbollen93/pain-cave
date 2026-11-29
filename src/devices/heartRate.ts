import { AUTO_RECONNECT_MS, connectGatt, createEmitter, createStateHolder, reconnectGatt } from './common'
import { parseHeartRate } from './ftmsCodec'
import type { HeartRateDevice } from './types'

export const HR_SERVICE = 0x180d
export const HR_MEASUREMENT = 0x2a37

export async function createHeartRateMonitor(
  device: BluetoothDevice,
  server: BluetoothRemoteGATTServer,
  opts: { now?: () => number } = {},
): Promise<HeartRateDevice> {
  const now = opts.now ?? Date.now
  const hr = createEmitter<[number, number]>()
  const state = createStateHolder('connected')

  const onDisconnected = () => {
    state.set('disconnected')
    device.removeEventListener('gattserverdisconnected', onDisconnected)
  }
  device.addEventListener('gattserverdisconnected', onDisconnected)

  const svc = await server.getPrimaryService(HR_SERVICE)
  const ch = await svc.getCharacteristic(HR_MEASUREMENT)
  ch.addEventListener('characteristicvaluechanged', ev => {
    const v = (ev.target as BluetoothRemoteGATTCharacteristic).value
    if (!v) return
    let bpm: number
    try {
      bpm = parseHeartRate(v)
    } catch {
      return // truncated packet
    }
    hr.emit(bpm, now())
  })
  await ch.startNotifications()

  return {
    id: device.id,
    name: device.name ?? 'Heart rate',
    onHr: cb => hr.on(cb),
    onState: cb => state.on(cb),
    async disconnect() {
      if (server.connected) server.disconnect()
      onDisconnected()
    },
  }
}

export async function connectHeartRate(rememberedId?: string): Promise<HeartRateDevice> {
  const { device, server } = await connectGatt(HR_SERVICE, rememberedId)
  return createHeartRateMonitor(device, server)
}

// The remembered strap without the picker, for a reconnect that runs without a click. Null when it cannot be reached.
export async function reconnectHeartRate(rememberedId: string): Promise<HeartRateDevice | null> {
  const gatt = await reconnectGatt(rememberedId, AUTO_RECONNECT_MS)
  return gatt ? createHeartRateMonitor(gatt.device, gatt.server) : null
}
