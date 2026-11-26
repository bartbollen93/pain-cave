import type { TrainerCommand } from '../gears/gears'

export type TrainerData = { t: number; watts: number | null; cadence: number | null; speedKmh: number | null }
export type ConnectionState = 'disconnected' | 'connecting' | 'connected'

// `id` is the Web Bluetooth device id; store it to reconnect without the picker.
export interface TrainerDevice {
  readonly id: string
  readonly name: string
  onData(cb: (d: TrainerData) => void): () => void
  // Calls cb with the current state straight away, then on every change.
  onState(cb: (s: ConnectionState) => void): () => void
  setTargetPower(watts: number): Promise<void>
  send(cmd: TrainerCommand): Promise<void>
  // Releases the load ahead of any queued power or simulation command, which it discards.
  // Retries up to 3 attempts about 300 ms apart. A rejection means the release was not
  // confirmed: the last target may still be applied.
  dropLoad(): Promise<void>
  disconnect(): Promise<void>
}

export interface HeartRateDevice {
  readonly id: string
  readonly name: string
  onHr(cb: (bpm: number, t: number) => void): () => void
  // Calls cb with the current state straight away, then on every change.
  onState(cb: (s: ConnectionState) => void): () => void
  disconnect(): Promise<void>
}
