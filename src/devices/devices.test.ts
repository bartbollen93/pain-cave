import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DROP_LOAD } from './config'
import {
  encodePause,
  encodeRequestControl,
  encodeResistance,
  encodeSimulation,
  encodeStart,
  encodeTargetPower,
  parseHeartRate,
  parseIndoorBikeData,
} from './ftmsCodec'
import { createFtmsTrainer } from './ftms'
import { createHeartRateMonitor } from './heartRate'
import { connectGatt, reconnectGatt } from './common'
import { createSimulatedTrainer } from './simulated'
import type { ConnectionState, TrainerData } from './types'

const view = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer)
const arr = (u: Uint8Array) => Array.from(u)

describe('parseIndoorBikeData', () => {
  it('parses speed, cadence and power', () => {
    expect(parseIndoorBikeData(view([0x44, 0x00, 0x5c, 0x0c, 0xb6, 0x00, 0xc2, 0x00]))).toEqual({
      speedKmh: 31.64,
      cadence: 91,
      watts: 194,
    })
  })

  it('gives cadence null when only power is flagged (speed still present)', () => {
    expect(parseIndoorBikeData(view([0x40, 0x00, 0x00, 0x00, 0x96, 0x00]))).toEqual({
      speedKmh: 0,
      cadence: null,
      watts: 150,
    })
  })

  it('skips average cadence, total distance and resistance before power', () => {
    const bytes = [0x78, 0x00, 0x5c, 0x0c, 0x10, 0x00, 0x01, 0x02, 0x03, 0x05, 0x00, 0xc8, 0x00]
    expect(parseIndoorBikeData(view(bytes))).toEqual({ speedKmh: 31.64, cadence: null, watts: 200 })
  })

  it('skips average speed and leaves speed null when bit 0 is set', () => {
    expect(parseIndoorBikeData(view([0x47, 0x00, 0x10, 0x00, 0xb4, 0x00, 0x64, 0x00]))).toEqual({
      speedKmh: null,
      cadence: 90,
      watts: 100,
    })
  })

  it('reads negative power as sint16', () => {
    expect(parseIndoorBikeData(view([0x41, 0x00, 0xf6, 0xff])).watts).toBe(-10)
  })

  it('returns nulls for truncated data instead of throwing', () => {
    expect(parseIndoorBikeData(view([0x44]))).toEqual({ speedKmh: null, cadence: null, watts: null })
    expect(parseIndoorBikeData(view([0x44, 0x00, 0x5c, 0x0c, 0xb6, 0x00, 0xc2]))).toEqual({
      speedKmh: 31.64,
      cadence: 91,
      watts: null,
    })
  })
})

describe('control point encoders', () => {
  it('encodes the fixed commands', () => {
    expect(arr(encodeRequestControl())).toEqual([0x00])
    expect(arr(encodeStart())).toEqual([0x07])
    expect(arr(encodePause())).toEqual([0x08, 0x02])
    expect(arr(encodeResistance(0))).toEqual([0x04, 0x00])
  })

  it('encodes target power as sint16 little endian', () => {
    expect(arr(encodeTargetPower(194))).toEqual([0x05, 0xc2, 0x00])
    expect(arr(encodeTargetPower(300))).toEqual([0x05, 0x2c, 0x01])
  })

  it('clamps target power to 0..1000 W', () => {
    expect(arr(encodeTargetPower(1500))).toEqual([0x05, 0xe8, 0x03])
    expect(arr(encodeTargetPower(-20))).toEqual([0x05, 0x00, 0x00])
  })

  it('sends 0 W for a non-finite target power', () => {
    expect(arr(encodeTargetPower(NaN))).toEqual([0x05, 0x00, 0x00])
    expect(arr(encodeTargetPower(Infinity))).toEqual([0x05, 0x00, 0x00])
    expect(arr(encodeTargetPower(-Infinity))).toEqual([0x05, 0x00, 0x00])
  })

  it('encodes simulation parameters', () => {
    expect(arr(encodeSimulation(1.5, 0.004, 0.51))).toEqual([0x11, 0, 0, 150, 0, 40, 51])
    expect(arr(encodeSimulation(-2, 0.004, 0.51))).toEqual([0x11, 0, 0, 0x38, 0xff, 40, 51])
  })

  it('saturates the grade instead of wrapping', () => {
    expect(arr(encodeSimulation(400, 0.004, 0.51))).toEqual([0x11, 0, 0, 0xff, 0x7f, 40, 51])
    expect(arr(encodeSimulation(-400, 0.004, 0.51))).toEqual([0x11, 0, 0, 0x00, 0x80, 40, 51])
  })

  it('clamps the resistance level to a byte', () => {
    expect(arr(encodeResistance(300))).toEqual([0x04, 0xff])
    expect(arr(encodeResistance(-1))).toEqual([0x04, 0x00])
  })
})

