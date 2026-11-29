import { loadSettings } from '../storage/settings'
import { normalizeTheme, THEMES, type ThemeName } from './names'

export { normalizeTheme, THEMES, type ThemeName }
export const THEME_LABELS: Record<ThemeName, string> = { dark: 'Dark', 'insert-coin': 'Insert Coin', cryo: 'Cryo', christmas: 'Sleigh Ride' }

// The key the inline script in index.html reads before the app loads. IndexedDB settings stay the source of truth.
export const THEME_STORAGE_KEY = 'trainer-theme'
export const THEME_EVENT = 'trainer-theme'

export function nextTheme(theme: ThemeName): ThemeName {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]
}

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage can be blocked; the theme still applies.
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }))
}

// Applies the mirrored theme at once (the inline script already set the attribute), then the saved one.
export async function initTheme(): Promise<void> {
  let mirrored: string | null = null
  try {
    mirrored = localStorage.getItem(THEME_STORAGE_KEY)
  } catch {
    // ignore
  }
  try {
    applyTheme((await loadSettings()).theme)
  } catch {
    applyTheme(normalizeTheme(mirrored))
  }
}
