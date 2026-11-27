import { loadSettings } from '../storage/settings'
import { normalizeTheme, THEMES, type ThemeName } from './names'

export { normalizeTheme, THEMES, type ThemeName }
export const THEME_LABELS: Record<ThemeName, string> = { dark: 'Dark', 'insert-coin': 'Insert Coin', cryo: 'Cryo', christmas: 'Sleigh Ride' }

// The key the inline script in index.html reads before the app loads. IndexedDB settings stay the source of truth.
export const THEME_STORAGE_KEY = 'trainer-theme'
export const THEME_EVENT = 'trainer-theme'

const FONT_URLS: Partial<Record<ThemeName, string>> = {
  'insert-coin': 'https://fonts.googleapis.com/css2?family=Jersey+10&family=Silkscreen&family=Space+Mono:wght@400;700&display=swap',
  cryo: 'https://fonts.googleapis.com/css2?family=Oxanium:wght@500;600;700&family=Exo+2:wght@400;500;600;700&display=swap',
  christmas: 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Figtree:wght@400;500;600;700&display=swap',
}

export function nextTheme(theme: ThemeName): ThemeName {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]
}

// The link is added once, the first time a theme is used. Offline the stylesheet simply fails and the fallback fonts show.
function loadFonts(theme: ThemeName) {
  const href = FONT_URLS[theme]
  if (!href || document.head.querySelector(`link[data-theme-fonts="${theme}"]`)) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  link.dataset.themeFonts = theme
  document.head.appendChild(link)
}

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage can be blocked; the theme still applies.
  }
  loadFonts(theme)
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
  if (mirrored) loadFonts(normalizeTheme(mirrored))
  try {
    applyTheme((await loadSettings()).theme)
  } catch {
    applyTheme(normalizeTheme(mirrored))
  }
}
