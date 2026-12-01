// A cadence range in rpm the rider aims for during a block. It is shown and scored, never sent to the trainer.
export type CadenceRange = { low: number; high: number }

// `note` is a short instruction from the plan ("cadence 105 to 110"); it is kept with the block but not shown.
export type Block =
  | { kind: 'steady'; durationSec: number; power: number; note?: string; cadence?: CadenceRange } // fraction of FTP
  | { kind: 'ramp'; durationSec: number; powerLow: number; powerHigh: number; note?: string; cadence?: CadenceRange }
  // ftpTest marks the block the FTP is read from
  | { kind: 'free'; durationSec: number; note?: string; cadence?: CadenceRange; ftpTest?: true }

export type Workout = {
  id: string
  name: string
  description: string
  blocks: Block[]
  totalSec: number
}

const MIN_RPM = 30
const MAX_RPM = 150
const rpm = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= MIN_RPM && (v as number) <= MAX_RPM

// A range from outside (the plan, a .zwo file) is used only when both ends are whole rpm from 30 to 150, low first.
export function validCadence(v: unknown): CadenceRange | null {
  const r = v as Partial<CadenceRange> | null
  if (!r || typeof r !== 'object' || !rpm(r.low) || !rpm(r.high) || r.low > r.high) return null
  return { low: r.low, high: r.high }
}