describe('parseHeartRate', () => {
  it('reads uint8 and uint16 values', () => {
    expect(parseHeartRate(view([0x00, 148]))).toBe(148)
    expect(parseHeartRate(view([0x01, 0x2c, 0x01]))).toBe(300)
  })

  it('throws on truncated data', () => {
    expect(() => parseHeartRate(view([0x01, 0x2c]))).toThrow()
  })
})

describe('createSimulatedTrainer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('emits the target power at 4 Hz with cadence 90', async () => {
    let clock = 0
    const sim = createSimulatedTrainer({ now: () => clock })
    const data: TrainerData[] = []
    sim.onData(d => data.push(d))
    await sim.setTargetPower(200)
    for (let i = 0; i < 4; i++) {
      clock += 250
      vi.advanceTimersByTime(250)
    }
    expect(data).toHaveLength(4)
    expect(data.every(d => d.watts === 200 && d.cadence === 90)).toBe(true)
    expect(data.map(d => d.t)).toEqual([250, 500, 750, 1000])
    await sim.disconnect()
  })

  it('emits under 60 W after dropLoad', async () => {
    const sim = createSimulatedTrainer()
    const data: TrainerData[] = []
    sim.onData(d => data.push(d))
    await sim.setTargetPower(250)
    await sim.dropLoad()
    vi.advanceTimersByTime(250)
    expect(data.at(-1)!.watts).toBeLessThan(60)
    await sim.disconnect()
  })

  it('maps send() to power and simulation', async () => {
    const sim = createSimulatedTrainer({ cadence: 85 })
    const data: TrainerData[] = []
    sim.onData(d => data.push(d))
    await sim.send({ kind: 'power', watts: 180 })
    vi.advanceTimersByTime(250)
    expect(data.at(-1)).toMatchObject({ watts: 180, cadence: 85 })
    await sim.send({ kind: 'simulation', gradePercent: 2, crr: 0.004, cw: 0.51 })
    vi.advanceTimersByTime(250)
    expect(data.at(-1)!.watts).toBeGreaterThan(60)
    await sim.disconnect()
  })

  it('failNow emits disconnected and stops data', () => {
    const sim = createSimulatedTrainer()
    const states: ConnectionState[] = []
    const data: TrainerData[] = []
    sim.onState(s => states.push(s))
    sim.onData(d => data.push(d))
    sim.failNow()
    vi.advanceTimersByTime(1000)
    expect(states).toEqual(['connected', 'disconnected'])
    expect(data).toHaveLength(0)
  })
})

// ---------- fake Web Bluetooth ----------

class FakeChar extends EventTarget {
  value?: DataView
  writes: number[][] = []
  autoRespond = true
  hangWrites = false
  failWrites = 0
  resultCode = 0x01
  startNotifications = vi.fn(async () => this)
  private readonly onWrite?: (c: FakeChar, bytes: number[]) => void
  constructor(onWrite?: (c: FakeChar, bytes: number[]) => void) {
    super()
    this.onWrite = onWrite
  }
  writeValueWithResponse(v: Uint8Array): Promise<void> {
    const bytes = Array.from(v)
    this.writes.push(bytes)
    if (this.hangWrites) return new Promise(() => {})
    if (this.failWrites > 0) {
      this.failWrites--
      return Promise.reject(new Error('GATT operation already in progress.'))
    }
    this.onWrite?.(this, bytes)
    return Promise.resolve()
  }
  notify(bytes: number[]) {
    this.value = view(bytes)
    this.dispatchEvent(new Event('characteristicvaluechanged'))
  }
  respond(op: number, result = 0x01) {
    this.notify([0x80, op, result])
  }
}

