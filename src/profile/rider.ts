import type { FtpEntry, Settings } from '../storage/settings'

// "Good morning" before noon, "Good afternoon" before six, otherwise "Good evening", with the name when there is one.
export function greeting(name: string, now: Date): string {
  const h = now.getHours()
  const part = h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : 'evening'
  const n = name.trim()
  return n ? `Good ${part}, ${n}` : `Good ${part}`
}

// The first letter of the first and of the last word, in capitals. Empty when there is no name.
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  const first = words[0][0]
  const last = words.length > 1 ? words[words.length - 1][0] : ''
  return (first + last).toUpperCase()
}

// A new max heart rate. Zones based on max heart rate move with it; other zone bases keep their own numbers.
export function withMaxHr(s: Settings, maxHr: number): Partial<Settings> {
  return s.hrZones.kind === 'max' ? { maxHr, hrZones: { kind: 'max', maxHr } } : { maxHr }
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

// A new FTP and its place in the history: one entry per day, where the last value of the day wins.
// The very first FTP is recorded even when it does not change, so the history has a starting point.
export function withFtp(s: Settings, ftpW: number, source: FtpEntry['source'], now = Date.now()): Partial<Settings> {
  const history = s.ftpHistory
  if (ftpW === s.ftp && history.length > 0) return { ftp: ftpW }
  const last = history.at(-1)
  const before = last && sameDay(last.at, now) ? history.slice(0, -1) : history
  // Back to the value the day started from: the change of today is undone.
  if (before.length > 0 && before.at(-1)!.ftpW === ftpW) return { ftp: ftpW, ftpHistory: before }
  return { ftp: ftpW, ftpHistory: [...before, { at: now, ftpW, source }] }
}
