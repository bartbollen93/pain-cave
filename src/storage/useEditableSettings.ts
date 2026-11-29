import { useCallback, useEffect, useState } from 'react'
import { normalizeTheme, THEME_EVENT } from '../theme/themes'
import { loadSettings, saveSettings, type Settings } from './settings'

// The stored settings for a screen that edits them: each change is saved at once.
export function useEditableSettings() {
  const [s, setS] = useState<Settings | null>(null)
  useEffect(() => {
    let live = true
    void loadSettings().then((loaded) => { if (live) setS(loaded) })
    return () => { live = false }
  }, [])
  // The theme key saves the theme on its own; keep this copy in step, so the next save does not put the old one back.
  useEffect(() => {
    const onTheme = (e: Event) => {
      const theme = normalizeTheme((e as CustomEvent).detail)
      setS((prev) => (prev && prev.theme !== theme ? { ...prev, theme } : prev))
    }
    window.addEventListener(THEME_EVENT, onTheme)
    return () => window.removeEventListener(THEME_EVENT, onTheme)
  }, [])
  const update = useCallback((patch: Partial<Settings>) => {
    setS((prev) => {
      if (!prev) return prev
      const next = { ...prev, ...patch }
      void saveSettings(next)
      return next
    })
  }, [])
  return [s, update, setS] as const
}
