import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { powerZone } from '../../metrics/zones'
import type { Block, Workout } from '../../workout/types'
import { BUTTON_DANGER_SOLID, BUTTON_GHOST, BUTTON_PRIMARY, BUTTON_SECONDARY } from './buttons'
import { blockTarget, clockText } from './profileBars'
import { WorkoutProfile } from './WorkoutProfile'
import { ZONE_BG } from './zoneClasses'

type Props = {
  workout: Workout
  ftp: number
  rideDisabled: boolean
  // Why Ride is off ("Connect the trainer to ride."), or null.
  rideHint: string | null
  onRide: () => void
  // Deletes the workout; absent for a built-in one. A rejection keeps the popup open with an error.
  onDelete?: () => Promise<void>
  onClose: () => void
}

const FOCUSABLE = 'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
const SIZE = 'min-h-12 w-full whitespace-nowrap rounded-xl px-6 text-lg font-semibold sm:w-auto'
// The closing animation; the classes below use the same 140ms.
const POPUP_OUT_MS = 140

function reducedMotion(): boolean {
  // Without matchMedia (tests, old browsers) there is nothing to animate with, so the popup closes at once.
  return typeof window === 'undefined' || typeof window.matchMedia !== 'function'
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// The zone colour of a block row. A ramp takes its higher end; a free block has none.
function blockZoneClass(b: Block): string {
  if (b.kind === 'free') return 'bg-muted'
  return ZONE_BG[powerZone(b.kind === 'ramp' ? Math.max(b.powerLow, b.powerHigh) : b.power)]
}

// The popup behind a workout card: the profile, the description and every block with its target, and a Ride button.
export function WorkoutDialog({ workout, ftp, rideDisabled, rideHint, onRide, onDelete, onClose }: Props) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  // Closing plays the out animation first; the parent unmounts the popup after it.
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
  }, [])

  function requestClose() {
    if (closing) return
    if (reducedMotion()) {
      onClose()
      return
    }
    setClosing(true)
    closeTimer.current = setTimeout(onClose, POPUP_OUT_MS)
  }

  // Focus that lands outside the popup comes back to Close, or to Cancel during the confirm step.
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const dialog = dialogRef.current
      if (dialog && e.target instanceof Node && !dialog.contains(e.target)) (closeRef.current ?? cancelRef.current)?.focus()
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [])

  // Close takes focus on open; the confirm step puts it on Cancel and going back returns it to Close.
  useEffect(() => {
    ;(confirming ? cancelRef : closeRef).current?.focus()
  }, [confirming])

  async function remove() {
    if (!onDelete) return
    setDeleting(true)
    setDeleteFailed(false)
    try {
      await onDelete()
    } catch {
      setDeleting(false)
      setDeleteFailed(true)
      setConfirming(false)
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      requestClose()
      return
    }
    if (e.key !== 'Tab' || !dialogRef.current) return
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (items.length === 0) return
    e.preventDefault()
    const i = items.indexOf(document.activeElement as HTMLElement)
    const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length
    items[next].focus()
  }

  return (
    <div
      data-testid="workout-backdrop"
      data-state={closing ? 'closing' : 'open'}
      className={`fixed inset-0 z-40 flex items-center justify-center bg-bg/70 px-4 py-6 backdrop-blur-[2px] ${closing
        ? 'pointer-events-none motion-safe:animate-[backdrop-out_140ms_ease-in_forwards]'
        : 'motion-safe:animate-[backdrop-in_180ms_ease-out]'}`}
      onClick={e => {
        if (e.target === e.currentTarget) requestClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-part="workout-detail"
        data-state={closing ? 'closing' : 'open'}
        onKeyDown={onKeyDown}
        className={`theme-card flex max-h-full w-full max-w-2xl flex-col gap-5 overflow-hidden rounded-[20px] bg-panel p-6 text-fg sm:p-8 ${closing
          ? 'motion-safe:animate-[popup-out_140ms_ease-in_forwards]'
          : 'motion-safe:animate-[popup-in_180ms_ease-out]'}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={titleId} className="text-[28px] font-semibold leading-tight">{workout.name}</h2>
            <p className="text-base text-muted">
              {`${Math.round(workout.totalSec / 60)} min, ${workout.blocks.length} ${workout.blocks.length === 1 ? 'block' : 'blocks'}, FTP ${ftp} W`}
            </p>
          </div>
          {/* The usual way out of a popup, top right. Close at the bottom stays, and keeps the first focus. */}
          <button type="button" className={`${BUTTON_GHOST} -mr-2 -mt-1 inline-flex size-10 shrink-0 items-center justify-center rounded-[10px]`}
            aria-label="Close details" onClick={requestClose}>
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor"
              strokeWidth={2} strokeLinecap="round">
              <path d="M6 6 L18 18 M18 6 L6 18" />
            </svg>
          </button>
        </div>
        {workout.description ? <p className="text-base">{workout.description}</p> : null}
        <WorkoutProfile workout={workout} ftp={ftp} />
        {/* Only the block list scrolls, so the name, the profile and the buttons stay in view on a low screen. */}
        <ol aria-label="Blocks" data-part="block-list" className="flex min-h-0 shrink flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {workout.blocks.map((b, i) => (
            <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-base">
              <span aria-hidden="true" className={`size-3 shrink-0 rounded-sm ${blockZoneClass(b)}`} />
              <span className="w-16 shrink-0 font-numeric tabular-nums">{clockText(b.durationSec)}</span>
              <span className="min-w-0 grow">{blockTarget(b, ftp)}</span>
              {b.cadence ? <span className="shrink-0 text-sm text-muted">{`${b.cadence.low} to ${b.cadence.high} rpm`}</span> : null}
            </li>
          ))}
        </ol>
        {deleteFailed ? <p role="alert" className="shrink-0 text-base font-semibold text-out">Could not delete the workout</p> : null}
        {confirming ? (
          <div role="group" aria-label={`Delete ${workout.name}`} className="flex shrink-0 flex-col gap-3 sm:flex-row-reverse sm:items-center">
            <button type="button" className={`${BUTTON_DANGER_SOLID} ${SIZE}`} disabled={deleting} onClick={() => void remove()}>
              Yes, delete
            </button>
            <button type="button" ref={cancelRef} className={`${BUTTON_SECONDARY} ${SIZE}`} disabled={deleting} onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <span className="text-base text-muted sm:mr-auto">Delete this workout?</span>
          </div>
        ) : (
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row-reverse sm:items-center">
            <button type="button" className={`${BUTTON_PRIMARY} ${SIZE} sm:min-w-36`} aria-label={`Ride ${workout.name}`} disabled={rideDisabled} onClick={onRide}>
              Ride
            </button>
            <button type="button" ref={closeRef} className={`${BUTTON_SECONDARY} ${SIZE}`} onClick={requestClose}>
              Close
            </button>
            {rideHint ? <span className="text-sm text-muted sm:mr-auto">{rideHint}</span> : null}
            {onDelete ? (
              <button type="button" className={`${BUTTON_GHOST} ${SIZE} ${rideHint ? '' : 'sm:mr-auto'}`} aria-label={`Delete ${workout.name}`} onClick={() => setConfirming(true)}>
                Delete
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
