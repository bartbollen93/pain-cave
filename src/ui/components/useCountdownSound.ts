import { useEffect, useRef } from 'react'
import type { SessionView } from '../../engine/session'

// What the countdown has reached: the block it runs in and the second it shows, or null outside the warning.
export type CountdownMark = { blockIndex: number; secondsLeft: 1 | 2 | 3 | null }
export type Cue = 'tick' | 'go' | null

export function markOf(session: SessionView | null): CountdownMark | null {
  if (!session) return null
  return { blockIndex: session.blockIndex, secondsLeft: session.warning?.secondsLeft ?? null }
}

// A tick for every new second of the block warning, and a go when the countdown ran into the next block.
// A jump without a countdown (skipping a block) stays silent.
export function cueFor(prev: CountdownMark | null, cur: CountdownMark | null): Cue {
  if (!prev || !cur) return null
  if (cur.secondsLeft !== null) {
    return cur.blockIndex !== prev.blockIndex || cur.secondsLeft !== prev.secondsLeft ? 'tick' : null
  }
  return prev.secondsLeft !== null && cur.blockIndex === prev.blockIndex + 1 ? 'go' : null
}

let ctx: AudioContext | null = null

// A short tick for a countdown second, a longer, higher go when the countdown ends.
export function playCue(cue: 'tick' | 'go') {
  const AC = typeof window !== 'undefined' ? window.AudioContext : undefined
  if (!AC) return
  try {
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume()
    const t = ctx.currentTime
    const len = cue === 'go' ? 0.45 : 0.12
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = cue === 'go' ? 1320 : 880
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.4, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + len + 0.02)
  } catch {
    // No sound is better than a broken ride screen.
  }
}

// Beeps along with the pulsing power panel: one tick per countdown second, a longer, higher tone at the block change.
export function useCountdownSound(session: SessionView | null, enabled: boolean) {
  const mark = markOf(session)
  const prev = useRef<CountdownMark | null>(mark)
  const blockIndex = mark?.blockIndex
  const secondsLeft = mark?.secondsLeft
  useEffect(() => {
    const cur = blockIndex === undefined ? null : { blockIndex, secondsLeft: secondsLeft ?? null }
    const cue = cueFor(prev.current, cur)
    prev.current = cur
    if (cue && enabled) playCue(cue)
  }, [blockIndex, secondsLeft, enabled])
}
