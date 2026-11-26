import { useEffect, useMemo, useState } from 'react'
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/buttons'
import { rideToFit } from '../../export/fit'
import { distanceAndSpeed } from '../../metrics/distance'
import { averagePower, normalizedPower } from '../../metrics/power'
import { getSamples, type Ride, type RideSample } from '../../storage/rides'

// loadReleaseFailed: the trainer did not confirm the last load release, so it may still hold a load.
type Props = { ride: Ride; samples?: RideSample[]; loadReleaseFailed?: boolean; onDone: () => void }

const pad = (n: number) => String(n).padStart(2, '0')

function formatTime(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

function fileName(ride: Ride): string {
  const d = new Date(ride.startedAt)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${ride.name}.fit`
}

function Stat({ label, value, unit, className = '' }: { label: string; value: string; unit?: string; className?: string }) {
  return (
    <div className={`theme-card rounded-2xl bg-panel p-5 ${className}`} aria-label={label}>
      <div className="text-sm text-muted">{label}</div>
      <div className="theme-big font-numeric text-5xl font-semibold text-fg">
        {value}
        {unit && value !== '--' ? <>{' '}<span className="text-xl text-muted">{unit}</span></> : null}
      </div>
    </div>
  )
}

export function SummaryScreen({ ride, samples: given, loadReleaseFailed = false, onDone }: Props) {
  const [loaded, setLoaded] = useState<RideSample[] | null>(null)
  useEffect(() => {
    if (given) return
    let live = true
    void getSamples(ride.id).then((s) => { if (live) setLoaded(s) })
    return () => { live = false }
  }, [given, ride.id])
  const samples = given ?? loaded

  const stats = useMemo(() => {
    if (!samples) return null
    const hr = samples.map((s) => s.hr).filter((h): h is number => h != null)
    const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
    const np = normalizedPower(samples.map((s) => s.watts ?? 0))
    return { avgPower: averagePower(samples.map((s) => s.watts)), np: np == null ? null : Math.round(np), avgHr: mean(hr), ...distanceAndSpeed(samples, ride.durationSec) }
  }, [samples, ride.durationSec])

  function download() {
    if (!samples) return
    const bytes = rideToFit(ride, samples)
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }))
    const a = document.createElement('a')
    a.href = url
    a.download = fileName(ride)
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const show = (v: number | null | undefined) => (v == null ? '--' : String(v))

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 bg-bg p-6 text-fg">
      <header>
        <h1 className="text-2xl font-semibold">{ride.name}</h1>
        <p className="text-muted">Ride complete</p>
      </header>
      {loadReleaseFailed ? (
        <div role="alert" className="rounded-2xl bg-out px-6 py-3 text-lg font-semibold text-on-zone">
          Load release failed, stop pedalling hard
        </div>
      ) : null}
      <div className="theme-card rounded-2xl bg-panel p-5" aria-label="Time">
        <div className="text-sm text-muted">Time</div>
        <div className="theme-big font-numeric text-6xl font-semibold">{formatTime(ride.durationSec)}</div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
        <Stat className="sm:col-span-2" label="Average power" value={show(stats?.avgPower)} unit="W" />
        <Stat className="sm:col-span-2" label="Normalised power" value={show(stats?.np)} unit="W" />
        <Stat className="sm:col-span-2" label="Average heart rate" value={show(stats?.avgHr)} unit="bpm" />
        <Stat className="sm:col-span-3" label="Distance" value={stats ? stats.distanceKm.toFixed(1) : '--'} unit="km" />
        <Stat className="sm:col-span-3" label="Avg speed" value={stats?.avgSpeedKmh == null ? '--' : stats.avgSpeedKmh.toFixed(1)} unit="km/h" />
      </div>
      <div className="flex gap-3">
        <button type="button" onClick={download} disabled={!samples} className={`${BUTTON_PRIMARY} rounded-2xl px-6 py-3 font-semibold`}>Download .fit</button>
        <button type="button" onClick={onDone} className={`${BUTTON_SECONDARY} rounded-2xl px-6 py-3`}>Done</button>
      </div>
    </main>
  )
}
