import { createEmitter, createStateHolder } from './common'
import type { HeartRateDevice, TrainerDevice } from './types'

export const SIMULATED_HR_ID = 'simulated-hr'
export const SIM_HR_INTERVAL_MS = 1000
export const SIM_HR_REST = 60
// Time constants of the lag: a rider's heart rate climbs faster than it settles.
export const SIM_HR_TAU_UP_S = 30
export const SIM_HR_TAU_DOWN_S = 60
// The target stays this far under max HR, and the noise never takes it over that line.
const MAX_MARGIN = 5
// Power at this multiple of FTP gives the capped target; FTP itself lands near threshold heart rate.
const FULL_EFFORT_FTP = 1.2
// Each beat value is off by up to this much, so the line looks like a strap and not a curve.
const NOISE_BPM = 1.5
// Without trainer data for this long the rider counts as stopped.
const STALE_MS = 3000

// Steady heart rate for a power: linear from rest at 0 W up to just under max HR at 1.2 x FTP.
export function simulatedHrTarget(watts: number, ftp: number, maxHr: number): number {
  const cap = Math.max(SIM_HR_REST, maxHr - MAX_MARGIN)
  const effort = ftp > 0 ? Math.min(1, Math.max(0, watts / (ftp * FULL_EFFORT_FTP))) : 0
  return SIM_HR_REST + (cap - SIM_HR_REST) * effort
}

// A fake heart rate strap that follows the power of a (simulated) trainer, for development and demos.
// Model: first-order lag toward simulatedHrTarget(), with a 30 s time constant going up and 60 s coming
// down, starting at 60 bpm. Each emitted value adds up to +/-1.5 bpm of noise on top of the smooth state
// and is rounded and kept under max HR - 5. Pass `now` and `random` (0..1) and use fake timers for determinism.
export function createSimulatedHeartRate(opts: {
  trainer: Pick<TrainerDevice, 'onData'>
  maxHr?: number
  ftp?: number
  now?: () => number
  random?: () => number
}): HeartRateDevice {
  const maxHr = opts.maxHr ?? 190
  const ftp = opts.ftp ?? 250
  const now = opts.now ?? Date.now
  const random = opts.random ?? Math.random
  const beats = createEmitter<[number, number]>()
  const state = createStateHolder('connected')
  const cap = Math.max(SIM_HR_REST, maxHr - MAX_MARGIN)

  let hr = SIM_HR_REST
  let watts = 0
  let lastData = -Infinity
  let lastTick = now()

  const offData = opts.trainer.onData(d => {
    watts = d.watts ?? 0
    lastData = now()
  })

  const timer = setInterval(() => {
    const t = now()
    // A clock that did not move (a constant `now`) still steps one interval.
    const dt = t > lastTick ? (t - lastTick) / 1000 : SIM_HR_INTERVAL_MS / 1000
    lastTick = t
    const target = simulatedHrTarget(t - lastData > STALE_MS ? 0 : watts, ftp, maxHr)
    const tau = target > hr ? SIM_HR_TAU_UP_S : SIM_HR_TAU_DOWN_S
    hr += (target - hr) * (1 - Math.exp(-dt / tau))
    const noisy = hr + (random() * 2 - 1) * NOISE_BPM
    beats.emit(Math.round(Math.min(cap, Math.max(SIM_HR_REST - MAX_MARGIN, noisy))), t)
  }, SIM_HR_INTERVAL_MS)

  return {
    id: SIMULATED_HR_ID,
    name: 'Simulated heart rate',
    onHr: cb => beats.on(cb),
    onState: cb => state.on(cb),
    async disconnect() {
      clearInterval(timer)
      offData()
      state.set('disconnected')
    },
  }
}