function fakeTrainer() {
  const ibd = new FakeChar()
  const cp = new FakeChar((c, bytes) => {
    if (c.autoRespond) queueMicrotask(() => c.respond(bytes[0], c.resultCode))
  })
  const service = {
    getCharacteristic: vi.fn(async (uuid: number) => (uuid === 0x2ad2 ? ibd : cp)),
  }
  const server = {
    connected: true,
    connect: vi.fn(async () => server),
    disconnect: vi.fn(() => {
      server.connected = false
      device.dispatchEvent(new Event('gattserverdisconnected'))
    }),
    getPrimaryService: vi.fn(async () => service),
  }
  const device = Object.assign(new EventTarget(), { id: 'hub-1', name: 'Hub One', gatt: server })
  return { ibd, cp, server, device: device as unknown as BluetoothDevice, gattServer: server as unknown as BluetoothRemoteGATTServer }
}

const flush = () => vi.advanceTimersByTimeAsync(0)

describe('createFtmsTrainer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  async function connected(clock = () => 0) {
    const f = fakeTrainer()
    const trainer = await createFtmsTrainer(f.device, f.gattServer, { now: clock })
    f.cp.writes = []
    return { ...f, trainer }
  }

  it('requests control and starts on connect, one write at a time', async () => {
    const f = fakeTrainer()
    f.cp.autoRespond = false
    const p = createFtmsTrainer(f.device, f.gattServer)
    await flush()
    expect(f.cp.writes).toEqual([[0x00]])
    f.cp.respond(0x00)
    await flush()
    expect(f.cp.writes).toEqual([[0x00], [0x07]])
    f.cp.respond(0x07)
    const trainer = await p
    expect(trainer.name).toBe('Hub One')
    expect(trainer.id).toBe('hub-1')
  })

  it('fails to connect when control is refused', async () => {
    const f = fakeTrainer()
    f.cp.resultCode = 0x05
    await expect(createFtmsTrainer(f.device, f.gattServer)).rejects.toThrow(/control/i)
    expect(f.server.disconnect).toHaveBeenCalled()
  })

  it('emits parsed indoor bike data with a timestamp', async () => {
    const { trainer, ibd } = await connected(() => 1234)
    const data: TrainerData[] = []
    trainer.onData(d => data.push(d))
    ibd.notify([0x44, 0x00, 0x5c, 0x0c, 0xb6, 0x00, 0xc2, 0x00])
    expect(data).toEqual([{ t: 1234, speedKmh: 31.64, cadence: 91, watts: 194 }])
  })

  it('maps send() to target power and simulation writes', async () => {
    const { trainer, cp } = await connected()
    await trainer.send({ kind: 'power', watts: 194 })
    await trainer.send({ kind: 'simulation', gradePercent: 1.5, crr: 0.004, cw: 0.51 })
    expect(cp.writes).toEqual([
      [0x05, 0xc2, 0x00],
      [0x11, 0, 0, 150, 0, 40, 51],
    ])
  })

  it('writes 0 W for a non-finite power from setTargetPower and send', async () => {
    const { trainer, cp } = await connected()
    await trainer.setTargetPower(NaN)
    await trainer.send({ kind: 'power', watts: Infinity })
    expect(cp.writes).toEqual([
      [0x05, 0, 0],
      [0x05, 0, 0],
    ])
  })

  it('skips a simulation write with a non-finite grade, crr or cw', async () => {
    const { trainer, cp } = await connected()
    await trainer.send({ kind: 'simulation', gradePercent: NaN, crr: 0.004, cw: 0.51 })
    await trainer.send({ kind: 'simulation', gradePercent: 1, crr: Infinity, cw: 0.51 })
    await trainer.send({ kind: 'simulation', gradePercent: 1, crr: 0.004, cw: NaN })
    expect(cp.writes).toEqual([])
  })

  it('keeps one write in flight until the matching indication', async () => {
    const { trainer, cp } = await connected()
    cp.autoRespond = false
    const a = trainer.setTargetPower(100)
    const b = trainer.dropLoad()
    await flush()
    expect(cp.writes).toEqual([[0x05, 100, 0]])
    cp.respond(0x04) // a response for another op does not release the queue
    await flush()
    expect(cp.writes).toHaveLength(1)
    cp.respond(0x05)
    await a
    await flush()
    expect(cp.writes).toHaveLength(2)
    cp.respond(cp.writes[1][0])
    await b
  })

  it('dropLoad jumps queued load writes and drops them', async () => {
    const { trainer, cp } = await connected()
    cp.autoRespond = false
    const inFlight = trainer.setTargetPower(300)
    const queuedPower = trainer.setTargetPower(320)
    const queuedSim = trainer.send({ kind: 'simulation', gradePercent: 3, crr: 0.004, cw: 0.51 })
    const drop = trainer.dropLoad()
    await flush()
    cp.respond(0x05)
    await inFlight
    await queuedPower
    await queuedSim
    await flush()
    const release = DROP_LOAD === 'pause' ? [0x08, 0x02] : [0x04, 0x00]
    expect(cp.writes).toEqual([[0x05, 0x2c, 0x01], release])
    cp.respond(release[0])
    await drop
  })

  it('a newer load command replaces a queued one', async () => {
    const { trainer, cp } = await connected()
    cp.autoRespond = false
    const a = trainer.setTargetPower(100)
    const b = trainer.setTargetPower(150)
    const c = trainer.setTargetPower(200)
    await flush()
    cp.respond(0x05)
    await a
    await b
    await flush()
    cp.respond(0x05)
    await c
    expect(cp.writes).toEqual([
      [0x05, 100, 0],
      [0x05, 200, 0],
    ])
  })

  it('rejects after 1 s without an indication and moves on', async () => {
    const { trainer, cp } = await connected()
    cp.autoRespond = false
    const a = trainer.setTargetPower(100)
    const aResult = a.catch((e: Error) => e)
    const b = trainer.dropLoad()
    await vi.advanceTimersByTimeAsync(999)
    expect(cp.writes).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await aResult).toBeInstanceOf(Error)
    expect(cp.writes).toHaveLength(2)
    cp.respond(cp.writes[1][0])
    await b
  })

  it('rejects a write that hangs and moves on', async () => {
    const { trainer, cp } = await connected()
    cp.hangWrites = true
    const a = trainer.setTargetPower(100).catch((e: Error) => e)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await a).toBeInstanceOf(Error)
    cp.hangWrites = false
    await trainer.dropLoad()
    expect(cp.writes).toHaveLength(2)
  })

  it('rejects when the trainer returns a failure result', async () => {
    const { trainer, cp } = await connected()
    cp.resultCode = 0x03
    await expect(trainer.setTargetPower(100)).rejects.toThrow(/result 3/)
  })

  it('emits disconnected and rejects pending writes when the link drops', async () => {
    const { trainer, cp, device } = await connected()
    const states: ConnectionState[] = []
    trainer.onState(s => states.push(s))
    cp.autoRespond = false
    const a = trainer.setTargetPower(100).catch((e: Error) => e)
    const b = trainer.setTargetPower(200).catch((e: Error) => e)
    await flush()
    device.dispatchEvent(new Event('gattserverdisconnected'))
    expect(await a).toBeInstanceOf(Error)
    expect(await b).toBeInstanceOf(Error)
    await expect(trainer.setTargetPower(150)).rejects.toThrow(/disconnected/)
    expect(states).toEqual(['connected', 'disconnected'])
    expect(cp.writes).toHaveLength(1)
  })

  it('disconnect releases the load first, then closes the link once', async () => {
    const { trainer, cp, server } = await connected()
    const states: ConnectionState[] = []
    trainer.onState(s => states.push(s))
    await trainer.disconnect()
    expect(cp.writes).toEqual([DROP_LOAD === 'pause' ? [0x08, 0x02] : [0x04, 0x00]])
    expect(server.disconnect).toHaveBeenCalledTimes(1)
    expect(states).toEqual(['connected', 'disconnected'])
  })
})

