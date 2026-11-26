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

// Classes a theme may select: the markers the app keeps for themes. Everything else is a Tailwind utility or a layout
// detail that can change without notice, so the theme keys on the data hooks instead.
const ALLOWED_CLASSES = new Set([
  'theme-card', 'theme-big', 'font-numeric', 'btn', 'btn-primary', 'btn-secondary', 'btn-danger',
  'bg-zone-1', 'bg-zone-2', 'bg-zone-3', 'bg-zone-4', 'bg-zone-5',
])

// Every reason a selector is not allowed: a class outside the allowlist, a substring match on class, or a test id.
export function selectorProblems(selector: string): string[] {
  const problems: string[] = []
  // Attribute values are not classes; drop them before looking for .class tokens.
  const bare = selector.replace(/\[[^\]]*\]/g, '[]')
  for (const m of bare.matchAll(/\.((?:\\.|[\w-])+)/g)) {
    if (!ALLOWED_CLASSES.has(m[1])) problems.push(`class .${m[1]} in ${selector}`)
  }
  if (/\[class[*^|$~]?=/.test(selector)) problems.push(`class attribute match in ${selector}`)
  if (selector.includes('[data-testid')) problems.push(`test id in ${selector}`)
  return problems
}

// The rules (selector and body) whose selector has a ::before or ::after.
const pseudoRules = [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((m) => ({ selector: m[1].trim(), body: m[2] }))
  .filter((r) => /::(before|after)/.test(r.selector))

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

  it('selects only the allowed classes, never a class substring or a test id', () => {
    expect(selectors.flatMap(selectorProblems)).toEqual([])
  })

  it('catches a forbidden selector', () => {
    expect(selectorProblems('[data-theme="insert-coin"] .theme-big.text-\\[220px\\]')).toHaveLength(1)
    expect(selectorProblems('[data-theme="insert-coin"] .h-36 > span.uppercase')).toHaveLength(2)
    expect(selectorProblems('[data-theme="insert-coin"] [class*="bg-zone-"]')).toEqual([
      'class attribute match in [data-theme="insert-coin"] [class*="bg-zone-"]',
    ])
    expect(selectorProblems('[data-theme="insert-coin"] [data-testid="margin-band"]')).toHaveLength(1)
    expect(selectorProblems('[data-theme="insert-coin"] :is(.bg-zone-1, .bg-zone-5) .theme-big')).toEqual([])
    expect(selectorProblems('[data-theme="insert-coin"] [data-part="label"] strong')).toEqual([])
  })

  it('lets clicks pass through every decorative pseudo-element', () => {
    expect(pseudoRules.length).toBeGreaterThan(3)
    const shown = pseudoRules.filter((r) => !/display:\s*none/.test(r.body) && /content:/.test(r.body))
    expect(shown.filter((r) => !/pointer-events:\s*none/.test(r.body)).map((r) => r.selector)).toEqual([])
  })

  it('anchors the coin slot to the popup title, clear of the safety warning above it', () => {
    expect(selectors).toContain('[data-theme="insert-coin"] [data-part="gate-title"]::after')
    expect(selectors.filter((s) => /\[role="dialog"\]\[data-state\]::after/.test(s))).toEqual([])
  })

  it('sizes the countdown and the Ready body from one property', () => {
    expect(withoutComments).toMatch(/\[data-readout="countdown"\][^{]*\{[^}]*var\(--ic-gate-body\)/)
    expect(withoutComments).toMatch(/\[data-part="gate-body"\][^{]*\{[^}]*height:\s*var\(--ic-gate-body\)/)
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
