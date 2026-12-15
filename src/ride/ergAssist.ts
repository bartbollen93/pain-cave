// How hard the trainer holds the ERG target: in full, easing back in after a pause (soft start), or eased off because
// the cadence collapsed (bailout). The workout target itself never changes; the controller multiplies the power it
// sends by assistFactor.

// The soft start begins at this share of the target and reaches the full target after SOFT_START_SEC, in whole seconds.
export const SOFT_START_FROM = 0.5
export const SOFT_START_SEC = 10

export type ErgAssist = {
  phase: 'normal' | 'soft-start' | 'bailout'
  // When the current phase began.
  since: number
  // Since when the cadence has been under the bailout threshold, and at or above the recovery threshold.
  lowSince: number | null
  highSince: number | null
}

export type AssistOptions = { bailout: boolean; softStart: boolean }

export function normalAssist(): ErgAssist {
  return { phase: 'normal', since: 0, lowSince: null, highSince: null }
}

export function softStart(now: number, enabled: boolean): ErgAssist {
  return enabled ? { phase: 'soft-start', since: now, lowSince: null, highSince: null } : normalAssist()
}

export function assistFactor(a: ErgAssist, now: number): number {
  if (a.phase === 'normal') return 1
  if (a.phase === 'bailout') return SOFT_START_FROM
  const steps = Math.min(SOFT_START_SEC, Math.floor(Math.max(0, now - a.since) / 1000))
  return steps >= SOFT_START_SEC ? 1 : SOFT_START_FROM + ((1 - SOFT_START_FROM) * steps) / SOFT_START_SEC
}

export function stepAssist(a: ErgAssist, now: number, _cadence: number | null, _opts: AssistOptions): ErgAssist {
  if (a.phase === 'soft-start' && now - a.since >= SOFT_START_SEC * 1000) return normalAssist()
  return a
}
