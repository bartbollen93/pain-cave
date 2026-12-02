// The release date of a version, read from its CHANGELOG.md heading ("## 1.3.0 (2026-12-02)").
// vite.config.ts uses this at build time; a version without a dated heading (not released yet) gives null.

export function releaseDate(changelog: string, version: string): string | null {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = changelog.match(new RegExp(`^## ${escaped} \\((\\d{4}-\\d{2}-\\d{2})\\)`, 'm'))
  return match ? match[1] : null
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// "2026-12-02" as "2 December 2026". Read from the text, so the time zone and the browser language do not matter.
export function formatReleaseDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return `${day} ${MONTHS[month - 1]} ${year}`
}
