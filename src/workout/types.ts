export type Block =
  | { kind: 'steady'; durationSec: number; power: number } // fraction of FTP
  | { kind: 'ramp'; durationSec: number; powerLow: number; powerHigh: number }
  | { kind: 'free'; durationSec: number; ftpTest?: true } // ftpTest marks the block the FTP is read from

export type Workout = {
  id: string
  name: string
  description: string
  blocks: Block[]
  totalSec: number
}
