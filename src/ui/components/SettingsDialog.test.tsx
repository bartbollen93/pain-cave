import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../storage/settings'
import { resetDb } from '../../storage/db'
import { SettingsDialog } from './SettingsDialog'

beforeEach(async () => { await resetDb() })
afterEach(() => vi.restoreAllMocks())

const onClose = vi.fn()
async function open(patch: Partial<typeof DEFAULT_SETTINGS> = {}) {
  await saveSettings({ ...DEFAULT_SETTINGS, ...patch })
  render(<SettingsDialog onClose={onClose} onProfile={onProfile} />)
  await screen.findByRole('heading', { name: 'Heart rate zones' })
}
const onProfile = vi.fn()

describe('SettingsDialog popup', () => {
  it('closes on Escape', async () => {
    await open()
    onClose.mockClear()
    await userEvent.setup().keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('cancels a key being rebound on Escape and stays open', async () => {
    await open()
    onClose.mockClear()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Rebind Pause or resume' }))
    expect(screen.getByRole('button', { name: 'Rebind Pause or resume' })).toHaveTextContent('Press a key')
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Rebind Pause or resume' })).toHaveTextContent('Space')
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('SettingsDialog', () => {
  it('points to the profile for the rider numbers', async () => {
    await open()
    expect(screen.queryByRole('heading', { name: 'Rider' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('FTP')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Profile' }))
    expect(onProfile).toHaveBeenCalled()
  })

  it('shows the max heart rate the zones come from', async () => {
    await open({ maxHr: 180, hrZones: { kind: 'max', maxHr: 180 } })
    expect(screen.getByText('180 bpm')).toBeInTheDocument()
  })

  it('saves the plan address and the ride sound options', async () => {
    await open()
    const url = screen.getByLabelText('Plan address')
    await userEvent.type(url, 'not a url{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('http://')
    await userEvent.clear(url)
    await userEvent.type(url, 'http://localhost:3000/api/training/ride{Enter}')
    await userEvent.click(screen.getByLabelText('Countdown beep'))
    await waitFor(async () => {
      const saved = await loadSettings()
      expect(saved.planUrl).toBe('http://localhost:3000/api/training/ride')
      expect(saved.blockSound).toBe(false)
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByLabelText('Spoken cues')).not.toBeInTheDocument()
  })

  it('saves the mouse pointer options', async () => {
    await open()
    const after = screen.getByLabelText('Hide after')
    await userEvent.clear(after)
    await userEvent.type(after, '12')
    await waitFor(async () => expect((await loadSettings()).hideCursorSec).toBe(12))
    await userEvent.click(screen.getByLabelText('Hide the mouse pointer'))
    await waitFor(async () => expect((await loadSettings()).hideCursor).toBe(false))
    expect(screen.queryByLabelText('Hide after')).toBeNull()
  })

  it('saves the soft start option', async () => {
    await open()
    await userEvent.click(screen.getByLabelText('Soft start'))
    await waitFor(async () => expect((await loadSettings()).softStart).toBe(false))
  })

  it('saves the low cadence option', async () => {
    await open()
    await userEvent.click(screen.getByLabelText('Ease off at low cadence'))
    await waitFor(async () => expect((await loadSettings()).ergBailout).toBe(false))
  })

  it('saves the auto-pause option', async () => {
    await open()
    await userEvent.click(screen.getByLabelText('Auto-pause'))
    await waitFor(async () => expect((await loadSettings()).autoPause).toBe(false))
  })

  it('fills the preset CdA for a tt bike and hides drops', async () => {
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Bike type'), 'tt')
    expect(screen.getByLabelText('CdA hoods')).toHaveValue(0.3)
    expect(screen.getByLabelText('CdA aero')).toHaveValue(0.23)
    expect(screen.queryByLabelText('CdA drops')).toBeNull()
    await waitFor(async () => expect((await loadSettings()).bikeType).toBe('tt'))
  })

  it('keeps an edited CdA until the type changes again', async () => {
    await open()
    const hoods = screen.getByLabelText('CdA hoods')
    await userEvent.clear(hoods)
    await userEvent.type(hoods, '0.35')
    await waitFor(async () => expect((await loadSettings()).cda.hoods).toBe(0.35))
    expect(screen.getByLabelText('CdA hoods')).toHaveValue(0.35)
    await userEvent.selectOptions(screen.getByLabelText('Bike type'), 'gravel')
    expect(screen.getByLabelText('CdA hoods')).toHaveValue(0.36)
  })

  it('saves the power display window', async () => {
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Power display'), '10')
    await waitFor(async () => expect((await loadSettings()).powerWindowSec).toBe(10))
  })

  it('shows the five heart rate ranges for max 192', async () => {
    await open()
    for (const t of ['under 115', '115 to 134', '135 to 153', '154 to 172', '173 and up']) {
      expect(screen.getByText(t)).toBeInTheDocument()
    }
  })

  it('accepts four custom boundaries and rejects a lower one after a higher one', async () => {
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Zone basis'), 'custom')
    const set = async (n: number, v: string) => {
      const el = screen.getByLabelText(`Zone ${n} upper`)
      await userEvent.clear(el)
      await userEvent.type(el, v)
    }
    await set(1, '100'); await set(2, '120'); await set(3, '140'); await set(4, '160')
    await waitFor(async () => {
      const z = (await loadSettings()).hrZones
      expect(z).toEqual({ kind: 'custom', upper: [100, 120, 140, 160] })
    })
    await set(2, '90')
    expect(screen.getByRole('alert')).toHaveTextContent('Each boundary must be higher than the one before')
    expect(((await loadSettings()).hrZones as { upper: number[] }).upper).toEqual([100, 120, 140, 160])
  })

  it('reports a shortcut conflict and does not save', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Rebind Lap' }))
    await userEvent.keyboard('e')
    expect(screen.getByRole('alert')).toHaveTextContent('E is already used by ERG')
    expect((await loadSettings()).shortcuts.lap).toEqual({ key: 'l' })
  })

  it('rebinds to a free key without shift and resets to defaults', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Rebind Lap' }))
    await userEvent.keyboard('{Shift>}K{/Shift}')
    await waitFor(async () => expect((await loadSettings()).shortcuts.lap).toEqual({ key: 'K' }))
    await userEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    await waitFor(async () => expect((await loadSettings()).shortcuts).toEqual(DEFAULT_SETTINGS.shortcuts))
  })

  it('forgets the trainer', async () => {
    await open({ devices: { trainerId: 'abc' } })
    await userEvent.click(screen.getByRole('button', { name: 'Forget trainer' }))
    await waitFor(async () => expect((await loadSettings()).devices.trainerId).toBeUndefined())
  })

  it('exports a backup download named after the date', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    let name = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { name = this.download })
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Export backup' }))
    await waitFor(() => expect(name).toMatch(/^trainer-backup-\d{4}-\d{2}-\d{2}\.json$/))
  })

  it('says a save folder needs Chrome or Edge where the browser has no folder picker', async () => {
    await open()
    expect(screen.getByText('Needs Chrome or Edge')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Choose folder' })).toBeNull()
  })

  it('chooses a save folder, shows it after a reopen, and forgets it', async () => {
    // A handle without methods, so IndexedDB in the tests can store it.
    vi.stubGlobal('showDirectoryPicker', vi.fn(async () => ({ name: 'pain-cave' })))
    try {
      await open()
      await userEvent.click(await screen.findByRole('button', { name: 'Choose folder' }))
      expect(await screen.findByText('Rides now save to pain-cave')).toBeInTheDocument()
      cleanup()
      render(<SettingsDialog onClose={onClose} onProfile={onProfile} />)
      expect(await screen.findByText('After each ride the .fit and a backup are saved to pain-cave')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Forget save folder' }))
      expect(await screen.findByRole('button', { name: 'Choose folder' })).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('shows whether the browser protects the storage', async () => {
    vi.stubGlobal('navigator', { ...navigator, storage: { persisted: async () => true } })
    try {
      await open()
      expect(await screen.findByText('Protected')).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('asks for confirmation before deleting all rides', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Delete all rides' }))
    expect(screen.getByText('Delete every ride? This cannot be undone.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Delete every ride? This cannot be undone.')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Delete all rides' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    await waitFor(() => expect(screen.getByText('All rides deleted')).toBeInTheDocument())
  })
})

describe('SettingsDialog theme', () => {
  it('applies the chosen theme at once and saves it', async () => {
    await open()
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeInTheDocument()
    const select = screen.getByLabelText('Theme')
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Dark', 'Insert Coin', 'Cryo', 'Sleigh Ride'])
    await userEvent.selectOptions(select, 'cryo')
    expect(document.documentElement.dataset.theme).toBe('cryo')
    await waitFor(async () => expect((await loadSettings()).theme).toBe('cryo'))
  })

  it('lists the Switch theme shortcut with T', async () => {
    await open()
    expect(screen.getByRole('button', { name: 'Rebind Switch theme' })).toHaveTextContent('T')
  })
})
