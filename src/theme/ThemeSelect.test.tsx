import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach } from 'vitest'
import { resetDb } from '../storage/db'
import { loadSettings } from '../storage/settings'
import { ThemeSelect } from './ThemeSelect'
import { applyTheme } from './themes'

beforeEach(async () => {
  await resetDb()
  document.documentElement.dataset.theme = 'dark'
})

describe('ThemeSelect', () => {
  it('starts on the theme that is showing and lists every theme', () => {
    document.documentElement.dataset.theme = 'cryo'
    render(<ThemeSelect />)
    const select = screen.getByRole('combobox', { name: 'Theme' })
    expect(select).toHaveValue('cryo')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Dark', 'Insert Coin', 'Cryo', 'Sleigh Ride'])
  })

  it('applies and saves the picked theme', async () => {
    render(<ThemeSelect />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Theme' }), 'insert-coin')
    expect(document.documentElement.dataset.theme).toBe('insert-coin')
    await waitFor(async () => expect((await loadSettings()).theme).toBe('insert-coin'))
  })

  it('follows a theme change made with the theme key', () => {
    render(<ThemeSelect />)
    act(() => applyTheme('cryo'))
    expect(screen.getByRole('combobox', { name: 'Theme' })).toHaveValue('cryo')
  })
})
