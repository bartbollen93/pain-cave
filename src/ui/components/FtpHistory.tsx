import { formatDay } from '../../metrics/rideStats'
import type { FtpEntry } from '../../storage/settings'

const W = 600
const H = 160
const PAD = { left: 44, right: 12, top: 12, bottom: 24 }
const SHOWN = 6

const SOURCE: Record<FtpEntry['source'], string> = { test: 'FTP test', manual: 'Changed by hand' }

// The FTP as a step line: it holds each value until the next change, and the last one until today.
function Chart({ history, now }: { history: FtpEntry[]; now: number }) {
  const first = history[0]
  const last = history.at(-1)!
  const t0 = first.at
  const t1 = Math.max(now, last.at)
  const watts = history.map((e) => e.ftpW)
  const lo = Math.min(...watts) - 10
  const hi = Math.max(...watts) + 10
  const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.left - PAD.right)
  const y = (w: number) => PAD.top + ((hi - w) / (hi - lo)) * (H - PAD.top - PAD.bottom)
  let d = `M ${x(first.at)} ${y(first.ftpW)}`
  for (const e of history.slice(1)) d += ` H ${x(e.at)} V ${y(e.ftpW)}`
  d += ` H ${x(t1)}`
  const label = `FTP from ${first.ftpW} W on ${formatDay(first.at)} to ${last.ftpW} W on ${formatDay(last.at)}`
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className="h-40 w-full text-accent">
      <g className="fill-current text-muted text-[11px]">
        <text x={PAD.left - 8} y={y(Math.max(...watts)) + 4} textAnchor="end">{Math.max(...watts)}</text>
        {Math.min(...watts) !== Math.max(...watts) ? <text x={PAD.left - 8} y={y(Math.min(...watts)) + 4} textAnchor="end">{Math.min(...watts)}</text> : null}
        <text x={PAD.left} y={H - 6}>{formatDay(t0)}</text>
        <text x={W - PAD.right} y={H - 6} textAnchor="end">Today</text>
      </g>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
      {history.map((e) => <circle key={e.at} cx={x(e.at)} cy={y(e.ftpW)} r="4" fill="currentColor" />)}
    </svg>
  )
}

// The FTP over time on the profile: a chart from two changes on, and the latest changes as a list.
export function FtpHistory({ history, now }: { history: FtpEntry[]; now: number }) {
  if (history.length === 0) return <p className="text-sm text-muted">Each FTP change and FTP test result shows up here.</p>
  return (
    <div className="flex flex-col gap-4">
      {history.length > 1 ? <Chart history={history} now={now} /> : null}
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {history.slice(-SHOWN).reverse().map((e) => (
          <li key={e.at} className="grid grid-cols-[minmax(0,1fr)_5rem_9rem] items-center gap-3 px-3 py-2">
            <span className="text-muted">{formatDay(e.at)}</span>
            <span className="text-right font-numeric font-semibold">{e.ftpW} W</span>
            <span className="text-right text-sm text-muted">{SOURCE[e.source]}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
