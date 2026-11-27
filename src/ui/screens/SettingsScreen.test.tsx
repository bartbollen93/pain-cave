import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hrZoneUppers } from '../../metrics/zones'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../storage/settings'
import { resetDb } from '../../storage/db'
import { SettingsScreen } from './SettingsScreen'

beforeEach(async () => { await resetDb() })
afterEach(() => vi.restoreAllMocks())

async function open(patch: Partial<typeof DEFAULT_SETTINGS> = {}) {
  await saveSettings({ ...DEFAULT_SETTINGS, ...patch })
  render(<SettingsScreen onBack={() => {}} />)
  await screen.findByRole('heading', { name: 'Rider' })
}

describe('SettingsScreen', () => {
  it('asks for the weight when it is unknown', async () => {
    await open()
    expect(screen.getByText('Add your weight for a better speed')).toBeInTheDocument()
  })

  it('saves the plan address and the ride sound options', async () => {
    await open()
    const url = screen.getByLabelText('Plan address')
    await userEvent.type(url, 'not a url{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('http://')
    await userEvent.clear(url)
    await userEvent.type(url, 'http://localhost:3000/api/training/ride{Enter}')
    await userEvent.click(screen.getByLabelText('Spoken cues'))
    await userEvent.click(screen.getByLabelText('Countdown beep'))
    await waitFor(async () => {
      const saved = await loadSettings()
      expect(saved.planUrl).toBe('http://localhost:3000/api/training/ride')
      expect(saved.spokenCues).toBe(true)
      expect(saved.blockSound).toBe(false)
    })
    expect(screen.queryByRole('alert')).toBeNull()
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

  it('moves the heart rate ranges when max heart rate changes', async () => {
    await open()
    const el = screen.getByLabelText('Max heart rate')
    await userEvent.clear(el)
    await userEvent.type(el, '180')
    const u = hrZoneUppers({ kind: 'max', maxHr: 180 })
    for (const t of [`under ${u[0] + 1}`, `${u[0] + 1} to ${u[1]}`, `${u[1] + 1} to ${u[2]}`, `${u[2] + 1} to ${u[3]}`, `${u[3] + 1} and up`]) {
      expect(screen.getByText(t)).toBeInTheDocument()
    }
    await waitFor(async () => expect((await loadSettings()).hrZones).toEqual({ kind: 'max', maxHr: 180 }))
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

describe('SettingsScreen theme', () => {
  it('applies the chosen theme at once and saves it', async () => {
    await open()
    expect(screen.getByRole('heading', { name: 'Look' })).toBeInTheDocument()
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
