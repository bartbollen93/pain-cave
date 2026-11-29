import { DEFAULT_SETTINGS, mergeSettings } from '../storage/settings'
import { greeting, initials, withFtp, withMaxHr } from './rider'

const at = (h: number) => new Date(2026, 10, 27, h)

describe('greeting', () => {
  it('follows the time of day', () => {
    expect(greeting('Sam', at(9))).toBe('Good morning, Sam')
    expect(greeting('Sam', at(12))).toBe('Good afternoon, Sam')
    expect(greeting('Sam', at(18))).toBe('Good evening, Sam')
    expect(greeting('Sam', at(2))).toBe('Good evening, Sam')
  })
  it('leaves the name out when there is none', () => {
    expect(greeting('  ', at(9))).toBe('Good morning')
  })
})

describe('initials', () => {
  it('takes the first letters of the first and last word', () => {
    expect(initials('sam')).toBe('S')
    expect(initials('anne marie de vries')).toBe('AV')
    expect(initials('  ')).toBe('')
  })
})

describe('profile fields', () => {
  it('fill in for a record saved before profiles existed', () => {
    const s = mergeSettings({ ftp: 250 })
    expect(s.name).toBe('')
    expect(s.welcomed).toBe(false)
  })
  it('drop the spoken cues setting of older records', () => {
    expect(mergeSettings({ spokenCues: true } as never)).not.toHaveProperty('spokenCues')
  })
  it('move zones based on max heart rate with the max heart rate', () => {
    expect(withMaxHr({ ...DEFAULT_SETTINGS, hrZones: { kind: 'max', maxHr: 192 } }, 185))
      .toEqual({ maxHr: 185, hrZones: { kind: 'max', maxHr: 185 } })
    expect(withMaxHr({ ...DEFAULT_SETTINGS, hrZones: { kind: 'threshold', lthr: 170 } }, 185)).toEqual({ maxHr: 185 })
  })
})

describe('FTP history', () => {
  const day = (d: number, h = 10) => new Date(2026, 10, d, h).getTime()

  it('starts empty for older records', () => {
    expect(mergeSettings({ ftp: 250 }).ftpHistory).toEqual([])
  })

  it('records the first FTP even when it is the current one', () => {
    expect(withFtp(DEFAULT_SETTINGS, 236, 'manual', day(1))).toEqual({ ftp: 236, ftpHistory: [{ at: day(1), ftpW: 236, source: 'manual' }] })
  })

  it('adds a change on a new day', () => {
    const s = { ...DEFAULT_SETTINGS, ftp: 236, ftpHistory: [{ at: day(1), ftpW: 236, source: 'manual' as const }] }
    expect(withFtp(s, 250, 'test', day(5)).ftpHistory).toEqual([
      { at: day(1), ftpW: 236, source: 'manual' },
      { at: day(5), ftpW: 250, source: 'test' },
    ])
  })

  it('keeps one entry per day, the last value wins', () => {
    const s = { ...DEFAULT_SETTINGS, ftp: 240, ftpHistory: [{ at: day(1), ftpW: 236, source: 'manual' as const }, { at: day(5, 9), ftpW: 240, source: 'manual' as const }] }
    expect(withFtp(s, 245, 'test', day(5, 20)).ftpHistory).toEqual([
      { at: day(1), ftpW: 236, source: 'manual' },
      { at: day(5, 20), ftpW: 245, source: 'test' },
    ])
  })

  it('records nothing when the FTP does not change', () => {
    const s = { ...DEFAULT_SETTINGS, ftp: 236, ftpHistory: [{ at: day(1), ftpW: 236, source: 'manual' as const }] }
    expect(withFtp(s, 236, 'manual', day(5))).toEqual({ ftp: 236 })
  })

  it('drops an entry when the day goes back to the value before it', () => {
    const s = { ...DEFAULT_SETTINGS, ftp: 240, ftpHistory: [{ at: day(1), ftpW: 236, source: 'manual' as const }, { at: day(5, 9), ftpW: 240, source: 'manual' as const }] }
    expect(withFtp(s, 236, 'manual', day(5, 20)).ftpHistory).toEqual([{ at: day(1), ftpW: 236, source: 'manual' }])
  })
})
