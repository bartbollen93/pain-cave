import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The Insert Coin theme keys on the stable data hooks of the ride components (data-readout, data-state, data-part,
// data-power-zone). A selector on a Tailwind arbitrary class or a test id breaks silently when either changes.

const CSS = readFileSync(join(__dirname, 'themes', 'insert-coin.css'), 'utf8')
const withoutComments = CSS.replace(/\/\*[\s\S]*?\*\//g, '')

// The selector text of every rule (the part before each "{"), at-rules left out.
const selectors = [...withoutComments.matchAll(/([^{}]+)\{/g)]
  .map((m) => m[1].trim())
  .filter((s) => !s.startsWith('@') && !/^(from|to|\d+%)/.test(s))

// The body of every @media (prefers-reduced-motion: no-preference) block.
function motionBlocks(css: string): string {
  let out = ''
  for (const m of css.matchAll(/@media \(prefers-reduced-motion: no-preference\)\s*\{/g)) {
    let depth = 1
    let i = (m.index ?? 0) + m[0].length
    const start = i
    while (depth > 0 && i < css.length) {
      if (css[i] === '{') depth++
      if (css[i] === '}') depth--
      i++
    }
    out += css.slice(start, i - 1)
  }
  return out
}

describe('insert-coin.css selectors', () => {
  it('has selectors to check', () => {
    expect(selectors.length).toBeGreaterThan(20)
  })

  it('never selects a Tailwind arbitrary class or a test id', () => {
    const bad = selectors.filter((s) => s.includes('text-\\[') || s.includes('\\[') || s.includes('[data-testid'))
    expect(bad).toEqual([])
  })

  it('never selects a layout class to find the popup state', () => {
    expect(selectors.filter((s) => /\.h-\d|\.text-lg|\.rounded-full|\.size-\d|\.uppercase/.test(s))).toEqual([])
  })

  it('uses the readout, state and zone hooks', () => {
    for (const hook of ['[data-readout="power"]', '[data-readout="countdown"]', '[data-state="ready"]', '[data-power-zone']) {
      expect(withoutComments).toContain(hook)
    }
  })

  it('runs the bulbs and the PRESS START blink only without reduced motion', () => {
    const declarations = [...withoutComments.matchAll(/animation:\s*(ic-[a-z-]+)/g)].map((m) => m[1])
    expect(declarations).toEqual(expect.arrayContaining(['ic-marquee', 'ic-blink']))
    const safe = motionBlocks(withoutComments)
    const outside = withoutComments.split(safe).join('')
    expect(outside).not.toMatch(/animation:\s*ic-/)
  })
})
