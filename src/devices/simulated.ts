import type { TrainerCommand } from '../gears/gears'
import { createEmitter, createStateHolder } from './common'
import type { TrainerData, TrainerDevice } from './types'

export const SIM_INTERVAL_MS = 250 // 4 Hz
export const SIM_RELEASED_W = 40

type Mode = { kind: 'released' } | { kind: 'power'; watts: number } | { kind: 'simulation'; gradePercent: number }

// A fake trainer for development and tests. Use fake timers and pass `now` for determinism.
export function createSimulatedTrainer(
  opts: { cadence?: number; now?: () => number } = {},
): TrainerDevice & { failNow(): void } {
  const cadence = opts.cadence ?? 90
  const now = opts.now ?? Date.now
  const data = createEmitter<[TrainerData]>()
  const state = createStateHolder('connected')
  let mode: Mode = { kind: 'released' }

  const wattsNow = (): number => {
    if (mode.kind === 'power') return mode.watts
    // Rough free-ride model: 150 W on the flat, 25 W per percent of grade.
    if (mode.kind === 'simulation') return Math.max(SIM_RELEASED_W, Math.round(150 + 25 * mode.gradePercent))
    return SIM_RELEASED_W
  }

  const timer = setInterval(() => {
    data.emit({ t: now(), watts: wattsNow(), cadence, speedKmh: Math.round(cadence * 3.5) / 10 })
  }, SIM_INTERVAL_MS)

  const stop = () => {
    clearInterval(timer)
    state.set('disconnected')
  }

  const guard = (fn: () => void): Promise<void> => {
    if (state.get() === 'disconnected') return Promise.reject(new Error('Trainer disconnected'))
    fn()
    return Promise.resolve()
  }

  const setPower = (w: number) => {
    mode = { kind: 'power', watts: Number.isFinite(w) ? Math.min(1000, Math.max(0, Math.round(w))) : 0 }
  }

  return {
    id: 'simulated',
    name: 'Simulated trainer',
    onData: cb => data.on(cb),
    onState: cb => state.on(cb),
    setTargetPower: watts => guard(() => setPower(watts)),
    send: (cmd: TrainerCommand) =>
      guard(() => {
        if (cmd.kind === 'power') setPower(cmd.watts)
        else if ([cmd.gradePercent, cmd.crr, cmd.cw].every(Number.isFinite))
          mode = { kind: 'simulation', gradePercent: cmd.gradePercent }
      }),
    dropLoad: () =>
      guard(() => {
        mode = { kind: 'released' }
      }),
    async disconnect() {
      stop()
    },
    failNow: stop,
  }
}
