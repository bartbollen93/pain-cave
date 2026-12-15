// How hard the trainer holds the ERG target: in full, easing back in after a pause (soft start), or eased off because
// the cadence collapsed (bailout). The workout target itself never changes; the controller multiplies the power it
// sends by assistFactor.

// The soft start begins at this share of the target and reaches the full target after SOFT_START_SEC, in whole seconds.
export const SOFT_START_FROM = 0.5
export const SOFT_START_SEC = 10

// Under BAILOUT_BELOW_RPM for BAILOUT_AFTER_MS eases the trainer off to SOFT_START_FROM of the target. At or above
// RECOVER_FROM_RPM for RECOVER_AFTER_MS ends it with a soft start. A missing cadence counts as 0.
export const BAILOUT_BELOW_RPM = 50
export const BAILOUT_AFTER_MS = 3000
export const RECOVER_FROM_RPM = 70
export const RECOVER_AFTER_MS = 2000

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

export function stepAssist(a: ErgAssist, now: number, cadence: number | null, opts: AssistOptions): ErgAssist {
  const rpm = cadence ?? 0
  if (a.phase === 'bailout') {
    if (rpm < RECOVER_FROM_RPM) return a.highSince === null ? a : { ...a, highSince: null }
    const highSince = a.highSince ?? now
    if (now - highSince >= RECOVER_AFTER_MS) return softStart(now, opts.softStart)
    return a.highSince === highSince ? a : { ...a, highSince }
  }
  let next = a
  if (next.phase === 'soft-start' && now - next.since >= SOFT_START_SEC * 1000) next = normalAssist()
  if (!opts.bailout) return next
  if (rpm >= BAILOUT_BELOW_RPM) return next.lowSince === null ? next : { ...next, lowSince: null }
  const lowSince = next.lowSince ?? now
  if (now - lowSince >= BAILOUT_AFTER_MS) return { phase: 'bailout', since: now, lowSince: null, highSince: null }
  return next.lowSince === lowSince ? next : { ...next, lowSince }
}
