import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from './buttons'

// ready: before the first Start. paused: after Space. restored: a saved ride, loaded paused.
// disconnected: the trainer is gone, so only Reconnect and End ride are offered.
export type GateState = 'ready' | 'paused' | 'restored' | 'disconnected'

type Props = {
  state: GateState
  // Shown as the title in the ready state: the workout name or "Free ride".
  rideName: string
  // Ready state: the workout length and first block, then one line per device.
  lines: string[]
  // Paused and restored: elapsed time, and time left when there is a workout.
  elapsed: string
  left: string | null
  // The load release warning, kept visible while the popup is up.
  warning?: ReactNode
  reconnecting: boolean
  reconnectError: string | null
  onStart: () => void
  onEnd: () => void
  // Leave without riding: offered instead of End ride while the ride has not begun. No ride is kept.
  onCancel: () => void
  // The ride has not begun (no first Start yet), so End ride becomes Cancel.
  notBegun: boolean
  onReconnect: () => void
  // Another dialog (the shortcut list) is on top: leave focus alone until it closes.
  suspended: boolean
}

const TITLES: Record<Exclude<GateState, 'ready'>, string> = {
  paused: 'Paused',
  restored: 'Ride restored',
  disconnected: 'Trainer disconnected',
}

const FOCUSABLE = 'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'

// The gate between the rider and the trainer load. It cannot be dismissed: only Start, Resume or End ride close it.
export function RideGate(props: Props) {
  const { state, suspended } = props
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  // Set by a fresh Space or Enter press inside the popup. A keyboard click (detail 0) without one is a held key
  // left over from the pause and must not resume the ride.
  const armed = useRef(false)

  // The primary button takes focus on open and whenever the state changes, so Space and Enter act on it.
  useEffect(() => {
    armed.current = false
    if (!suspended) primaryRef.current?.focus()
  }, [state, suspended])

  // Focus that lands outside the popup (a click on the page behind) comes back to the primary button.
  useEffect(() => {
    if (suspended) return
    const onFocusIn = (e: FocusEvent) => {
      const dialog = dialogRef.current
      if (dialog && e.target instanceof Node && !dialog.contains(e.target)) primaryRef.current?.focus()
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [suspended])

  // A held Space or Enter (auto-repeat) never activates a popup button, so holding the pause key cannot resume.
  function guardKeys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== ' ' && e.key !== 'Enter') return
    if (e.repeat) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    armed.current = true
  }

  const guarded = (action: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0 && !armed.current) return
    armed.current = false
    action()
  }

  function trapTab(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab' || !dialogRef.current) return
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (items.length === 0) return
    e.preventDefault()
    const i = items.indexOf(document.activeElement as HTMLElement)
    const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length
    items[next].focus()
  }

  const title = state === 'ready' ? props.rideName : TITLES[state]
  const big = 'rounded-2xl px-8 py-4 text-xl font-semibold'

  let primary: ReactNode
  if (state === 'disconnected') {
    primary = (
      <button type="button" ref={primaryRef} className={`${BUTTON_PRIMARY} ${big}`} onClick={guarded(props.onReconnect)} disabled={props.reconnecting}>
        {props.reconnecting ? 'Reconnecting' : 'Reconnect trainer'}
      </button>
    )
  } else {
    primary = (
      <button type="button" ref={primaryRef} className={`${BUTTON_PRIMARY} ${big} min-w-48`} onClick={guarded(props.onStart)}>
        {state === 'ready' ? 'Start' : 'Resume'}
      </button>
    )
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-bg/70 px-4 backdrop-blur-[2px] motion-safe:animate-[gate-fade_150ms_ease-out]"
      onMouseDown={(e) => {
        // A click on the dimmed page must not pull focus out of the popup.
        if (e.target === e.currentTarget) e.preventDefault()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDownCapture={guardKeys}
        onKeyDown={trapTab}
        className="theme-card flex w-full max-w-[520px] flex-col gap-6 rounded-[20px] bg-panel p-8 text-fg"
      >
        {props.warning}
        <h2 id={titleId} className="font-numeric text-[32px] font-semibold leading-tight">
          {title}
        </h2>

        {state === 'ready' ? (
          <ul className="flex flex-col gap-2 text-lg">
            {props.lines.map((line, i) => (
              <li key={line} className={i === 0 ? 'text-fg' : 'text-muted'}>
                {line}
              </li>
            ))}
          </ul>
        ) : state === 'disconnected' ? (
          <p className="text-lg text-muted">
            The ride is paused and the trainer carries no workout load.
            {props.reconnectError ? <span className="mt-2 block text-out">{props.reconnectError}</span> : null}
          </p>
        ) : (
          <dl className="flex gap-10">
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted">Elapsed</dt>
              <dd className="font-numeric text-[40px] font-semibold leading-none">{props.elapsed}</dd>
            </div>
            {props.left !== null ? (
              <div className="flex flex-col gap-1">
                <dt className="text-sm text-muted">Left</dt>
                <dd className="font-numeric text-[40px] font-semibold leading-none">{props.left}</dd>
              </div>
            ) : null}
          </dl>
        )}

        <div className="flex flex-wrap items-center gap-4">
          {primary}
          {state === 'ready' ? null : (
            <button
              type="button"
              className={`${BUTTON_SECONDARY} rounded-2xl px-6 py-4 text-lg font-semibold`}
              onClick={guarded(props.notBegun ? props.onCancel : props.onEnd)}
            >
              {props.notBegun ? 'Cancel' : 'End ride'}
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 text-[15px] text-muted">
          <span>{state === 'ready' ? 'Press Space or Enter' : state === 'disconnected' ? '' : 'Press Space to resume'}</span>
          {state === 'ready' ? (
            <button type="button" className={`${BUTTON_SECONDARY} rounded-[10px] px-4 py-1.5 text-base`} onClick={guarded(props.onCancel)}>
              Cancel
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
