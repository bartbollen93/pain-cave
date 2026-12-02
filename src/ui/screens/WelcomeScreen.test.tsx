import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '../../App'
import { resetDb } from '../../storage/db'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../storage/settings'

beforeEach(async () => { await resetDb() })

const welcome = () => screen.findByRole('heading', { name: 'Welcome to the pain cave' })

async function fill(label: string, value: string) {
  const el = screen.getByLabelText(label)
  await userEvent.clear(el)
  if (value) await userEvent.type(el, value)
}

describe('first start', () => {
  it('welcomes a new rider before the home screen', async () => {
    render(<App />)
    await welcome()
    expect(screen.queryByText('Pain Cave')).not.toBeInTheDocument()
  })

  it("saves the rider and goes home on Let's ride", async () => {
    render(<App />)
    await welcome()
    await fill('Name', '  Sam ')
    await fill('FTP', '210')
    await fill('Weight', '72')
    await fill('Max heart rate', '185')
    await userEvent.click(screen.getByRole('button', { name: "Let's ride" }))
    expect(await screen.findByText('Pain Cave')).toBeInTheDocument()
    const s = await loadSettings()
    expect(s).toMatchObject({ name: 'Sam', ftp: 210, riderKg: 72, maxHr: 185, hrZones: { kind: 'max', maxHr: 185 }, welcomed: true })
    expect(s.ftpHistory).toEqual([expect.objectContaining({ ftpW: 210, source: 'manual' })])
  })

  it('keeps the numbers on Skip', async () => {
    render(<App />)
    await welcome()
    await fill('FTP', '300')
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(await screen.findByText('Pain Cave')).toBeInTheDocument()
    expect(await loadSettings()).toMatchObject({ ftp: 236, name: '', welcomed: true })
  })

  it("keeps the FTP when the rider does not know it yet", async () => {
    render(<App />)
    await welcome()
    await fill('FTP', '300')
    await userEvent.click(screen.getByRole('checkbox', { name: "I don't know yet" }))
    expect(screen.getByLabelText('FTP')).toBeDisabled()
    expect(screen.getByText(/FTP test/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: "Let's ride" }))
    await screen.findByText('Pain Cave')
    expect((await loadSettings()).ftp).toBe(236)
    expect((await loadSettings()).ftpHistory).toEqual([])
  })

  it('does not save a number out of range', async () => {
    render(<App />)
    await welcome()
    await fill('FTP', '5')
    await userEvent.click(screen.getByRole('button', { name: "Let's ride" }))
    expect(screen.getByRole('alert')).toHaveTextContent('FTP')
    expect((await loadSettings()).welcomed).toBe(false)
  })

  it('fills in the saved numbers of an install from before profiles', async () => {
    const { name: _n, welcomed: _w, ...old } = { ...DEFAULT_SETTINGS, ftp: 250, riderKg: 80 }
    await saveSettings(old as typeof DEFAULT_SETTINGS)
    render(<App />)
    await welcome()
    expect(screen.getByLabelText('FTP')).toHaveValue(250)
    expect(screen.getByLabelText('Weight')).toHaveValue(80)
  })

  it('keeps a theme picked with the theme key while the welcome is open', async () => {
    render(<App />)
    await welcome()
    await userEvent.keyboard('t')
    await waitFor(async () => expect((await loadSettings()).theme).not.toBe('dark'))
    const picked = (await loadSettings()).theme
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    await screen.findByText('Pain Cave')
    expect((await loadSettings()).theme).toBe(picked)
  })

  it('moves on to FTP when Enter is pressed in the name field', async () => {
    render(<App />)
    await welcome()
    await userEvent.type(screen.getByLabelText('Name'), 'Sam{Enter}')
    expect(screen.getByLabelText('FTP')).toHaveFocus()
    expect(screen.getByRole('heading', { name: 'Welcome to the pain cave' })).toBeInTheDocument()
    expect((await loadSettings()).welcomed).toBe(false)
  })

  it('lets the browser fill in the full name', async () => {
    render(<App />)
    await welcome()
    expect(screen.getByLabelText('Name')).toHaveAttribute('autocomplete', 'name')
  })

  it('never shows again once done', async () => {
    const first = render(<App />)
    await welcome()
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    await screen.findByText('Pain Cave')
    first.unmount()
    render(<App />)
    expect(await screen.findByText('Pain Cave')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Welcome to the pain cave' })).not.toBeInTheDocument())
  })
})
