import { useEffect, useRef, useState } from 'react'
import { loadSettings, saveSettings } from '../storage/settings'
import { SelectArrow } from '../ui/components/SelectArrow'
import { applyTheme, normalizeTheme, THEME_EVENT, THEME_LABELS, THEMES, type ThemeName } from './themes'

// A theme dropdown that keeps itself in step with the theme key and saves the pick on its own,
// so the screen that hosts it does not need to own the settings.
export function ThemeSelect({ className }: { className?: string }) {
  const [theme, setTheme] = useState<ThemeName>(() => normalizeTheme(document.documentElement.dataset.theme))
  // Saves are chained, so two quick picks cannot write over each other with stale settings.
  const queue = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    const onTheme = (e: Event) => setTheme(normalizeTheme((e as CustomEvent).detail))
    window.addEventListener(THEME_EVENT, onTheme)
    return () => window.removeEventListener(THEME_EVENT, onTheme)
  }, [])

  const pick = (next: ThemeName) => {
    applyTheme(next)
    queue.current = queue.current
      .then(async () => {
        const s = await loadSettings()
        if (s.theme !== next) await saveSettings({ ...s, theme: next })
      })
      .catch(() => {})
  }

  return (
    <span className="relative inline-block">
      <select aria-label="Theme" className={`${className ?? ''} appearance-none pr-9`} value={theme} onChange={(e) => pick(e.target.value as ThemeName)}>
        {THEMES.map((t) => <option key={t} value={t}>{THEME_LABELS[t]}</option>)}
      </select>
      <SelectArrow />
    </span>
  )
}