describe('createFtmsTrainer load release', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  async function connected(dropLoadMethod: 'pause' | 'resistance0') {
    const f = fakeTrainer()
    const trainer = await createFtmsTrainer(f.device, f.gattServer, { dropLoadMethod })
    f.cp.writes = []
    return { ...f, trainer }
  }

  it('pause mode: a power queued behind the release sends Start first', async () => {
    const { trainer, cp } = await connected('pause')
    const drop = trainer.dropLoad()
    const power = trainer.setTargetPower(150)
    await drop
    await power
    expect(cp.writes).toEqual([[0x08, 0x02], [0x07], [0x05, 150, 0]])
  })

  it('pause mode: a superseded load does not clear the Start flag', async () => {
    const { trainer, cp } = await connected('pause')
    await trainer.dropLoad()
    cp.autoRespond = false
    cp.writes = []
    const drop = trainer.dropLoad()
    const superseded = trainer.setTargetPower(100)
    const power = trainer.setTargetPower(200)
    await superseded
    await flush()
    cp.autoRespond = true
    cp.respond(0x08)
    await drop
    await power
    expect(cp.writes).toEqual([[0x08, 0x02], [0x07], [0x05, 200, 0]])
  })

  it('resistance mode never sends Start after a release', async () => {
    const { trainer, cp } = await connected('resistance0')
    await trainer.dropLoad()
    await trainer.setTargetPower(150)
    expect(cp.writes).toEqual([[0x04, 0x00], [0x05, 150, 0]])
  })

  it('retries the release and succeeds on the second attempt after a timeout', async () => {
    const { trainer, cp } = await connected('resistance0')
    cp.autoRespond = false
    let done = false
    const drop = trainer.dropLoad().then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(1000)
    expect(cp.writes).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(300)
    expect(cp.writes).toHaveLength(2)
    expect(done).toBe(false)
    cp.respond(0x04)
    await drop
    expect(cp.writes).toEqual([
      [0x04, 0x00],
      [0x04, 0x00],
    ])
  })

  it('retries after a GATT operation in progress error', async () => {
    const { trainer, cp } = await connected('resistance0')
    cp.failWrites = 1
    const drop = trainer.dropLoad()
    await vi.advanceTimersByTimeAsync(300)
    await drop
    expect(cp.writes).toHaveLength(2)
  })

  it('rejects the release after 3 failed attempts', async () => {
    const { trainer, cp } = await connected('resistance0')
    cp.resultCode = 0x04
    const drop = trainer.dropLoad().catch((e: Error) => e)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await drop).toBeInstanceOf(Error)
    expect(cp.writes).toEqual([
      [0x04, 0x00],
      [0x04, 0x00],
      [0x04, 0x00],
    ])
  })

  it('does not retry load commands', async () => {
    const { trainer, cp } = await connected('resistance0')
    cp.resultCode = 0x04
    await expect(trainer.setTargetPower(100)).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(1000)
    expect(cp.writes).toHaveLength(1)
  })
})

