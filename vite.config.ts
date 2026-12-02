import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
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
  plugins: [
    react(),
    tailwindcss(),
    // A service worker that caches the app, so the installed app also opens without internet.
    VitePWA({
      // No automatic reload: a new version waits until every window of the app is closed and takes over on the next
      // launch, so an update never cuts into a ride.
      registerType: 'prompt',
      injectRegister: 'script',
      // The manifest is our own file in public/.
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
})
