import type { TrainerCommand } from '../gears/gears'
import { connectGatt, createEmitter, createStateHolder } from './common'
import { DROP_LOAD } from './config'
import {
  OP,
  RESULT_SUCCESS,
  encodePause,
  encodeRequestControl,
  encodeResistance,
  encodeSimulation,
  encodeStart,
  encodeTargetPower,
  parseIndoorBikeData,
} from './ftmsCodec'
import type { TrainerData, TrainerDevice } from './types'

export const FTMS_SERVICE = 0x1826
export const INDOOR_BIKE_DATA = 0x2ad2
export const CONTROL_POINT = 0x2ad9
export const WRITE_TIMEOUT_MS = 1000
export const INDICATION_TIMEOUT_MS = 1000

type Job = {
  // Built when the job runs, so it sees the latest trainer state.
  build: () => Uint8Array[]
  droppable: boolean
  resolve: () => void
  reject: (e: Error) => void
}

// FTMS allows one control point procedure in flight. Each write waits for the
// matching 0x80 indication, or fails after a timeout on the write or the indication.
class ControlPointQueue {
  private queue: Job[] = []
  private busy = false
  private closedWith: Error | null = null
  private waiter: { op: number; done: (result: number) => void } | null = null
  private abortCurrent: ((e: Error) => void) | null = null

  private readonly cp: BluetoothRemoteGATTCharacteristic

  constructor(cp: BluetoothRemoteGATTCharacteristic) {
    this.cp = cp
  }

  // droppable: a load command (power or simulation); a newer one supersedes queued ones.
  // urgent: goes to the front of the queue and drops queued load commands (load release).
  enqueue(build: () => Uint8Array[], opts: { droppable?: boolean; urgent?: boolean } = {}): Promise<void> {
    if (this.closedWith) return Promise.reject(this.closedWith)
    return new Promise<void>((resolve, reject) => {
      const job: Job = { build, droppable: !!opts.droppable, resolve, reject }
      if (opts.droppable || opts.urgent) {
        this.queue = this.queue.filter(j => {
          if (!j.droppable) return true
          j.resolve()
          return false
        })
      }
      if (opts.urgent) this.queue.unshift(job)
      else this.queue.push(job)
      void this.pump()
    })
  }

  onIndication(view: DataView): void {
    if (view.byteLength < 3 || view.getUint8(0) !== OP.RESPONSE) return
    if (this.waiter && view.getUint8(1) === this.waiter.op) this.waiter.done(view.getUint8(2))
  }

  close(err: Error): void {
    if (this.closedWith) return
    this.closedWith = err
    const pending = this.queue
    this.queue = []
    for (const j of pending) j.reject(err)
    this.abortCurrent?.(err)
  }

  private async pump(): Promise<void> {
    if (this.busy) return
    this.busy = true
    while (this.queue.length > 0 && !this.closedWith) {
      const job = this.queue.shift()!
      try {
        for (const bytes of job.build()) await this.write(bytes)
        job.resolve()
      } catch (e) {
        job.reject(e instanceof Error ? e : new Error(String(e)))
      }
    }
    this.busy = false
  }

  private write(bytes: Uint8Array): Promise<void> {
    if (this.closedWith) return Promise.reject(this.closedWith)
    const op = bytes[0]
    return new Promise<void>((resolve, reject) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const finish = (err?: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        this.waiter = null
        this.abortCurrent = null
        if (err) reject(err)
        else resolve()
      }
      this.abortCurrent = finish
      // Armed before the write: the indication can arrive before the write promise settles.
      this.waiter = {
        op,
        done: result =>
          finish(result === RESULT_SUCCESS ? undefined : new Error(`Trainer refused op 0x${hex(op)}: result ${result}`)),
      }
      timer = setTimeout(() => finish(new Error(`Write of op 0x${hex(op)} timed out`)), WRITE_TIMEOUT_MS)
      this.cp.writeValueWithResponse(bytes).then(
        () => {
          if (settled) return
          clearTimeout(timer)
          timer = setTimeout(
            () => finish(new Error(`No response to op 0x${hex(op)}`)),
            INDICATION_TIMEOUT_MS,
          )
        },
        (e: unknown) => finish(e instanceof Error ? e : new Error(String(e))),
      )
    })
  }
}

