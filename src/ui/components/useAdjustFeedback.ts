import { useEffect, useState } from 'react'
import type { Adjustment } from '../../ride/controller'

const FLASH_MS = 600
const LABEL_MS = 1500

export type AdjustFeedback = {
  // Direction of the press while the highlight lasts; null when it ended or under reduced motion.
  flash: 'up' | 'down' | null
  // The press whose label is still showing.
  label: Adjustment | null
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

// Reacts to a new press (a higher `seq`) of the given kind: a brief highlight and a label for a little longer.
// A press that was already counted when the component mounted does not flash.
export function useAdjustFeedback(adjust: Adjustment | null, target: Adjustment['target']): AdjustFeedback {
  const [seen, setSeen] = useState(adjust?.seq ?? 0)
  const [shown, setShown] = useState<{ press: Adjustment; flash: boolean } | null>(null)
  const [flashOn, setFlashOn] = useState(false)

  // Derived during render, so the first frame of a press already carries the highlight.
  if (adjust && adjust.seq !== seen) {
    setSeen(adjust.seq)
    if (adjust.target === target) {
      const flash = !reducedMotion()
      setShown({ press: adjust, flash })
      setFlashOn(flash)
    }
  }

  const seq = shown?.press.seq
  useEffect(() => {
    if (seq === undefined) return
    const flashTimer = setTimeout(() => setFlashOn(false), FLASH_MS)
    const labelTimer = setTimeout(() => setShown(null), LABEL_MS)
    return () => {
      clearTimeout(flashTimer)
      clearTimeout(labelTimer)
    }
  }, [seq])

  return { flash: shown && flashOn ? shown.press.dir : null, label: shown ? shown.press : null }
}
