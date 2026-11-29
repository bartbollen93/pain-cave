import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDb } from '../storage/db'
import { DEFAULT_SETTINGS, mergeSettings, saveSettings, type Settings } from '../storage/settings'
import { applyTheme, initTheme, nextTheme, normalizeTheme, THEME_STORAGE_KEY } from './themes'

beforeEach(async () => {
  await resetDb()
  localStorage.clear()
  document.documentElement.dataset.theme = 'dark'
})

describe('theme keys', () => {
  it('cycles dark, insert-coin, cryo, christmas and wraps around', () => {
    expect(nextTheme('dark')).toBe('insert-coin')
    expect(nextTheme('insert-coin')).toBe('cryo')
    expect(nextTheme('cryo')).toBe('christmas')
    expect(nextTheme('christmas')).toBe('dark')
  })

  it('falls back to dark for an unknown value', () => {
    expect(normalizeTheme('neon')).toBe('dark')
    expect(normalizeTheme(undefined)).toBe('dark')
    expect(normalizeTheme('cryo')).toBe('cryo')
    expect(mergeSettings({ theme: 'neon' } as unknown as Partial<Settings>).theme).toBe('dark')
    expect(mergeSettings({ theme: 'cryo' }).theme).toBe('cryo')
    expect(normalizeTheme('christmas')).toBe('christmas')
  })
})

describe('applyTheme', () => {
  it('sets data-theme and mirrors the key in localStorage', () => {
    applyTheme('cryo')
    expect(document.documentElement.dataset.theme).toBe('cryo')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('cryo')
  })

  it('still applies when localStorage throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    applyTheme('cryo')
    spy.mockRestore()
    expect(document.documentElement.dataset.theme).toBe('cryo')
  })
})

describe('initTheme', () => {
  it('applies the saved theme and writes the mirror', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'insert-coin' })
    await initTheme()
    expect(document.documentElement.dataset.theme).toBe('insert-coin')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('insert-coin')
  })

  it('applies dark when nothing is saved or the saved value is unknown', async () => {
    document.documentElement.dataset.theme = 'cryo'
    await initTheme()
    expect(document.documentElement.dataset.theme).toBe('dark')
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'neon' as never })
    await initTheme()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
