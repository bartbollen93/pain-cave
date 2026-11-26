import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SRC = join(__dirname, '..')
const TOKENS = join(SRC, 'theme', 'tokens.css')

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

it('uses no raw colours outside tokens.css', () => {
  const offenders = files(SRC)
    .filter((f) => f !== TOKENS && !/\.test\.[^/]+$/.test(f))
    .flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .flatMap((line, i) =>
          PATTERNS.some((p) => p.test(line)) ? [`${relative(SRC, f)}:${i + 1}`] : [],
        ),
    )
  expect(offenders).toEqual([])
})
