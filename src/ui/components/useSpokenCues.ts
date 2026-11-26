import { useEffect, useRef } from 'react'
import { effortWord, type SessionView } from '../../engine/session'
import type { BlockScore } from '../../metrics/blockScore'
import type { RideSnapshot } from '../../ride/controller'

// The next block is announced this long before it starts, so the voice is done before the 3, 2, 1 beeps.
export const ANNOUNCE_MS = 10_000
// Too close to the change to finish the sentence: a block skipped into this window is not announced.
const ANNOUNCE_LATEST_MS = 5_000
// Only blocks this long get their score read out.
const SCORE_MIN_SEC = 60

export function durationWords(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  const min = m === 1 ? '1 minute' : `${m} minutes`
  const secs = s === 1 ? '1 second' : `${s} seconds`
  if (m === 0) return secs
  return s === 0 ? min : `${min} ${secs}`
}

// "Next: hard, 262 watts for 3 minutes." plus the plan note of that block, when it has one.
export function upcomingText(view: SessionView): string | null {
  const next = view.next
  if (!next) return null
  const how = next.targetW === null ? 'free ride' : `${effortWord(view.targetW, next.targetW).toLowerCase()}, ${next.targetW} watts`
  const note = next.block.note ? ` ${next.block.note}.` : ''
  return `Next: ${how} for ${durationWords(next.block.durationSec)}.${note}`
}

export function scoreText(score: BlockScore): string | null {
  if (score.sec < SCORE_MIN_SEC || score.avgW === null) return null
  const target = score.onTargetPct === null ? '' : `, ${score.onTargetPct} percent on target`
  return `Last interval: ${score.avgW} watts${target}.`
}

function speak(text: string) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return
  try {
    // A cue that is still queued is out of date by now.
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'en-GB'
    synth.speak(u)
  } catch {
    // No voice is better than a broken ride screen.
  }
}

// Reads out the next block ten seconds before it starts, the score of each block just left, and the end of the workout.
export function useSpokenCues(snap: RideSnapshot, enabled: boolean) {
  const view = snap.session
  const announced = useRef<number | null>(null)
  const scored = useRef<BlockScore | null>(snap.lastBlock)
  const ended = useRef(view?.finished ?? false)

  const blockIndex = view?.blockIndex ?? null
  const inWindow = view !== null && view.next !== null && view.blockLeftMs <= ANNOUNCE_MS && view.blockLeftMs > ANNOUNCE_LATEST_MS
  const upcoming = inWindow && view ? upcomingText(view) : null
  useEffect(() => {
    if (!upcoming || announced.current === blockIndex) return
    announced.current = blockIndex
    if (enabled) speak(upcoming)
  }, [upcoming, blockIndex, enabled])

  const last = snap.lastBlock
  useEffect(() => {
    if (last === scored.current) return
    scored.current = last
    const text = last ? scoreText(last) : null
    if (text && enabled) speak(text)
  }, [last, enabled])

  const finished = view?.finished ?? false
  useEffect(() => {
    if (!finished || ended.current) return
    ended.current = true
    if (enabled) speak('Workout done. Well ridden.')
  }, [finished, enabled])
}
