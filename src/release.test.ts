import { describe, expect, it } from 'vitest'
import { formatReleaseDate, releaseDate } from './release'

const changelog = `# Changelog

## Unreleased

## 1.3.0 (2026-12-02)

### Added

## 1.10.0 (2027-01-15)

## 1.1.0 (2026-11-30)
`

describe('releaseDate', () => {
  it('reads the date from the heading of the version', () => {
    expect(releaseDate(changelog, '1.3.0')).toBe('2026-12-02')
    expect(releaseDate(changelog, '1.1.0')).toBe('2026-11-30')
  })

  it('does not take a version that only starts the same', () => {
    expect(releaseDate(changelog, '1.10.0')).toBe('2027-01-15')
    expect(releaseDate(changelog, '1.1')).toBeNull()
  })

  it('gives null for a version without a dated heading', () => {
    expect(releaseDate(changelog, '1.4.0')).toBeNull()
  })
})

describe('formatReleaseDate', () => {
  it('writes the day, the month in full and the year', () => {
    expect(formatReleaseDate('2026-12-02')).toBe('2 December 2026')
    expect(formatReleaseDate('2027-01-15')).toBe('15 January 2027')
  })
})
