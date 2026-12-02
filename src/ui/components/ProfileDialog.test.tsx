import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDb } from '../../storage/db'
import { createRide } from '../../storage/rides'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../../storage/settings'
import { ThemeShortcut } from '../../theme/ThemeShortcut'
import { ProfileDialog } from './ProfileDialog'

beforeEach(async () => { await resetDb() })

async function open(patch: Partial<Settings> = {}, onClose = () => {}) {
  await saveSettings({ ...DEFAULT_SETTINGS, welcomed: true, ...patch })
  render(<ProfileDialog onClose={onClose} />)
  await screen.findByRole('heading', { name: 'You' })
}

describe('ProfileDialog', () => {
  it('shows the name and the three numbers the rides are worked out from', async () => {
    await open({ name: 'Sam', riderKg: 72 })
    expect(screen.getByLabelText('Name')).toHaveValue('Sam')
    expect(screen.getByLabelText('FTP')).toHaveValue(236)
    expect(screen.getByLabelText('Weight')).toHaveValue(72)
    expect(screen.getByLabelText('Max heart rate')).toHaveValue(192)
  })

  it('saves the name trimmed when the field is left', async () => {
    await open()
    await userEvent.type(screen.getByLabelText('Name'), '  Sam Bike ')
    await userEvent.tab()
    await waitFor(async () => expect((await loadSettings()).name).toBe('Sam Bike'))
  })

  it('saves the name on Enter', async () => {
    await open()
    await userEvent.type(screen.getByLabelText('Name'), 'Sam{Enter}')
    await waitFor(async () => expect((await loadSettings()).name).toBe('Sam'))
  })

  it('saves the FTP', async () => {
    await open()
    const el = screen.getByLabelText('FTP')
    await userEvent.clear(el)
    await userEvent.type(el, '250')
    await waitFor(async () => expect((await loadSettings()).ftp).toBe(250))
    expect((await loadSettings()).ftpHistory.at(-1)).toMatchObject({ ftpW: 250, source: 'manual' })
  })

  it('shows how the FTP changed over time', async () => {
    await open({ ftp: 250, ftpHistory: [
      { at: new Date(2026, 8, 1).getTime(), ftpW: 236, source: 'manual' },
      { at: new Date(2026, 10, 20).getTime(), ftpW: 250, source: 'test' },
    ] })
    expect(screen.getByRole('heading', { name: 'FTP history' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'FTP from 236 W on Tue 1 Sep to 250 W on Fri 20 Nov' })).toBeInTheDocument()
    const rows = within(screen.getByRole('region', { name: 'FTP history' })).getAllByRole('listitem').map((li) => li.textContent)
    expect(rows).toEqual(['Fri 20 Nov250 WFTP test', 'Tue 1 Sep236 WChanged by hand'])
  })

  it('explains the FTP history before there is any', async () => {
    await open()
    expect(screen.getByText('Each FTP change and FTP test result shows up here.')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'FTP history' })).queryByRole('img')).not.toBeInTheDocument()
  })

  it('asks for the weight when it is unknown', async () => {
    await open()
    expect(screen.getByText('Add your weight for a better speed')).toBeInTheDocument()
  })

  it('moves zones based on max heart rate with the max heart rate', async () => {
    await open()
    const el = screen.getByLabelText('Max heart rate')
    await userEvent.clear(el)
    await userEvent.type(el, '180')
    await waitFor(async () => expect((await loadSettings()).hrZones).toEqual({ kind: 'max', maxHr: 180 }))
  })

  it('keeps threshold zones when the max heart rate changes', async () => {
    await open({ hrZones: { kind: 'threshold', lthr: 170 } })
    const el = screen.getByLabelText('Max heart rate')
    await userEvent.clear(el)
    await userEvent.type(el, '180')
    await waitFor(async () => expect((await loadSettings()).maxHr).toBe(180))
    expect((await loadSettings()).hrZones).toEqual({ kind: 'threshold', lthr: 170 })
  })

  it('keeps a theme picked with the theme key when a field is edited after', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, welcomed: true })
    render(<><ThemeShortcut /><ProfileDialog onClose={() => {}} /></>)
    await screen.findByRole('heading', { name: 'You' })
    await userEvent.keyboard('t')
    await waitFor(async () => expect((await loadSettings()).theme).not.toBe('dark'))
    const picked = (await loadSettings()).theme
    await userEvent.type(screen.getByLabelText('Name'), 'Sam{Enter}')
    await waitFor(async () => expect((await loadSettings()).name).toBe('Sam'))
    expect((await loadSettings()).theme).toBe(picked)
  })

  it('lists the personal records with the ride that set them', async () => {
    await createRide({ id: 'b', workoutId: null, name: 'Sweet spot', startedAt: new Date(2026, 10, 20).getTime(), status: 'done', session: null, laps: [], durationSec: 600, bestPowers: { 5: 520, 60: 300 } })
    await open()
    const box = await screen.findByRole('region', { name: 'Personal records' })
    expect(await within(box).findByText('520 W')).toBeInTheDocument()
    expect(within(box).getByText('300 W')).toBeInTheDocument()
    expect(within(box).getAllByText('Sweet spot, Fri 20 Nov')).toHaveLength(2)
    expect(within(box).getAllByText('None yet')).toHaveLength(2)
  })

  it('is a popup named Profile that closes with Close', async () => {
    const onClose = vi.fn()
    await open({}, onClose)
    expect(screen.getByRole('dialog', { name: 'Profile' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('saves a name still being typed when Escape closes the popup', async () => {
    const onClose = vi.fn()
    await open({}, onClose)
    await userEvent.type(screen.getByLabelText('Name'), 'Sam')
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
    await waitFor(async () => expect((await loadSettings()).name).toBe('Sam'))
  })
})
