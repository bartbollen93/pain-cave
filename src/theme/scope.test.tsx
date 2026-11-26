import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { THEMES } from './names'
import { StatCard } from '../ui/components/StatCard'
import { StartScreen } from '../ui/screens/StartScreen'

describe('theme decoration scope', () => {
  it('keeps the card class off buttons and chips with bg-panel', async () => {
    render(<StartScreen onRide={async () => {}} onSettings={() => {}} />)
    const buttons = await screen.findAllByRole('button')
    expect(buttons.some((b) => b.className.includes('bg-panel'))).toBe(true)
    for (const b of buttons) expect(b.classList.contains('theme-card')).toBe(false)
  })

  it('puts the card class on a large card', () => {
    const { container } = render(<StatCard label="Cadence" value="90" unit="rpm" />)
    expect(container.firstElementChild).toHaveClass('theme-card')
  })

  it('has no theme rule that clips or decorates bare bg-panel elements', () => {
    for (const name of THEMES.filter((t) => t !== 'dark')) {
      const css = readFileSync(join(__dirname, 'themes', `${name}.css`), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      expect(css).not.toMatch(/overflow:\s*hidden/)
      expect(css).not.toMatch(/\.bg-panel(-raised)?(::|\s*[,{])/)
    }
  })
})
