import { useCallback, useEffect, useRef, useState } from 'react'
import { saveRideToFolder, type FolderSave } from '../../storage/folder'
import type { Ride, RideSample } from '../../storage/rides'

// Saves the ride to the chosen folder once its samples are in, and again from a click when Chrome wants permission first.
export function useFolderSave(ride: Ride, samples: RideSample[] | null, enabled: boolean) {
  const [result, setResult] = useState<FolderSave | null>(null)
  const [saving, setSaving] = useState(false)
  // Once per ride, also under StrictMode's double effects.
  const tried = useRef<string | null>(null)

  useEffect(() => {
    if (!enabled || !samples || tried.current === ride.id) return
    tried.current = ride.id
    // No live flag: StrictMode runs the cleanup before the second run, which then skips, and the result would be lost.
    void saveRideToFolder(ride, samples).then(setResult, () => {})
  }, [enabled, ride, samples])

  // Called straight from the click, so Chrome may show its permission prompt.
  const retry = useCallback(async () => {
    if (!samples) return
    setSaving(true)
    try {
      setResult(await saveRideToFolder(ride, samples, true))
    } finally {
      setSaving(false)
    }
  }, [ride, samples])

  return { result, saving, retry }
}
