import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, saveSettings } from '../../storage/settings'
import { resetDb } from '../../storage/db'
import { createRide, type Ride } from '../../storage/rides'
import fixture from '../../workout/fixtures/tempo-3x8.zwo?raw'
import { SettingsScreen } from '../screens/SettingsScreen'
import { StartScreen } from '../screens/StartScreen'
import { SummaryScreen } from '../screens/SummaryScreen'
import { BUTTON, BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY } from './buttons'
import { ShortcutHelp } from './ShortcutHelp'

const KINDS = { BUTTON_PRIMARY, BUTTON_SECONDARY, BUTTON_DANGER }

describe('shared button kinds', () => {
  for (const [name, kind] of Object.entries(KINDS)) {
    it(`${name} has the marker and every state`, () => {
      const classes = kind.split(/\s+/)
      expect(classes).toContain(BUTTON)
      for (const prefix of ['hover:', 'active:', 'focus-visible:', 'disabled:', 'motion-reduce:']) {
        expect(classes.some((c) => c.startsWith(prefix)), `${name} lacks ${prefix}`).toBe(true)
      }
      expect(classes).toContain('disabled:cursor-not-allowed')
      expect(classes).toContain('transition')
    })
  }
})

function everyButtonIsShared(container: HTMLElement) {
  const buttons = container.querySelectorAll('button')
  expect(buttons.length).toBeGreaterThan(0)
  for (const b of buttons) expect(b.className, b.textContent ?? '').toContain(BUTTON)
}

const ride: Ride = { id: 'r1', workoutId: 'w1', name: 'x', startedAt: 0, status: 'done', session: null, laps: [], durationSec: 10 }

describe('every button uses a shared kind', () => {
  it('on the start screen, with a resumable ride, a workout and the confirm steps', async () => {
    await resetDb()
    await createRide({ ...ride, id: 'active', status: 'active' })
    const { container } = render(<StartScreen onSettings={() => {}} onRide={() => {}} />)
    await screen.findByRole('heading', { name: 'Workouts' })
    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('Import .zwo'), new File([fixture], 'tempo.zwo', { type: 'application/xml' }))
    await screen.findByRole('button', { name: 'Ride Tempo 3 x 8' })
    await screen.findByText('Resume ride')
    everyButtonIsShared(container)
    await user.click(screen.getByRole('button', { name: 'Delete Tempo 3 x 8' }))
    await user.click(screen.getByRole('button', { name: /^Discard/ }))
    everyButtonIsShared(container)
  })

  it('on the settings screen, including the delete confirm', async () => {
    await resetDb()
    await saveSettings({ ...DEFAULT_SETTINGS })
    const { container } = render(<SettingsScreen onBack={() => {}} />)
    await screen.findByRole('heading', { name: 'Rider' })
    everyButtonIsShared(container)
    await userEvent.click(screen.getByRole('button', { name: 'Delete all rides' }))
    everyButtonIsShared(container)
  })

  it('on the summary screen', () => {
    const { container } = render(<SummaryScreen ride={ride} samples={[]} onDone={() => {}} />)
    everyButtonIsShared(container)
  })

  it('in the shortcut help', () => {
    const { container } = render(<ShortcutHelp bindings={DEFAULT_SETTINGS.shortcuts} open onClose={() => {}} />)
    everyButtonIsShared(document.body)
    expect(container).toBeDefined()
  })
})
