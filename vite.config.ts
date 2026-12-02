import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { readFileSync } from 'node:fs'
import pkg from './package.json' with { type: 'json' }
import { formatReleaseDate, releaseDate } from './src/release.ts'

const released = releaseDate(readFileSync(new URL('./CHANGELOG.md', import.meta.url), 'utf8'), pkg.version)

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves the app from https://bartbollen93.github.io/pain-cave/
  base: '/pain-cave/',
  // The version from package.json and its release date from the changelog, shown in the start screen footer.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_RELEASE_DATE__: JSON.stringify(released ? formatReleaseDate(released) : null),
  },
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
})
