import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSimulatedTrainer } from '../devices/simulated'
import { RideController } from '../ride/controller'
import { resetDb } from '../storage/db'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../storage/settings'
import { RideScreen } from '../ui/screens/RideScreen'
import { SettingsDialog } from '../ui/components/SettingsDialog'
import { StartScreen } from '../ui/screens/StartScreen'
import { ThemeShortcut } from './ThemeShortcut'

const theme = () => document.documentElement.dataset.theme
const settings: Settings = { ...DEFAULT_SETTINGS, ftp: 200 }
const cleanup: (() => Promise<unknown>)[] = []

beforeEach(async () => {
  await resetDb()
  localStorage.clear()
  document.documentElement.dataset.theme = 'dark'
})
afterEach(async () => {
  for (const f of cleanup.splice(0)) await f()
})

describe('T on the ride screen', () => {
  it('cycles the theme, saves it and never touches the trainer', async () => {
    const sim = createSimulatedTrainer({ now: () => 0 })
    const c = new RideController({ trainer: sim, settings, workout: null, now: () => 0 })
    cleanup.push(() => c.dispose(), () => sim.disconnect())
    await c.start()
    await c.tick()
    const methods = Object.entries(sim).filter(([, v]) => typeof v === 'function').map(([k]) => vi.spyOn(sim as never, k as never))
    const before = c.getSnapshot().targetW
    const user = userEvent.setup()
    render(<><ThemeShortcut /><RideScreen controller={c} settings={settings} onFinish={() => {}} onReconnect={async () => {}} onCancel={() => {}} /></>)
    await user.keyboard('t')
    await waitFor(() => expect(theme()).toBe('insert-coin'))
    await waitFor(async () => expect((await loadSettings()).theme).toBe('insert-coin'))
    await user.keyboard('t')
    await waitFor(() => expect(theme()).toBe('cryo'))
    await user.keyboard('t')
    await waitFor(() => expect(theme()).toBe('christmas'))
    await user.keyboard('t')
    await waitFor(() => expect(theme()).toBe('dark'))
    await act(async () => {})
    for (const m of methods) expect(m).not.toHaveBeenCalled()
    expect(c.getSnapshot().targetW).toBe(before)
  })
})

describe('T elsewhere', () => {
  it('works on the start screen', async () => {
    const user = userEvent.setup()
    render(<><ThemeShortcut /><StartScreen onRide={async () => {}} onSettings={() => {}} /></>)
    await user.keyboard('t')
    await waitFor(() => expect(theme()).toBe('insert-coin'))
  })

  it('is ignored while focus is in an input', async () => {
    await saveSettings(DEFAULT_SETTINGS)
    const user = userEvent.setup()
    render(<><ThemeShortcut /><SettingsDialog onClose={() => {}} onProfile={() => {}} /></>)
    await screen.findByRole('heading', { name: 'Heart rate zones' })
    await user.type(screen.getByLabelText('Bike weight'), 't')
    await act(async () => {})
    expect(theme()).toBe('dark')
    expect((await loadSettings()).theme).toBe('dark')
  })

  it('is ignored while a shortcut is being rebound, and can be bound to another key', async () => {
    await saveSettings(DEFAULT_SETTINGS)
    const user = userEvent.setup()
    render(<><ThemeShortcut /><SettingsDialog onClose={() => {}} onProfile={() => {}} /></>)
    await screen.findByRole('heading', { name: 'Heart rate zones' })
    await user.click(screen.getByRole('button', { name: 'Rebind Lap' }))
    await user.keyboard('t')
    await act(async () => {})
    expect(theme()).toBe('dark')
    // rebinding finished: Lap is now T? no, T is taken by Switch theme, so a conflict is reported
    expect(screen.getByRole('alert')).toHaveTextContent('already used by Switch theme')
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Rebind Switch theme' }))
    await user.keyboard('y')
    await waitFor(async () => expect((await loadSettings()).shortcuts.cycleTheme).toEqual({ key: 'y' }))
    await user.keyboard('y')
    await waitFor(() => expect(theme()).toBe('insert-coin'))
    await user.keyboard('t')
    await act(async () => {})
    expect(theme()).toBe('insert-coin')
  })

  it('updates the Settings select when T is pressed there', async () => {
    await saveSettings(DEFAULT_SETTINGS)
    const user = userEvent.setup()
    render(<><ThemeShortcut /><SettingsDialog onClose={() => {}} onProfile={() => {}} /></>)
    await screen.findByRole('heading', { name: 'Appearance' })
    await user.click(document.body)
    await user.keyboard('t')
    await waitFor(() => expect(screen.getByLabelText('Theme')).toHaveValue('insert-coin'))
  })
})
