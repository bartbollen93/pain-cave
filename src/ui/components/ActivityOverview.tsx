import { useCallback, useEffect, useId, useRef, useState, type RefObject } from 'react'
import { downsample, formatDateTime, formatDay, formatDuration, rideStats } from '../../metrics/rideStats'
import { powerZone } from '../../metrics/zones'
import { deleteRide, getSamples, listRides, patchRideIfExists, type Ride } from '../../storage/rides'
import { CARD, DANGER, GHOST, LABEL, LIST_CARD, SECONDARY, TITLE_ROW } from '../screens/startStyles'
import { ZONE_BG } from './zoneClasses'

const SHOWN = 5
const MAX_BARS = 64
const MAX_PARALLEL = 3

// Older rides compute their stats from samples; at most MAX_PARALLEL run at once, however long the list is.
let running = 0
const waiting: (() => void)[] = []
async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((go) => waiting.push(go))
  running++
  try {
    return await job()
  } finally {
    running--
    waiting.shift()?.()
  }
}

// Per-minute bars in power zone colours. Decorative: the average power is in the row text.
function Sparkline({ perMin: all, ftp }: { perMin: number[]; ftp: number }) {
  const perMin = downsample(all, MAX_BARS)
  const top = Math.max(ftp * 1.3, ...perMin)
  return (
    <div aria-hidden="true" data-testid="spark" className="flex h-8 w-full min-w-32 items-end overflow-hidden">
      {perMin.map((w, i) => (
        <div key={i} className={ZONE_BG[powerZone(ftp > 0 ? w / ftp : 0)]} style={{ flex: '1 1 0', minWidth: 1, height: `${Math.max(6, (w / top) * 100)}%` }} />
      ))}
    </div>
  )
}

// Every stat has the same width (a grid column on large screens), so the columns line up from one ride to the next.
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex w-24 min-w-0 flex-col lg:w-auto">
      <span className="text-xs text-muted">{label}</span>
      <span className="font-numeric text-xl font-semibold text-fg">{value}</span>
    </span>
  )
}

// Rides saved before the cache existed carry no statistics: they are computed from the samples, one row at a time.
function useStats(ride: Ride) {
  const cached = ride.distanceM !== undefined && ride.powerPerMin !== undefined
  const [computed, setComputed] = useState<ReturnType<typeof rideStats> | null>(null)
  useEffect(() => {
    if (cached) return
    let live = true
    limited(async () => {
      const stats = rideStats(await getSamples(ride.id))
      // Written once, so the next visit reads the cache. Only while the ride still exists: a delete meanwhile must stay a delete.
      await patchRideIfExists(ride.id, stats)
      return stats
    }).then((stats) => { if (live) setComputed(stats) }, () => {})
    return () => { live = false }
  }, [cached, ride.id])
  if (cached) return { avgPowerW: ride.avgPowerW ?? null, avgHr: ride.avgHr ?? null, distanceM: ride.distanceM!, powerPerMin: ride.powerPerMin!, hrDriftPct: ride.hrDriftPct ?? null }
  return computed
}

function Row({ ride, ftp, onOpen, onDeleted }: { ride: Ride; ftp: number; onOpen: (r: Ride) => void; onDeleted: () => void }) {
  const stats = useStats(ride)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const statsId = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    // Cancel takes the focus, not Yes: a second Enter must not delete the ride.
    if (confirm) cancelRef.current?.focus()
    else if (restoreFocus.current) {
      restoreFocus.current = false
      deleteRef.current?.focus()
    }
  }, [confirm])
  const label = `${ride.name}, ${formatDay(ride.startedAt)}`
  const dash = '--'
  async function remove() {
    try {
      await deleteRide(ride.id)
      onDeleted()
    } catch {
      restoreFocus.current = true
      setConfirm(false)
      setError('Could not delete the ride')
    }
  }
  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-4 max-sm:flex-col max-sm:items-stretch">
      <button
        type="button"
        aria-label={`Open ride ${label}`}
        aria-describedby={statsId}
        onClick={() => onOpen(ride)}
        // Large screens: one grid over the full width (name, five stats, the sparkline), so no row ends in empty space.
        className="group flex min-w-0 flex-grow cursor-pointer flex-wrap items-center gap-x-8 gap-y-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent lg:grid lg:grid-cols-[minmax(12rem,2fr)_repeat(5,minmax(4.5rem,1fr))_minmax(8rem,2fr)] lg:gap-x-6"
      >
        <span className="flex w-56 min-w-0 flex-col gap-1">
          <span className="truncate text-lg font-semibold group-hover:text-accent">{ride.name}</span>
          <span className="text-sm text-muted">{formatDateTime(ride.startedAt)}</span>
        </span>
        <span id={statsId} className="flex flex-wrap gap-x-4 gap-y-2 lg:contents">
          <Stat label="Time" value={formatDuration(ride.durationSec)} />
          <Stat label="Distance" value={stats ? `${(stats.distanceM / 1000).toFixed(1)} km` : dash} />
          <Stat label="Avg power" value={stats?.avgPowerW != null ? `${stats.avgPowerW} W` : dash} />
          <Stat label="Avg HR" value={stats?.avgHr != null ? `${stats.avgHr} bpm` : dash} />
          {/* The slot stays when a ride has no drift, so the sparkline lines up on every row. */}
          {stats?.hrDriftPct != null ? <Stat label="HR drift" value={`${stats.hrDriftPct}%`} /> : <span className="w-24 lg:w-auto" aria-hidden="true" />}
        </span>
        {stats && stats.powerPerMin.length > 0 ? <Sparkline perMin={stats.powerPerMin} ftp={ftp} /> : <span className="h-8 w-32 lg:w-full" aria-hidden="true" />}
      </button>
      {error ? <span role="alert" className="text-sm text-out">{error}</span> : null}
      {/* Delete keeps its place while the question is open, hidden, so the stats and the sparkline do not shift. */}
      <button type="button" ref={deleteRef} className={`${GHOST} ${confirm ? 'invisible' : ''}`} aria-hidden={confirm || undefined}
        tabIndex={confirm ? -1 : undefined} aria-label={`Delete ride ${label}`} onClick={() => setConfirm(true)}>Delete</button>
      {confirm ? (
        // Its own line under the stats, so the row keeps its columns and the buttons stay side by side.
        <div role="group" aria-label={`Delete ride ${label}`} className="flex basis-full flex-nowrap items-center justify-end gap-2">
          <span className="text-sm text-muted">Delete this ride?</span>
          <button type="button" className={DANGER} onClick={() => void remove()}>Yes, delete</button>
          <button type="button" ref={cancelRef} className={SECONDARY} onClick={() => { restoreFocus.current = true; setConfirm(false) }}>Cancel</button>
        </div>
      ) : null}
    </li>
  )
}

