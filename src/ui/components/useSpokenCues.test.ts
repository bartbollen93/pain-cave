import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionView } from '../../engine/session'
import type { RideSnapshot } from '../../ride/controller'
import { durationWords, scoreText, upcomingText, useSpokenCues } from './useSpokenCues'

const view = (blockLeftMs: number, over: Partial<SessionView> = {}): SessionView => ({
  blockIndex: 0,
  block: { kind: 'steady', durationSec: 600, power: 0.6 },
  blockLeftMs,
  elapsedMs: 0,
  targetW: 140,
  next: { block: { kind: 'steady', durationSec: 180, power: 1.1 }, targetW: 262 },
  warning: null,
  finished: false,
  ...over,
})
const snap = (session: SessionView | null, lastBlock: RideSnapshot['lastBlock'] = null) => ({ session, lastBlock }) as RideSnapshot

let spoken: string[]
beforeEach(() => {
  spoken = []
  vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; text: string; constructor(text: string) { this.text = text } })
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: { cancel: vi.fn(), speak: (u: { text: string }) => spoken.push(u.text) },
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('spoken cue texts', () => {
  it('says how long a block lasts', () => {
    expect(durationWords(20)).toBe('20 seconds')
    expect(durationWords(60)).toBe('1 minute')
    expect(durationWords(180)).toBe('3 minutes')
    expect(durationWords(90)).toBe('1 minute 30 seconds')
  })

  it('announces the effort, the target and the plan note of the next block', () => {
    expect(upcomingText(view(9000))).toBe('Next: hard, 262 watts for 3 minutes.')
    const easy = view(9000, { targetW: 262, next: { block: { kind: 'steady', durationSec: 60, power: 0.6, note: 'Cadence 105 to 110' }, targetW: 140 } })
    expect(upcomingText(easy)).toBe('Next: easy, 140 watts for 1 minute. Cadence 105 to 110.')
    const free = view(9000, { next: { block: { kind: 'free', durationSec: 1200 }, targetW: null } })
    expect(upcomingText(free)).toBe('Next: free ride for 20 minutes.')
    expect(upcomingText(view(9000, { next: null }))).toBeNull()
  })

  it('reads the score of blocks of a minute or longer', () => {
    const score = { block: 0, sec: 180, avgW: 258, targetW: 262, onTargetPct: 91, avgHr: 160, driftPct: null }
    expect(scoreText(score)).toBe('Last interval: 258 watts, 91 percent on target.')
    expect(scoreText({ ...score, onTargetPct: null })).toBe('Last interval: 258 watts.')
    expect(scoreText({ ...score, sec: 30 })).toBeNull()
  })
})

describe('useSpokenCues', () => {
  it('announces the next block once, ten seconds before it starts', () => {
    const { rerender } = renderHook(({ s }) => useSpokenCues(s, true), { initialProps: { s: snap(view(15_000)) } })
    expect(spoken).toEqual([])
    rerender({ s: snap(view(10_000)) })
    rerender({ s: snap(view(9_000)) })
    expect(spoken).toEqual(['Next: hard, 262 watts for 3 minutes.'])
  })

  it('does not announce a block skipped into the last seconds', () => {
    renderHook(() => useSpokenCues(snap(view(3_000)), true))
    expect(spoken).toEqual([])
  })

  it('reads a new score but not the one already there when the screen opens', () => {
    const old = { block: 0, sec: 600, avgW: 140, targetW: 140, onTargetPct: 100, avgHr: 120, driftPct: null }
    const { rerender } = renderHook(({ s }) => useSpokenCues(s, true), { initialProps: { s: snap(view(60_000, { blockIndex: 1 }), old) } })
    expect(spoken).toEqual([])
    rerender({ s: snap(view(60_000, { blockIndex: 2 }), { ...old, block: 1, avgW: 250, onTargetPct: 88 }) })
    expect(spoken).toEqual(['Last interval: 250 watts, 88 percent on target.'])
  })

  it('says the workout is done', () => {
    const { rerender } = renderHook(({ s }) => useSpokenCues(s, true), { initialProps: { s: snap(view(60_000)) } })
    rerender({ s: snap(view(0, { finished: true, next: null })) })
    expect(spoken).toEqual(['Workout done. Well ridden.'])
  })

  it('stays silent when switched off', () => {
    const { rerender } = renderHook(({ s }) => useSpokenCues(s, false), { initialProps: { s: snap(view(15_000)) } })
    rerender({ s: snap(view(9_000)) })
    expect(spoken).toEqual([])
  })
})
