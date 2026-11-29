import fixture from '../workout/fixtures/tempo-3x8.zwo?raw'
import { parseZwo } from '../workout/zwo'
import {
  adjustBlock, adjustSession, createSession, pause, skip, start, view,
} from './session'

const workout = parseZwo(fixture, 'w1')
const FTP = 236
const S = 1000
const fresh = () => start(createSession(workout, FTP), 0)

describe('session engine', () => {
  it('creates a paused session at 0', () => {
    const s = createSession(workout, FTP)
    expect(s.runningSince).toBeNull()
    expect(s.elapsedMs).toBe(0)
    expect(view(s, 99999).elapsedMs).toBe(0)
  })

  it('targets the ramp start at 0 ms', () => {
    const v = view(fresh(), 0)
    expect(v.blockIndex).toBe(0)
    expect(v.targetW).toBe(130)
  })

  it('interpolates ramps linearly', () => {
    expect(view(fresh(), 450 * S).targetW).toBe(153)
  })

  it('moves to block 1 at 900 s', () => {
    const v = view(fresh(), 900 * S)
    expect(v.blockIndex).toBe(1)
    expect(v.targetW).toBe(191)
    expect(v.blockLeftMs).toBe(480000)
  })

  it('holds the position while paused', () => {
    const p = pause(fresh(), 1000 * S)
    expect(view(p, 5000 * S).elapsedMs).toBe(1000 * S)
  })

  it('resumes from the banked position', () => {
    const p = pause(fresh(), 1000 * S)
    const r = start(p, 5000 * S)
    expect(view(r, 5010 * S).elapsedMs).toBe(1010 * S)
  })

  it('applies block and session adjustments and keeps them across skips', () => {
    let s = fresh()
    expect(view(s, 900 * S).blockIndex).toBe(1)
    s = adjustBlock(s, 900 * S, 5)
    expect(view(s, 900 * S).targetW).toBe(196)
    s = adjustSession(s, 1)
    expect(view(s, 900 * S).targetW).toBe(198)
    s = skip(s, 900 * S, 1)
    s = skip(s, 900 * S, -1)
    const v = view(s, 900 * S)
    expect(v.blockIndex).toBe(1)
    expect(v.targetW).toBe(198)
  })

  it('never goes below 50 W', () => {
    let s = fresh()
    s = adjustBlock(s, 0, -500)
    s = adjustSession(s, -90)
    expect(view(s, 0).targetW).toBe(50)
    expect(view(s, 450 * S).targetW).toBe(50)
  })

  it('does not return JSON-unsafe state', () => {
    const s = adjustBlock(fresh(), 900 * S, 5)
    expect(JSON.parse(JSON.stringify(s))).toEqual(s)
  })

  it('skips forward from 950 s to block 2', () => {
    // position 950 s is inside block 1, so the next block is block 2
    const s = skip(fresh(), 950 * S, 1)
    expect(s.elapsedMs).toBe(1380 * S)
    expect(view(s, 950 * S).blockIndex).toBe(2)
  })

  it('skips back to the start of the previous block', () => {
    const s = skip(fresh(), 1400 * S, -1)
    expect(s.elapsedMs).toBe(900 * S)
  })

  it('skips back in block 0 to 0', () => {
    const s = skip(fresh(), 100 * S, -1)
    expect(s.elapsedMs).toBe(0)
  })

  it('skipping keeps a paused session paused', () => {
    const p = pause(fresh(), 100 * S)
    const s = skip(p, 200 * S, 1)
    expect(s.runningSince).toBeNull()
    expect(s.elapsedMs).toBe(900 * S)
  })

  it('warns 3 s before the end of a block', () => {
    const v = view(fresh(), 1377 * S)
    expect(v.warning).toEqual({ secondsLeft: 3, label: 'Easy 139 W in 3' })
  })

  it('counts the warning down to 1', () => {
    expect(view(fresh(), 1379.5 * S).warning?.secondsLeft).toBe(1)
    expect(view(fresh(), 1378.5 * S).warning?.secondsLeft).toBe(2)
    expect(view(fresh(), 1376 * S).warning).toBeNull()
  })

  it('uses Hard and Steady labels', () => {
    // block 2 (139 W) to block 3 (191 W)
    const hard = view(fresh(), (1380 + 240 - 2) * S).warning
    expect(hard?.label).toBe('Hard 191 W in 2')
  })

  it('uses Steady when targets are equal', () => {
    const w = {
      ...workout,
      blocks: [
        { kind: 'steady' as const, durationSec: 10, power: 0.5 },
        { kind: 'steady' as const, durationSec: 10, power: 0.5 },
      ],
      totalSec: 20,
    }
    const v = view(start(createSession(w, FTP), 0), 8 * S)
    expect(v.warning).toEqual({ secondsLeft: 2, label: 'Steady 118 W in 2' })
  })

  it('uses Free ride for a free block', () => {
    const w = {
      ...workout,
      blocks: [
        { kind: 'steady' as const, durationSec: 10, power: 0.5 },
        { kind: 'free' as const, durationSec: 10 },
      ],
      totalSec: 20,
    }
    const v = view(start(createSession(w, FTP), 0), 7 * S)
    expect(v.warning).toEqual({ secondsLeft: 3, label: 'Free ride in 3' })
    const f = view(start(createSession(w, FTP), 0), 12 * S)
    expect(f.targetW).toBeNull()
  })

  it('gives no warning in the last block', () => {
    const v = view(fresh(), (3660 - 2) * S)
    expect(v.blockIndex).toBe(7)
    expect(v.warning).toBeNull()
    expect(v.next).toBeNull()
  })

  it('reports the next block', () => {
    const v = view(fresh(), 900 * S)
    expect(v.next?.targetW).toBe(139)
  })

  it('lists every block after the current one with its target', () => {
    const v = view(fresh(), 900 * S)
    expect(v.upcoming).toHaveLength(6)
    expect(v.upcoming[0]).toEqual({ block: workout.blocks[2], targetW: 139, endW: null })
    expect(v.upcoming[1].targetW).toBe(191)
    expect(v.upcoming[5]).toMatchObject({ targetW: 142, endW: 106 })
  })

  it('applies the session step to the upcoming targets', () => {
    const v = view(adjustSession(fresh(), 10), 900 * S)
    expect(v.upcoming[0].targetW).toBe(153)
  })

  it('shows a block change only in the row of that block', () => {
    let s = skip(fresh(), 900 * S, 1) // block 2
    s = adjustBlock(s, 900 * S, 20)
    s = skip(s, 900 * S, -1) // back to block 1
    const before = view(s, 900 * S)
    expect(before.blockIndex).toBe(1)
    expect(before.upcoming[0].targetW).toBe(159)
    expect(before.upcoming[1].targetW).toBe(191)
    const after = view(adjustBlock(s, 900 * S, 15), 900 * S)
    expect(after.upcoming).toEqual(before.upcoming)
  })

  it('has no upcoming blocks in the last block or when finished', () => {
    expect(view(fresh(), (3660 - 2) * S).upcoming).toEqual([])
    expect(view(fresh(), 3660 * S).upcoming).toEqual([])
  })

  it('finishes at totalSec', () => {
    const v = view(fresh(), 3660 * S)
    expect(v.finished).toBe(true)
    expect(v.next).toBeNull()
    expect(v.warning).toBeNull()
    expect(view(fresh(), 9999 * S).elapsedMs).toBe(3660 * S)
  })
})
