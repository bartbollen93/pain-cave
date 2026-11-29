export type ThemeName = 'dark' | 'insert-coin' | 'cryo' | 'christmas'

export const THEMES: ThemeName[] = ['dark', 'insert-coin', 'cryo', 'christmas']

export function normalizeTheme(value: unknown): ThemeName {
  return THEMES.includes(value as ThemeName) ? (value as ThemeName) : 'dark'
}