function hex(n: number): string {
  return n.toString(16).padStart(2, '0')
}

function releaseBytes(): Uint8Array {
  return DROP_LOAD === 'pause' ? encodePause() : encodeResistance(0)
}

export async function createFtmsTrainer(
  device: BluetoothDevice,
  server: BluetoothRemoteGATTServer,
  opts: { now?: () => number } = {},
): Promise<TrainerDevice> {
  const now = opts.now ?? Date.now
  const data = createEmitter<[TrainerData]>()
  const state = createStateHolder('connected')

  const svc = await server.getPrimaryService(FTMS_SERVICE)
  const ibd = await svc.getCharacteristic(INDOOR_BIKE_DATA)
  const cp = await svc.getCharacteristic(CONTROL_POINT)
  const queue = new ControlPointQueue(cp)
  // After a pause the trainer needs Start before it takes a new target.
  let needsStart = false

  const onDisconnected = () => {
    queue.close(new Error('Trainer disconnected'))
    state.set('disconnected')
    device.removeEventListener('gattserverdisconnected', onDisconnected)
  }
  device.addEventListener('gattserverdisconnected', onDisconnected)

  ibd.addEventListener('characteristicvaluechanged', ev => {
    const v = (ev.target as BluetoothRemoteGATTCharacteristic).value
    if (v) data.emit({ t: now(), ...parseIndoorBikeData(v) })
  })
  cp.addEventListener('characteristicvaluechanged', ev => {
    const v = (ev.target as BluetoothRemoteGATTCharacteristic).value
    if (v) queue.onIndication(v)
  })

  try {
    await ibd.startNotifications()
    await cp.startNotifications()
    await queue.enqueue(() => [encodeRequestControl()]).catch((e: Error) => {
      throw new Error(`Trainer did not grant control: ${e.message}`)
    })
    await queue.enqueue(() => [encodeStart()])
  } catch (e) {
    queue.close(new Error('Connect failed'))
    if (server.connected) server.disconnect()
    throw e
  }

  const load = (bytes: Uint8Array) =>
    queue
      .enqueue(() => (needsStart ? [encodeStart(), bytes] : [bytes]), { droppable: true })
      .then(() => {
        needsStart = false
      })

  const dropLoad = () =>
    queue.enqueue(() => [releaseBytes()], { urgent: true }).then(() => {
      if (DROP_LOAD === 'pause') needsStart = true
    })

  return {
    id: device.id,
    name: device.name ?? 'Trainer',
    onData: cb => data.on(cb),
    onState: cb => state.on(cb),
    setTargetPower: watts => load(encodeTargetPower(watts)),
    send(cmd: TrainerCommand) {
      if (cmd.kind === 'power') return load(encodeTargetPower(cmd.watts))
      // Never put a garbage grade on the wire; skip the write instead.
      if (![cmd.gradePercent, cmd.crr, cmd.cw].every(Number.isFinite)) return Promise.resolve()
      return load(encodeSimulation(cmd.gradePercent, cmd.crr, cmd.cw))
    },
    dropLoad,
    async disconnect() {
      if (state.get() === 'disconnected') return
      // Release the load first so the trainer does not hold the last target.
      await dropLoad().catch(() => {})
      queue.close(new Error('Trainer disconnected'))
      if (server.connected) server.disconnect()
      onDisconnected()
    },
  }
}

export async function connectTrainer(rememberedId?: string): Promise<TrainerDevice> {
  const { device, server } = await connectGatt(FTMS_SERVICE, rememberedId)
  return createFtmsTrainer(device, server)
}