describe('createHeartRateMonitor', () => {
  it('emits bpm with a timestamp and handles disconnects', async () => {
    const hr = new FakeChar()
    const service = { getCharacteristic: vi.fn(async () => hr) }
    const server = {
      connected: true,
      disconnect: vi.fn(),
      getPrimaryService: vi.fn(async () => service),
    }
    const device = Object.assign(new EventTarget(), { id: 'hr-1', name: 'Strap', gatt: server })
    const mon = await createHeartRateMonitor(
      device as unknown as BluetoothDevice,
      server as unknown as BluetoothRemoteGATTServer,
      { now: () => 42 },
    )
    expect(service.getCharacteristic).toHaveBeenCalledWith(0x2a37)
    expect(server.getPrimaryService).toHaveBeenCalledWith(0x180d)
    const seen: [number, number][] = []
    const states: ConnectionState[] = []
    mon.onHr((bpm, t) => seen.push([bpm, t]))
    mon.onState(s => states.push(s))
    hr.notify([0x00, 148])
    hr.notify([0x01]) // truncated, ignored
    expect(seen).toEqual([[148, 42]])
    device.dispatchEvent(new Event('gattserverdisconnected'))
    expect(states).toEqual(['connected', 'disconnected'])
    expect(mon.id).toBe('hr-1')
  })
})

