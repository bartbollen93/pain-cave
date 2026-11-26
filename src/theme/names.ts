export type ThemeName = 'dark' | 'insert-coin' | 'cryo'

export const THEMES: ThemeName[] = ['dark', 'insert-coin', 'cryo']

export function normalizeTheme(value: unknown): ThemeName {
  return THEMES.includes(value as ThemeName) ? (value as ThemeName) : 'dark'
}
