import { describe, expect, it } from 'vitest'
import { EMPTY_POWER } from '../metrics/power'
import { FTP_TEST_WORKOUT, isBuiltin } from '../workout/builtin'
import { ftpFromTest, hasFtpTest } from './ftpTest'

describe('ftpFromTest', () => {
  it('turns a full 20 minutes at 265 W into an FTP of 252 W', () => {
    expect(ftpFromTest({ sum: 265 * 1200, count: 1200 })).toEqual({ complete: true, avgW: 265, ftpW: 252 })
  })
  it('accepts 1140 seconds as complete', () => {
    expect(ftpFromTest({ sum: 200 * 1140, count: 1140 })).toMatchObject({ complete: true, ftpW: 190 })
  })
  it('reports 1139 seconds as incomplete', () => {
    expect(ftpFromTest({ sum: 200 * 1139, count: 1139 })).toEqual({ complete: false, seconds: 1139 })
  })
  it('rounds the FTP once, from the exact average', () => {
    expect(ftpFromTest({ sum: 2005 * 120, count: 1200 })).toEqual({ complete: true, avgW: 201, ftpW: 190 })
  })
  it('returns null when the test block was never ridden', () => {
    expect(ftpFromTest(EMPTY_POWER)).toBeNull()
  })
})

describe('FTP_TEST_WORKOUT', () => {
  it('builds the 45 minute test with one 1200 s test block', () => {
    expect(FTP_TEST_WORKOUT.totalSec).toBe(2700)
    expect(FTP_TEST_WORKOUT.blocks).toHaveLength(10)
    expect(FTP_TEST_WORKOUT.blocks.filter(b => b.kind === 'free' && b.ftpTest)).toEqual([{ kind: 'free', durationSec: 1200, ftpTest: true }])
    expect(hasFtpTest(FTP_TEST_WORKOUT)).toBe(true)
    expect(isBuiltin('builtin-ftp-test')).toBe(true)
  })
})