describe('connectGatt', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'bluetooth')
  afterEach(() => {
    if (original) Object.defineProperty(navigator, 'bluetooth', original)
    else delete (navigator as { bluetooth?: unknown }).bluetooth
  })

  function makeDevice(id: string) {
    const server = { connected: true, connect: vi.fn(async () => server) }
    return { id, name: id, gatt: server }
  }

  function install(bt: object) {
    Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true })
  }

  it('uses a remembered device from getDevices', async () => {
    const remembered = makeDevice('abc')
    const requestDevice = vi.fn()
    install({ getDevices: async () => [makeDevice('other'), remembered], requestDevice })
    const { device } = await connectGatt(0x1826, 'abc')
    expect(device).toBe(remembered)
    expect(requestDevice).not.toHaveBeenCalled()
  })

  it('falls back to requestDevice when getDevices is missing', async () => {
    const picked = makeDevice('new')
    const requestDevice = vi.fn(async () => picked)
    install({ requestDevice })
    const { device } = await connectGatt(0x1826, 'abc')
    expect(device).toBe(picked)
    expect(requestDevice).toHaveBeenCalledWith({ filters: [{ services: [0x1826] }] })
  })

  it('falls back to requestDevice when the remembered device is not found', async () => {
    const picked = makeDevice('new')
    const requestDevice = vi.fn(async () => picked)
    install({ getDevices: async () => [], requestDevice })
    expect((await connectGatt(0x180d, 'abc')).device).toBe(picked)
  })

  it('throws a clear error without Web Bluetooth', async () => {
    install(undefined as unknown as object)
    await expect(connectGatt(0x1826)).rejects.toThrow(/Web Bluetooth/)
  })
})

describe('reconnectGatt', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'bluetooth')
  afterEach(() => {
    vi.useRealTimers()
    if (original) Object.defineProperty(navigator, 'bluetooth', original)
    else delete (navigator as { bluetooth?: unknown }).bluetooth
  })

  function install(bt: object | undefined) {
    Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true })
  }

  it('connects the remembered device without the picker', async () => {
    const server = { connected: true, connect: vi.fn(async () => server) }
    const remembered = { id: 'abc', name: 'Hub', gatt: server }
    const requestDevice = vi.fn()
    install({ getDevices: async () => [remembered], requestDevice })
    expect((await reconnectGatt('abc'))?.device).toBe(remembered)
    expect(requestDevice).not.toHaveBeenCalled()
  })

  it('gives null and never opens the picker when the device cannot be reached', async () => {
    const requestDevice = vi.fn()
    install({ requestDevice })
    expect(await reconnectGatt('abc')).toBeNull()
    install({ getDevices: async () => [], requestDevice })
    expect(await reconnectGatt('abc')).toBeNull()
    install({ getDevices: async () => { throw new Error('denied') }, requestDevice })
    expect(await reconnectGatt('abc')).toBeNull()
    install(undefined)
    expect(await reconnectGatt('abc')).toBeNull()
    expect(requestDevice).not.toHaveBeenCalled()
  })

  it('gives null when the device does not answer in time', async () => {
    vi.useFakeTimers()
    const gatt = { connected: false, connect: () => new Promise(() => {}) }
    install({ getDevices: async () => [{ id: 'abc', name: 'Hub', gatt }], requestDevice: vi.fn() })
    const result = reconnectGatt('abc', 500)
    await vi.advanceTimersByTimeAsync(500)
    expect(await result).toBeNull()
  })
})
