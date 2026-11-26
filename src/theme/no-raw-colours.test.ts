import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const SRC = join(__dirname, '..')
const THEME_DIR = join(SRC, 'theme')

const PATTERNS = [
  /#[0-9a-fA-F]{3,8}\b/,
  /rgba?\(/,
  /\b(bg|text|border|fill|stroke|ring)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/,
]

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

// Raw colours are allowed only in the css files of the theme folder.
export function isThemeCss(path: string): boolean {
  return path.startsWith(THEME_DIR + sep) && path.endsWith('.css')
}

export function findOffenders(paths: string[], read: (path: string) => string): string[] {
  return paths
    .filter((f) => !isThemeCss(f) && !/\.test\.[^/]+$/.test(f))
    .flatMap((f) =>
      read(f)
        .split('\n')
        .flatMap((line, i) =>
          PATTERNS.some((p) => p.test(line)) ? [`${relative(SRC, f)}:${i + 1}`] : [],
        ),
    )
}

it('uses no raw colours outside the theme css files', () => {
  expect(findOffenders(files(SRC), (f) => readFileSync(f, 'utf8'))).toEqual([])
})

it('allows hex values in css under src/theme and fails on them elsewhere', () => {
  const read = () => 'const a = "#ff00aa"'
  expect(findOffenders([join(THEME_DIR, 'themes', 'x.css'), join(THEME_DIR, 'tokens.css')], read)).toEqual([])
  expect(findOffenders([join(SRC, 'ui', 'Foo.tsx')], read)).toEqual(['ui/Foo.tsx:1'])
  expect(findOffenders([join(SRC, 'ui', 'foo.css')], read)).toEqual(['ui/foo.css:1'])
  expect(findOffenders([join(THEME_DIR, 'colours.ts')], read)).toEqual(['theme/colours.ts:1'])
})
