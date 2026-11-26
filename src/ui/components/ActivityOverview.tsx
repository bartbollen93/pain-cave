import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { downsample, formatDateTime, formatDay, formatDuration, rideStats } from '../../metrics/rideStats'
import { powerZone } from '../../metrics/zones'
import { deleteRide, getSamples, listRides, patchRideIfExists, type Ride } from '../../storage/rides'
import { CARD, DANGER, LABEL, LIST, SECONDARY, TITLE_ROW } from '../screens/startStyles'
import { ZONE_BG } from './zoneClasses'

const SHOWN = 10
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
    <div aria-hidden="true" data-testid="spark" className="flex h-8 w-32 shrink-0 items-end overflow-hidden">
      {perMin.map((w, i) => (
        <div key={i} className={ZONE_BG[powerZone(ftp > 0 ? w / ftp : 0)]} style={{ flex: '1 1 0', minWidth: 1, height: `${Math.max(6, (w / top) * 100)}%` }} />
      ))}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex flex-col">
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
  const yesRef = useRef<HTMLButtonElement>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (confirm) yesRef.current?.focus()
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
    <li className={`${CARD} flex items-center gap-4 max-sm:flex-col max-sm:items-stretch`}>
      <button
        type="button"
        aria-label={`Open ride ${label}`}
        aria-describedby={statsId}
        onClick={() => onOpen(ride)}
        className="group flex min-w-0 flex-grow cursor-pointer flex-wrap items-center gap-x-6 gap-y-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        <span className="flex min-w-48 flex-col gap-1">
          <span className="text-lg font-semibold group-hover:text-accent">{ride.name}</span>
          <span className="text-sm text-muted">{formatDateTime(ride.startedAt)}</span>
        </span>
        <span id={statsId} className="flex flex-wrap gap-x-6 gap-y-2">
          <Stat label="Time" value={formatDuration(ride.durationSec)} />
          <Stat label="Distance" value={stats ? `${(stats.distanceM / 1000).toFixed(1)} km` : dash} />
          <Stat label="Avg power" value={stats?.avgPowerW != null ? `${stats.avgPowerW} W` : dash} />
          <Stat label="Avg HR" value={stats?.avgHr != null ? `${stats.avgHr} bpm` : dash} />
          {stats?.hrDriftPct != null ? <Stat label="HR drift" value={`${stats.hrDriftPct}%`} /> : null}
        </span>
        {stats && stats.powerPerMin.length > 0 ? <Sparkline perMin={stats.powerPerMin} ftp={ftp} /> : <span className="h-8 w-32 shrink-0" aria-hidden="true" />}
      </button>
      {error ? <span role="alert" className="text-sm text-out">{error}</span> : null}
      {confirm ? (
        <div role="group" aria-label={`Delete ride ${label}`} className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">Delete this ride?</span>
          <button type="button" ref={yesRef} className={DANGER} onClick={() => void remove()}>Yes, delete</button>
          <button type="button" className={SECONDARY} onClick={() => { restoreFocus.current = true; setConfirm(false) }}>Cancel</button>
        </div>
      ) : (
        <button type="button" ref={deleteRef} className={SECONDARY} aria-label={`Delete ride ${label}`} onClick={() => setConfirm(true)}>Delete</button>
      )}
    </li>
  )
}

export function ActivityOverview({ ftp, onOpen = () => {} }: { ftp: number; onOpen?: (r: Ride) => void }) {
  const [rides, setRides] = useState<Ride[] | null>(null)
  const [all, setAll] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const load = useCallback(async () => {
    const list = await listRides()
    setRides(list.filter((r) => r.status === 'done' && r.durationSec > 0).sort((a, b) => b.startedAt - a.startedAt))
  }, [])
  useEffect(() => {
    let live = true
    void listRides().then((list) => {
      if (live) setRides(list.filter((r) => r.status === 'done' && r.durationSec > 0).sort((a, b) => b.startedAt - a.startedAt))
    })
    return () => { live = false }
  }, [])
  if (rides === null) return null
  const visible = all ? rides : rides.slice(0, SHOWN)
  return (
    <section aria-labelledby="activities-title" className="flex flex-col gap-3">
      <div className={TITLE_ROW}>
        <h2 id="activities-title" ref={heading} tabIndex={-1} className={`${LABEL} outline-none`}>Activities</h2>
        {rides.length > SHOWN ? (
          <button type="button" className={SECONDARY} aria-expanded={all} onClick={() => setAll((a) => !a)}>
            {all ? 'Show fewer' : 'Show all'}
          </button>
        ) : null}
      </div>
      {rides.length === 0 ? (
        <p className={`${CARD} text-muted`}>No rides yet. Your finished rides show up here.</p>
      ) : (
        <ul className={LIST}>
          {visible.map((r) => <Row key={r.id} ride={r} ftp={ftp} onOpen={onOpen} onDeleted={() => void load().then(() => heading.current?.focus())} />)}
        </ul>
      )}
    </section>
  )
}
