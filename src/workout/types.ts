// `note` is a short instruction from the plan ("cadence 105 to 110"), read out by the spoken cues.
export type Block =
  | { kind: 'steady'; durationSec: number; power: number; note?: string } // fraction of FTP
  | { kind: 'ramp'; durationSec: number; powerLow: number; powerHigh: number; note?: string }
  | { kind: 'free'; durationSec: number; note?: string; ftpTest?: true } // ftpTest marks the block the FTP is read from

export type Workout = {
  id: string
  name: string
  description: string
  blocks: Block[]
  totalSec: number
}
