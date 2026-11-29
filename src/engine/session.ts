import type { Block, Workout } from '../workout/types'

export type SessionState = {
  workout: Workout
  ftp: number
  elapsedMs: number // workout position banked while paused or before the last resume
  runningSince: number | null // ms timestamp, null when paused
  sessionPercent: number // e.g. 2 means +2 %
  blockOffsetW: Record<number, number>
}

// A block after the current one. targetW is the target at its start (null for free), endW the end of a ramp.
export type UpcomingBlock = { block: Block; targetW: number | null; endW: number | null }

export type SessionView = {
  blockIndex: number
  block: Block
  blockLeftMs: number
  elapsedMs: number
  targetW: number | null // null for free blocks
  next: { block: Block; targetW: number | null } | null
  upcoming: UpcomingBlock[] // every block after the current one, empty when finished
  warning: { secondsLeft: 1 | 2 | 3; label: string } | null
  finished: boolean
}

const MIN_W = 50
const WARNING_MS = 3000

export function createSession(workout: Workout, ftp: number): SessionState {
  return { workout, ftp, elapsedMs: 0, runningSince: null, sessionPercent: 0, blockOffsetW: {} }
}

const totalMs = (s: SessionState) => s.workout.totalSec * 1000

function position(s: SessionState, now: number): number {
  const raw = s.elapsedMs + (s.runningSince !== null ? now - s.runningSince : 0)
  return Math.min(Math.max(raw, 0), totalMs(s))
}

function blockStartsMs(s: SessionState): number[] {
  const starts: number[] = []
  let acc = 0
  for (const b of s.workout.blocks) {
    starts.push(acc)
    acc += b.durationSec * 1000
  }
  return starts
}

function blockIndexAt(s: SessionState, posMs: number): number {
  const starts = blockStartsMs(s)
  let idx = 0
  for (let i = 0; i < starts.length; i++) {
    if (posMs >= starts[i]) idx = i
  }
  return idx
}

function targetFor(s: SessionState, index: number, fractionIn: number): number | null {
  const b = s.workout.blocks[index]
  if (b.kind === 'free') return null
  const frac =
    b.kind === 'steady' ? b.power : b.powerLow + (b.powerHigh - b.powerLow) * fractionIn
  const base = Math.round(frac * s.ftp * (1 + s.sessionPercent / 100))
  return Math.max(MIN_W, base + (s.blockOffsetW[index] ?? 0))
}

// How the next target compares with the current one, for the warning and the spoken cue.
export function effortWord(cur: number | null, next: number): 'Steady' | 'Easy' | 'Hard' {
  return cur === null || next === cur ? 'Steady' : next < cur ? 'Easy' : 'Hard'
}

function warningLabel(cur: number | null, next: number | null): string {
  if (next === null) return 'Free ride'
  return `${effortWord(cur, next)} ${next} W`
}

export function view(s: SessionState, now: number): SessionView {
  const pos = position(s, now)
  const blocks = s.workout.blocks
  const finished = pos >= totalMs(s)
  const blockIndex = finished ? blocks.length - 1 : blockIndexAt(s, pos)
  const block = blocks[blockIndex]
  const start = blockStartsMs(s)[blockIndex]
  const durMs = block.durationSec * 1000
  const into = finished ? durMs : pos - start
  const blockLeftMs = durMs - into
  const targetW = targetFor(s, blockIndex, durMs > 0 ? into / durMs : 0)

  const nextBlock = !finished && blockIndex + 1 < blocks.length ? blocks[blockIndex + 1] : null
  const next = nextBlock
    ? { block: nextBlock, targetW: targetFor(s, blockIndex + 1, 0) }
    : null

  const upcoming: UpcomingBlock[] = []
  for (let i = blockIndex + 1; !finished && i < blocks.length; i++) {
    upcoming.push({ block: blocks[i], targetW: targetFor(s, i, 0), endW: blocks[i].kind === 'ramp' ? targetFor(s, i, 1) : null })
  }

  let warning: SessionView['warning'] = null
  if (next && blockLeftMs > 0 && blockLeftMs <= WARNING_MS) {
    const secondsLeft = Math.min(3, Math.max(1, Math.ceil(blockLeftMs / 1000))) as 1 | 2 | 3
    warning = {
      secondsLeft,
      label: `${warningLabel(targetW, next.targetW)} in ${secondsLeft}`,
    }
  }

  return { blockIndex, block, blockLeftMs, elapsedMs: pos, targetW, next, upcoming, warning, finished }
}

export function start(s: SessionState, now: number): SessionState {
  if (s.runningSince !== null) return s
  return { ...s, runningSince: now }
}

export function pause(s: SessionState, now: number): SessionState {
  if (s.runningSince === null) return s
  return { ...s, elapsedMs: position(s, now), runningSince: null }
}

export function adjustBlock(s: SessionState, now: number, deltaW: number): SessionState {
  const { blockIndex } = view(s, now)
  return {
    ...s,
    blockOffsetW: { ...s.blockOffsetW, [blockIndex]: (s.blockOffsetW[blockIndex] ?? 0) + deltaW },
  }
}

export function adjustSession(s: SessionState, deltaPercent: number): SessionState {
  return { ...s, sessionPercent: s.sessionPercent + deltaPercent }
}

export function skip(s: SessionState, now: number, dir: 1 | -1): SessionState {
  const { blockIndex } = view(s, now)
  const starts = blockStartsMs(s)
  const targetPos =
    dir === 1
      ? blockIndex + 1 < starts.length
        ? starts[blockIndex + 1]
        : totalMs(s)
      : starts[Math.max(0, blockIndex - 1)]
  return {
    ...s,
    elapsedMs: targetPos,
    runningSince: s.runningSince !== null ? now : null,
  }
}
