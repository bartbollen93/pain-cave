import { useEffect, useRef, useState } from 'react'
import { powerZone } from '../../metrics/zones'
import type { Block, Workout } from '../../workout/types'
import { BUTTON_DANGER_SOLID, BUTTON_GHOST, BUTTON_PRIMARY, BUTTON_SECONDARY } from './buttons'
import { Popup, PopupClose } from './Popup'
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

const SIZE = 'min-h-12 w-full whitespace-nowrap rounded-xl px-6 text-lg font-semibold sm:w-auto'

// The zone colour of a block row. A ramp takes its higher end; a free block has none.
function blockZoneClass(b: Block): string {
  if (b.kind === 'free') return 'bg-muted'
  return ZONE_BG[powerZone(b.kind === 'ramp' ? Math.max(b.powerLow, b.powerHigh) : b.power)]
}

// The popup behind a workout card: the profile, the description and every block with its target, and a Ride button.
export function WorkoutDialog({ workout, ftp, rideDisabled, rideHint, onRide, onDelete, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  // The block under the mouse, in the list or in the profile; both show it.
  const [active, setActive] = useState<number | null>(null)
  const rowRefs = useRef<(HTMLLIElement | null)[]>([])
  // A bar under the mouse brings its row into view, since only the block list scrolls.
  function activateFromProfile(i: number | null) {
    setActive(i)
    if (i !== null) rowRefs.current[i]?.scrollIntoView?.({ block: 'nearest' })
  }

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

  return (
    <Popup
      title={workout.name}
      subtitle={`${Math.round(workout.totalSec / 60)} min, ${workout.blocks.length} ${workout.blocks.length === 1 ? 'block' : 'blocks'}, FTP ${ftp} W`}
      closeLabel="Close details"
      part="workout-detail"
      backdropTestId="workout-backdrop"
      focusRef={confirming ? cancelRef : closeRef}
      onClose={onClose}
    >
      <>
        {workout.description ? <p className="text-base">{workout.description}</p> : null}
        <WorkoutProfile workout={workout} ftp={ftp} active={active} onActive={activateFromProfile} />
        {/* Only the block list scrolls, so the name, the profile and the buttons stay in view on a low screen. */}
        <ol aria-label="Blocks" data-part="block-list" className="flex min-h-0 shrink flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {workout.blocks.map((b, i) => (
            <li key={i} ref={(el) => { rowRefs.current[i] = el }} data-active={active === i ? 'true' : undefined}
              onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
              className={`flex items-center gap-3 px-4 py-2.5 text-base transition-colors duration-150 motion-reduce:transition-none ${active === i ? 'bg-fg/10' : ''}`}>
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
            <PopupClose buttonRef={closeRef} className={`${BUTTON_SECONDARY} ${SIZE}`}>
              Close
            </PopupClose>
            {rideHint ? <span className="text-sm text-muted sm:mr-auto">{rideHint}</span> : null}
            {onDelete ? (
              <button type="button" className={`${BUTTON_GHOST} ${SIZE} ${rideHint ? '' : 'sm:mr-auto'}`} aria-label={`Delete ${workout.name}`} onClick={() => setConfirming(true)}>
                Delete
              </button>
            ) : null}
          </div>
        )}
      </>
    </Popup>
  )
}
