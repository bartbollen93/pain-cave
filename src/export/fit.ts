import { Encoder, Profile } from '@garmin/fitsdk'
import { averagePower } from '../metrics/power'
import type { Ride, RideSample } from '../storage/rides'

type Fields = Record<string, unknown>
const put = (enc: Encoder, num: number, f: Fields) => enc.onMesg(num, f as Parameters<Encoder['onMesg']>[1])

const avg = (xs: number[]): number | undefined => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined)
const present = (xs: (number | null)[]): number[] => xs.filter((x): x is number => x != null)

function defined(o: Fields): Fields {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null))
}

function stats(samples: RideSample[]) {
  return {
    avgPower: averagePower(samples.map((s) => s.watts)) ?? undefined,
    avgHeartRate: avg(present(samples.map((s) => s.hr))),
    avgCadence: avg(present(samples.map((s) => s.cadence))),
  }
}

// The label a Dutch Garmin device writes for an indoor ride, so Garmin Connect and Strava show the same tag.
const SPORT_LABEL = 'Indoor fietsen'

const pad = (n: number) => String(n).padStart(2, '0')

// 2026-11-26-Sweet Spot 2x20.fit. Characters a file system refuses, such as a slash in a workout name, become a dash.
export function fitFileName(ride: Ride): string {
  const d = new Date(ride.startedAt)
  const name = ride.name.replace(/[/\\:*?"<>|]/g, '-')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${name}.fit`
}

export function rideToFit(ride: Ride, samples: RideSample[]): Uint8Array {
  const at = (t: number) => new Date(ride.startedAt + t * 1000)
  const endT = samples.length ? samples[samples.length - 1].t + 1 : ride.durationSec
  const totalDistance = samples.length ? samples[samples.length - 1].distanceM : 0
  const enc = new Encoder()

  put(enc, Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'development', product: 1, timeCreated: at(0) })
  put(enc, Profile.MesgNum.SPORT, { sport: 'cycling', subSport: 'indoorCycling', name: SPORT_LABEL })
  put(enc, Profile.MesgNum.WORKOUT, { sport: 'cycling', subSport: 'indoorCycling', wktName: ride.name })

  for (const s of samples) {
    put(enc, Profile.MesgNum.RECORD, defined({
      timestamp: at(s.t),
      power: s.watts ?? undefined,
      cadence: s.cadence ?? undefined,
      heartRate: s.hr ?? undefined,
      speed: s.speedMs,
      distance: s.distanceM,
    }))
  }

  // A lap ends where the rider pressed lap and where the workout moves into another block, so Strava shows the blocks.
  const manual = new Set(ride.laps)
  const blockChanges = samples.filter((s, i) => i > 0 && (s.block ?? null) !== (samples[i - 1].block ?? null)).map((s) => s.t)
  const marks = [...new Set([...manual, ...blockChanges])].filter((t) => t > 0 && t < endT).sort((a, b) => a - b)
  const bounds = [0, ...marks, endT]
  for (let i = 0; i < bounds.length - 1; i++) {
    const [a, b] = [bounds[i], bounds[i + 1]]
    const lapTrigger = i === bounds.length - 2 ? 'sessionEnd' : manual.has(b) ? 'manual' : 'time'
    const part = samples.filter((s) => s.t >= a && s.t < b)
    const d0 = part.length ? part[0].distanceM : 0
    const d1 = part.length ? part[part.length - 1].distanceM : 0
    put(enc, Profile.MesgNum.LAP, defined({
      timestamp: at(b),
      startTime: at(a),
      totalElapsedTime: b - a,
      totalTimerTime: b - a,
      totalDistance: d1 - d0,
      sport: 'cycling',
      subSport: 'indoorCycling',
      lapTrigger,
      ...stats(part),
    }))
  }

  put(enc, Profile.MesgNum.SESSION, defined({
    timestamp: at(endT),
    startTime: at(0),
    totalElapsedTime: endT,
    totalTimerTime: endT,
    totalDistance,
    sport: 'cycling',
    subSport: 'indoorCycling',
    sportProfileName: SPORT_LABEL,
    firstLapIndex: 0,
    numLaps: bounds.length - 1,
    ...stats(samples),
  }))

  put(enc, Profile.MesgNum.ACTIVITY, {
    timestamp: at(endT),
    totalTimerTime: endT,
    numSessions: 1,
    type: 'manual',
    event: 'activity',
    eventType: 'stop',
  })

  return enc.close()
}
