import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(join(dir, e.name)) : /\.(ts|tsx|css)$/.test(e.name) && !e.name.includes('.test.') ? [join(dir, e.name)] : [])
}

// Every family a theme names in a --face-* token, for example "Jersey 10".
function themeFamilies(): string[] {
  const css = [read('src/theme/tokens.css'), ...readdirSync(join(ROOT, 'src/theme/themes')).map((f) => read(`src/theme/themes/${f}`))].join('\n')
  const families = new Set<string>()
  for (const m of css.matchAll(/--face-[a-z]+:\s*([^;]+);/g)) {
    for (const q of m[1].matchAll(/"([^"]+)"/g)) families.add(q[1])
  }
  return [...families]
}

// The families declared by the font stylesheets src/theme/fonts.ts imports from node_modules.
function bundledFamilies(): string[] {
  const imports = [...read('src/theme/fonts.ts').matchAll(/import '([^']+\.css)'/g)].map((m) => m[1])
  return imports.flatMap((p) => [...read(`node_modules/${p}`).matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]))
}

describe('fonts', () => {
  it('never load from Google Fonts', () => {
    for (const f of ['index.html', ...sourceFiles('src')]) expect(read(f), f).not.toMatch(/fonts\.(googleapis|gstatic)\.com/)
  })

  it('are bundled for every family a theme names', () => {
    const bundled = bundledFamilies()
    expect(themeFamilies().filter((f) => !bundled.includes(f))).toEqual([])
  })
})
