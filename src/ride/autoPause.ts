// Pauses a ride when the rider stops pedalling and resumes it when they start again. The controller decides when it
// applies (an ERG block, a pause the rule made itself); this only watches the cadence. A missing cadence counts as 0.

export const AUTO_PAUSE_AFTER_MS = 5000
export const AUTO_RESUME_FROM_RPM = 40
export const AUTO_RESUME_AFTER_MS = 2000

export type AutoPauseState = {
  // Since when the rider has not pedalled (while riding), and has pedalled at the resume cadence (while paused).
  stillSince: number | null
  spinSince: number | null
}

export function idleAutoPause(): AutoPauseState {
  return { stillSince: null, spinSince: null }
}

export function stepAutoPause(
  s: AutoPauseState, now: number, cadence: number | null, riding: boolean,
): { state: AutoPauseState; action: 'pause' | 'resume' | null } {
  const rpm = cadence ?? 0
  if (riding) {
    if (rpm > 0) return { state: idleAutoPause(), action: null }
    const stillSince = s.stillSince ?? now
    if (now - stillSince >= AUTO_PAUSE_AFTER_MS) return { state: idleAutoPause(), action: 'pause' }
    return { state: { stillSince, spinSince: null }, action: null }
  }
  if (rpm < AUTO_RESUME_FROM_RPM) return { state: idleAutoPause(), action: null }
  const spinSince = s.spinSince ?? now
  if (now - spinSince >= AUTO_RESUME_AFTER_MS) return { state: idleAutoPause(), action: 'resume' }
  return { state: { stillSince: null, spinSince }, action: null }
}
