import { validCadence, type Block, type Workout } from './types'

// The next open session of the training plan, as the workdesk endpoint (/api/training/ride) serves it.
export type PlannedRide = { planId: string; date: string; workout: Workout }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const note = (v: unknown) => (typeof v === 'string' && v.trim() ? { note: v.trim().slice(0, 200) } : {})

function block(v: unknown): Block | null {
  const b = v as Record<string, unknown> | null
  if (!b || !isNum(b.durationSec) || b.durationSec <= 0) return null
  // A bad cadence range is dropped and the block kept, like a bad note.
  const range = validCadence(b.cadence)
  const extra = { ...note(b.note), ...(range ? { cadence: range } : {}) }
  if (b.kind === 'free') return { kind: 'free', durationSec: b.durationSec, ...extra }
  if (b.kind === 'steady' && isNum(b.power) && b.power > 0 && b.power < 3) {
    return { kind: 'steady', durationSec: b.durationSec, power: b.power, ...extra }
  }
  return null
}

// Checks every field the ride uses: a plan answer that does not fit is no ride, not a broken ride screen.
export function parsePlannedRide(json: unknown): PlannedRide | null {
  const ride = (json as { ride?: unknown } | null)?.ride as Record<string, unknown> | null | undefined
  if (!ride) return null
  const w = ride.workout as Record<string, unknown> | undefined
  if (typeof ride.planId !== 'string' || typeof ride.date !== 'string' || !w || typeof w.name !== 'string' || !Array.isArray(w.blocks)) return null
  const blocks = w.blocks.map(block)
  if (blocks.length === 0 || blocks.some((b) => b === null)) return null
  const valid = blocks as Block[]
  return {
    planId: ride.planId,
    date: ride.date,
    workout: {
      id: typeof w.id === 'string' ? w.id : `plan-${ride.planId}`,
      name: w.name,
      description: typeof w.description === 'string' ? w.description : '',
      blocks: valid,
      totalSec: valid.reduce((sum, b) => sum + b.durationSec, 0),
    },
  }
}

export async function fetchPlannedRide(url: string, signal?: AbortSignal): Promise<PlannedRide | null> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`The training plan answered ${res.status}`)
  return parsePlannedRide(await res.json())
}

const pad = (n: number) => String(n).padStart(2, '0')
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
