import { useEffect, useMemo, useState } from 'react'
import { rideToFit } from '../../export/fit'
import { blockScores, rideDrift } from '../../metrics/blockScore'
import { distanceAndSpeed } from '../../metrics/distance'
import { averagePower, normalizedPower } from '../../metrics/power'
import { DEFAULT_SETTINGS, loadSettings } from '../../storage/settings'
import { getSamples, type Ride, type RideSample } from '../../storage/rides'

const pad = (n: number) => String(n).padStart(2, '0')

function fileName(ride: Ride): string {
  const d = new Date(ride.startedAt)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${ride.name}.fit`
}

// Blocks shorter than this (a 30 s surge, a skipped block) say little on their own.
const MIN_SCORED_SEC = 30

export type RideReportStats = NonNullable<ReturnType<typeof useRideReport>['stats']>

// The samples (given, or read from storage), the stats worked out from them, and the .fit download.
export function useRideReport(ride: Ride, given?: RideSample[]) {
  const [marginPct, setMarginPct] = useState(DEFAULT_SETTINGS.marginPct)
  useEffect(() => {
    let live = true
    loadSettings().then((s) => { if (live) setMarginPct(s.marginPct) }, () => {})
    return () => { live = false }
  }, [])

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
    return {
      avgPower: averagePower(samples.map((s) => s.watts)), np: np == null ? null : Math.round(np), avgHr: mean(hr),
      ...distanceAndSpeed(samples, ride.durationSec),
      blocks: blockScores(samples, marginPct).filter((b) => b.sec >= MIN_SCORED_SEC),
      drift: rideDrift(samples),
    }
  }, [samples, ride.durationSec, marginPct])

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

  return { samples, stats, download }
}

