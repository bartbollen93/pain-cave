import { useEffect } from 'react'
import { matchAction } from '../keys/shortcuts'
import { shouldIgnoreKey } from '../keys/useShortcuts'
import { loadSettings, saveSettings } from '../storage/settings'
import { applyTheme, nextTheme } from './themes'

// The theme key works on every screen. It reads the saved binding on each press, so a rebind in Settings counts at once.
// Presses are chained so a fast double press cannot read the same theme twice.
export function ThemeShortcut(): null {
  useEffect(() => {
    let queue: Promise<void> = Promise.resolve()
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || shouldIgnoreKey(e)) return
      queue = queue.then(async () => {
        const s = await loadSettings()
        if (matchAction(e, s.shortcuts) !== 'cycleTheme') return
        const theme = nextTheme(s.theme)
        applyTheme(theme)
        await saveSettings({ ...s, theme })
      }).catch(() => {})
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return null
}
