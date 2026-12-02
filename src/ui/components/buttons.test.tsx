import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, saveSettings } from '../../storage/settings'
import { resetDb } from '../../storage/db'
import { createRide, type Ride } from '../../storage/rides'
import fixture from '../../workout/fixtures/tempo-3x8.zwo?raw'
import { SettingsScreen } from '../screens/SettingsScreen'
import { StartScreen } from '../screens/StartScreen'
import { SummaryScreen } from '../screens/SummaryScreen'
import { BUTTON, BUTTON_DANGER, BUTTON_DANGER_SOLID, BUTTON_GHOST, BUTTON_PRIMARY, BUTTON_SECONDARY } from './buttons'
import { ShortcutHelp } from './ShortcutHelp'

const themeCss = (name: string) => readFileSync(`${process.cwd()}/src/theme/themes/${name}.css`, 'utf8')
const insertCoinCss = themeCss('insert-coin')
const cryoCss = themeCss('cryo')

const KINDS = { BUTTON_PRIMARY, BUTTON_SECONDARY, BUTTON_DANGER, BUTTON_DANGER_SOLID, BUTTON_GHOST }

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
  for (const b of buttons) expect(b.classList.contains(BUTTON), b.textContent ?? '').toBe(true)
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
    await user.click(screen.getByRole('button', { name: /^Discard/ }))
    everyButtonIsShared(container)
    await user.click(screen.getByRole('button', { name: 'Show Tempo 3 x 8' }))
    everyButtonIsShared(container)
    await user.click(screen.getByRole('button', { name: 'Delete Tempo 3 x 8' }))
    everyButtonIsShared(container)
  })

  it('on the settings screen, including the delete confirm', async () => {
    await resetDb()
    await saveSettings({ ...DEFAULT_SETTINGS })
    const { container } = render(<SettingsScreen onBack={() => {}} onProfile={() => {}} />)
    await screen.findByRole('heading', { name: 'Heart rate zones' })
    everyButtonIsShared(container)
    await userEvent.click(screen.getByRole('button', { name: 'Delete all rides' }))
    everyButtonIsShared(container)
  })

  it('on the summary screen', () => {
    const { container } = render(<SummaryScreen ride={ride} samples={[]} onDone={() => {}} />)
    everyButtonIsShared(container)
  })

  it('in the shortcut help', () => {
    render(<ShortcutHelp bindings={DEFAULT_SETTINGS.shortcuts} open onClose={() => {}} />)
    everyButtonIsShared(document.body)
  })
})

describe('theme hover rules', () => {
  for (const [theme, css] of [['insert-coin', insertCoinCss], ['cryo', cryoCss]] as const) {
    it(`${theme}: the generic button hover excludes danger, which has its own rule`, () => {
      const generic = css.match(/\.btn:not\(\.theme-card\)[^{]*:hover[^{]*\{/g) ?? []
      expect(generic.length).toBeGreaterThan(0)
      for (const sel of generic) expect(sel, sel).toContain(':not(.btn-danger)')
      expect(css).toMatch(/\.btn-danger:not\(:disabled\):hover/)
    })
    it(`${theme}: does not restyle button radius`, () => {
      expect(css).not.toMatch(/\.btn[^{]*\{[^}]*border-radius/)
    })
  }
})