const isListed = (r: Ride) => r.status === 'done' && r.durationSec > 0

// Finished rides, newest first; null until the first load is in.
function useRides() {
  const [rides, setRides] = useState<Ride[] | null>(null)
  const load = useCallback(async () => {
    const list = await listRides()
    setRides(list.filter(isListed).sort((a, b) => b.startedAt - a.startedAt))
  }, [])
  useEffect(() => {
    let live = true
    void listRides().then((list) => {
      if (live) setRides(list.filter(isListed).sort((a, b) => b.startedAt - a.startedAt))
    })
    return () => { live = false }
  }, [])
  return { rides, load }
}

const EMPTY = 'No rides yet. Your finished rides show up here.'

// The latest rides on the home screen. Older ones are on the Activities screen, so the home screen keeps its height.
export function ActivityOverview({ ftp, onOpen = () => {}, limit = SHOWN, onShowAll }: {
  ftp: number; onOpen?: (r: Ride) => void; limit?: number; onShowAll?: () => void
}) {
  const { rides, load } = useRides()
  const heading = useRef<HTMLHeadingElement>(null)
  if (rides === null) return null
  return (
    <section aria-labelledby="activities-title" className="flex flex-col gap-3">
      <div className={TITLE_ROW}>
        <h2 id="activities-title" ref={heading} tabIndex={-1} className={`${LABEL} outline-none`}>Activities</h2>
        {rides.length > limit && onShowAll ? (
          <button type="button" className={SECONDARY} onClick={onShowAll}>All activities ({rides.length})</button>
        ) : null}
      </div>
      {rides.length === 0 ? (
        <p className={`${CARD} text-muted`}>{EMPTY}</p>
      ) : (
        <ul className={LIST_CARD}>
          {rides.slice(0, limit).map((r) => <Row key={r.id} ride={r} ftp={ftp} onOpen={onOpen} onDeleted={() => void load().then(() => heading.current?.focus())} />)}
        </ul>
      )}
    </section>
  )
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const monthOf = (ms: number) => {
  const d = new Date(ms)
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`
}

// Every finished ride, grouped by month. After a delete, focus goes to focusAfterDelete (the screen title).
export function ActivityList({ ftp, onOpen = () => {}, focusAfterDelete }: {
  ftp: number; onOpen?: (r: Ride) => void; focusAfterDelete?: RefObject<HTMLElement | null>
}) {
  const { rides, load } = useRides()
  if (rides === null) return null
  if (rides.length === 0) return <p className={`${CARD} text-muted`}>{EMPTY}</p>
  const months: { month: string; rides: Ride[] }[] = []
  for (const r of rides) {
    const month = monthOf(r.startedAt)
    if (months.at(-1)?.month === month) months.at(-1)!.rides.push(r)
    else months.push({ month, rides: [r] })
  }
  return (
    <div className="flex flex-col gap-8">
      {months.map(({ month, rides: inMonth }) => (
        <section key={month} aria-label={month} className="flex flex-col gap-3">
          <h2 className={LABEL}>{month} <span className="font-normal normal-case tracking-normal">({inMonth.length})</span></h2>
          <ul className={LIST_CARD}>
            {inMonth.map((r) => <Row key={r.id} ride={r} ftp={ftp} onOpen={onOpen} onDeleted={() => void load().then(() => focusAfterDelete?.current?.focus())} />)}
          </ul>
        </section>
      ))}
    </div>
  )
}
