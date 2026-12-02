import type { FtpTestResult } from '../../ftpTest/ftpTest'
import type { BlockScore } from '../../metrics/blockScore'
import { formatDuration } from '../../metrics/rideStats'
import type { Ride } from '../../storage/rides'
import { BUTTON_PRIMARY } from './buttons'
import { RecordsHeld } from './PersonalRecords'
import { UploadLinks } from './UploadLinks'
import type { RideReportStats } from './useRideReport'

// What a finished ride shows, on the summary after the ride and in the activity popup: the stats, the records it
// holds, the interval table, and the .fit download with the Strava and Garmin links.

function Stat({ label, value, unit, className = '' }: { label: string; value: string; unit?: string; className?: string }) {
  return (
    <div className={`theme-card rounded-2xl p-5 ${className}`} aria-label={label}>
      <div className="text-sm text-muted">{label}</div>
      <div className="theme-big font-numeric text-5xl font-semibold text-fg">
        {value}
        {unit && value !== '--' ? <>{' '}<span className="text-xl text-muted">{unit}</span></> : null}
      </div>
    </div>
  )
}

// Under 5 % decoupling is the usual sign that the aerobic base holds the effort.
const DRIFT_OK_PCT = 5

const cell = 'px-3 py-2 text-right font-numeric'
const dash = (v: number | null, unit = '') => (v === null ? '--' : `${v}${unit}`)

// "105 to 110, 85%", or a dash for a block without a range or without judged seconds.
function cadenceCell(b: BlockScore): string {
  if (b.cadenceRange === null || b.cadenceInRangePct === null) return '--'
  return `${b.cadenceRange[0]} to ${b.cadenceRange[1]}, ${b.cadenceInRangePct}%`
}

function Intervals({ blocks, drift, bg }: { blocks: BlockScore[]; drift: number | null; bg: string }) {
  // Only rides with cadence targets get the column, so older rides and power-only workouts look as before.
  const hasCadence = blocks.some((b) => b.cadenceRange !== null)
  return (
    <section aria-label="Intervals" className={`theme-card flex flex-col gap-3 rounded-2xl p-5 ${bg}`}>
      <div className="text-sm text-muted">Intervals</div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-normal">Block</th>
              <th scope="col" className={`${cell} font-normal`}>Time</th>
              <th scope="col" className={`${cell} font-normal`}>Target</th>
              <th scope="col" className={`${cell} font-normal`}>Avg power</th>
              <th scope="col" className={`${cell} font-normal`}>On target</th>
              {hasCadence ? <th scope="col" className={`${cell} font-normal`}>Cadence</th> : null}
              <th scope="col" className={`${cell} font-normal`}>Avg HR</th>
              <th scope="col" className={`${cell} font-normal`}>HR drift</th>
            </tr>
          </thead>
          <tbody>
            {blocks.map((b, i) => (
              <tr key={i} className="border-t border-border">
                <td className="px-3 py-2">{b.block + 1}</td>
                <td className={cell}>{formatDuration(b.sec)}</td>
                <td className={cell}>{b.targetW === null ? 'free' : `${b.targetW} W`}</td>
                <td className={cell}>{dash(b.avgW, ' W')}</td>
                <td className={cell}>{dash(b.onTargetPct, '%')}</td>
                {hasCadence ? <td className={cell}>{cadenceCell(b)}</td> : null}
                <td className={cell}>{dash(b.avgHr)}</td>
                <td className={cell}>{dash(b.driftPct, '%')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {drift !== null ? (
        <p data-part="drift" className="text-sm text-muted">
          Heart rate drift on the long steady blocks: <strong className="text-fg">{drift}%</strong>.{' '}
          {drift < DRIFT_OK_PCT ? 'Under 5%: your aerobic base holds this effort.' : 'Over 5%: this effort is still above what your aerobic base holds for this long.'}
        </p>
      ) : null}
    </section>
  )
}

const show = (v: number | null | undefined) => (v == null ? '--' : String(v))

// ftpResult: shown as a stat card; null when the ride had no FTP test or the result shows in its own popup.
// raised: inside a popup, whose panel colour the cards would otherwise disappear into.
export function RideStats({ ride, stats, ftpResult, raised = false }: {
  ride: Ride; stats: RideReportStats | null; ftpResult: FtpTestResult | null; raised?: boolean
}) {
  const bg = raised ? 'bg-panel-raised' : 'bg-panel'
  return (
    <>
      <div className={`theme-card rounded-2xl p-5 ${bg}`} aria-label="Time">
        <div className="text-sm text-muted">Time</div>
        <div className="theme-big font-numeric text-6xl font-semibold">{formatDuration(ride.durationSec)}</div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
        <Stat className={`sm:col-span-2 ${bg}`} label="Average power" value={show(stats?.avgPower)} unit="W" />
        <Stat className={`sm:col-span-2 ${bg}`} label="Normalised power" value={show(stats?.np)} unit="W" />
        <Stat className={`sm:col-span-2 ${bg}`} label="Average heart rate" value={show(stats?.avgHr)} unit="bpm" />
        <Stat className={`sm:col-span-3 ${bg}`} label="Distance" value={stats ? stats.distanceKm.toFixed(1) : '--'} unit="km" />
        <Stat className={`sm:col-span-3 ${bg}`} label="Avg speed" value={stats?.avgSpeedKmh == null ? '--' : stats.avgSpeedKmh.toFixed(1)} unit="km/h" />
        {ftpResult ? (
          <Stat
            className={`sm:col-span-6 ${bg}`}
            label="FTP test"
            value={ftpResult.complete ? String(ftpResult.ftpW) : `Not complete (${formatDuration(ftpResult.seconds)})`}
            unit={ftpResult.complete ? 'W' : undefined}
          />
        ) : null}
      </div>
      <RecordsHeld rideId={ride.id} raised={raised} />
      {stats && stats.blocks.length > 0 ? <Intervals blocks={stats.blocks} drift={stats.drift} bg={bg} /> : null}
    </>
  )
}

// Download .fit, Strava and Garmin. They take one column each of a 3-column grid set by the caller.
// compact: a popup on a phone keeps the three in one row, so the download says ".fit" and the padding is narrow.
export function ExportButtons({ onDownload, disabled, compact = false }: { onDownload: () => void; disabled: boolean; compact?: boolean }) {
  return (
    <>
      <button type="button" onClick={onDownload} disabled={disabled} aria-label="Download .fit"
        className={`${BUTTON_PRIMARY} whitespace-nowrap rounded-2xl py-3 font-semibold ${compact ? 'px-2 sm:px-6' : 'px-6'}`}>
        {compact ? <><span className="sm:hidden">.fit</span><span className="max-sm:hidden">Download .fit</span></> : 'Download .fit'}
      </button>
      <UploadLinks compact={compact} />
    </>
  )
}
