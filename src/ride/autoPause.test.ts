import { describe, expect, it } from 'vitest'
import { idleAutoPause, stepAutoPause, type AutoPauseState } from './autoPause'

// Steps every 250 ms from `fromMs` to `toMs` with one cadence and returns the state and the first action.
function run(s: AutoPauseState, fromMs: number, toMs: number, cadence: number | null, riding: boolean) {
  let action: 'pause' | 'resume' | null = null
  for (let t = fromMs; t <= toMs; t += 250) {
    const r = stepAutoPause(s, t, cadence, riding)
    s = r.state
    action ??= r.action
  }
  return { state: s, action }
}

describe('stepAutoPause', () => {
  it('pauses after 5 seconds without pedalling, not before', () => {
    expect(run(idleAutoPause(), 0, 4750, 0, true).action).toBeNull()
    expect(run(idleAutoPause(), 0, 5000, 0, true).action).toBe('pause')
  })

  it('starts counting again on a pedal stroke', () => {
    let s = run(idleAutoPause(), 0, 3000, 0, true).state
    s = run(s, 3250, 3250, 20, true).state
    expect(run(s, 3500, 8250, 0, true).action).toBeNull()
    expect(run(s, 3500, 8500, 0, true).action).toBe('pause')
  })

  it('counts a missing cadence as not pedalling', () => {
    expect(run(idleAutoPause(), 0, 5000, null, true).action).toBe('pause')
  })

  it('resumes after 2 seconds at 40 rpm or more while paused', () => {
    expect(run(idleAutoPause(), 0, 1750, 45, false).action).toBeNull()
    expect(run(idleAutoPause(), 0, 2000, 45, false).action).toBe('resume')
  })

  it('does not resume on soft pedalling under 40 rpm', () => {
    expect(run(idleAutoPause(), 0, 10_000, 35, false).action).toBeNull()
  })

  it('never resumes while riding nor pauses while paused', () => {
    expect(run(idleAutoPause(), 0, 10_000, 90, true).action).toBeNull()
    expect(run(idleAutoPause(), 0, 10_000, 0, false).action).toBeNull()
  })
})
