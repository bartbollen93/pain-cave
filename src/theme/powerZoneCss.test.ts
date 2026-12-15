import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The power zone ladder next to the power number is part of every theme: tokens.css draws it for all of them, and a
// theme only restyles it. The ladder reads the theme's zone colours, so each theme gets its own colours for free.

const read = (name: string) => readFileSync(join(__dirname, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const TOKENS = read('tokens.css')
const INSERT_COIN = read('themes/insert-coin.css')

// The body of the first rule whose selector contains `needle`.
function ruleBody(css: string, needle: string): string | null {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (m[1].includes(needle)) return m[2]
  return null
}

describe('power zone ladder', () => {
  it('is drawn for every theme, not for one', () => {
    const body = ruleBody(TOKENS, '[data-power-zone] [data-part="power-row"]::after')
    expect(body).not.toBeNull()
    expect(body).toMatch(/content:\s*var\(--zone-caption\)/)
    expect(body).toMatch(/background:/)
    for (const m of TOKENS.matchAll(/([^{}]+)\{/g)) {
      if (m[1].includes('data-power-zone')) expect(m[1]).not.toMatch(/data-theme/)
    }
  })

  it('lights the columns up to the current zone in the theme zone colours', () => {
    expect(TOKENS).toMatch(/\[data-power-zone="5"\][^{]*\{[^}]*--l5:\s*var\(--zone-5\)/)
    expect(TOKENS).toMatch(/--zone-caption:\s*"ZONE 3"/)
  })

  it('leaves Insert Coin only its own look, not a second copy of the ladder', () => {
    const body = ruleBody(INSERT_COIN, '[data-power-zone] [data-part="power-row"]::after') ?? ''
    expect(body).not.toMatch(/background:/)
    expect(body).not.toMatch(/height:/)
    expect(body).toMatch(/mask:/)
  })
})
