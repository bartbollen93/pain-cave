import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from './buttons'
import { playCue } from './useCountdownSound'

// ready: before the first Start. paused: after Space. restored: a saved ride, loaded paused.
// disconnected: the trainer is gone, so only Reconnect and End ride are offered.
export type GateState = 'ready' | 'paused' | 'restored' | 'disconnected'

type Props = {
  state: GateState
  // Shown as the title in the ready state: the workout name or "Free ride".
  rideName: string
  // Ready state: the workout length and first block, then one line per device.
  summary: string
  devices: { label: string; connected: boolean }[]
  // Paused and restored: elapsed time, and time left when there is a workout.
  elapsed: string
  left: string | null
  // The load release warning, kept visible while the popup is up.
  warning?: ReactNode
  reconnecting: boolean
  reconnectError: string | null
  // Resume runs it at once; the first Start runs it once the countdown has finished.
  onStart: () => void
  onEnd: () => void
  // Leave without riding: offered instead of End ride while the ride has not begun. No ride is kept.
  onCancel: () => void
  // The ride has not begun (no first Start yet), so End ride becomes Cancel.
  notBegun: boolean
  // Beep on 3, 2 and 1 and play the go tone when the countdown ends, like the block countdown (the Countdown beep setting).
  sound?: boolean
  onReconnect: () => void
  // The heart rate strap button: connect a strap the ride has none of, reconnect one that dropped, or none.
  hrAction?: 'connect' | 'reconnect' | null
  onHr?: () => void
  hrBusy?: boolean
  hrError?: string | null
  // The ride paused itself because the rider stopped pedalling: pedalling resumes it.
  autoPaused?: boolean
  // Another dialog (the shortcut list) is on top: leave focus alone until it closes.
  suspended: boolean
}

const TITLES: Record<Exclude<GateState, 'ready'>, string> = {
  paused: 'Paused',
  restored: 'Ride restored',
  disconnected: 'Trainer disconnected',
}

// The first Start counts down this long before the ride runs. Resume does not count down.
export const COUNTDOWN_MS = 3000
// How often the countdown compares the clock. The clock decides, so a throttled tab cannot stretch it.
const COUNTDOWN_CHECK_MS = 100
const COUNTDOWN_KEYS = [' ', 'Enter', 'Escape']

type Box = { top: number; left: number; width: number; height: number }

// The visible part of the page. When the ride screen overflows a phone, the layout viewport (and with it every
// fixed layer) grows past the screen and the visible part can sit anywhere inside it.
function useVisibleBox(): Box | null {
  const [box, setBox] = useState<Box | null>(null)
  useEffect(() => {
    const v = window.visualViewport
    if (!v) return
    const update = () => setBox({ top: v.offsetTop, left: v.offsetLeft, width: v.width, height: v.height })
    update()
    v.addEventListener('resize', update)
    v.addEventListener('scroll', update)
    return () => {
      v.removeEventListener('resize', update)
      v.removeEventListener('scroll', update)
    }
  }, [])
  return box
}

const FOCUSABLE = 'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'

// The gate between the rider and the trainer load. It cannot be dismissed: only Start, Resume or End ride close it.
// The first Start counts down 3, 2, 1; the trainer stays released and the clock stopped until the end.
// Resume (from Paused or Ride restored) resumes at once.
export function RideGate(props: Props) {
  const { state, suspended } = props
  // performance.now() when the countdown began, or null. A disconnect or another dialog on top stops it.
  const [countFrom, setCountFrom] = useState<number | null>(null)
  const [shown, setShown] = useState(3)
  const counting = countFrom !== null && state !== 'disconnected' && !suspended
  if (countFrom !== null && !counting) setCountFrom(null)
  const titleId = useId()
  const visible = useVisibleBox()
  const dialogRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  // Set by a fresh Space or Enter press inside the popup. A keyboard click (detail 0) without one is a held key
  // left over from the pause and must not resume the ride.
  const armed = useRef(false)

  // The primary button takes focus on open and whenever the state changes, so Space and Enter act on it.
  useEffect(() => {
    armed.current = false
    if (!suspended) primaryRef.current?.focus()
  }, [state, suspended, counting])

  const onStartRef = useRef(props.onStart)
  const soundRef = useRef(props.sound ?? false)
  useLayoutEffect(() => {
    onStartRef.current = props.onStart
    soundRef.current = props.sound ?? false
  })

  // One tick for every number the countdown shows.
  const tickAt = counting ? shown : null
  useEffect(() => {
    if (tickAt !== null && soundRef.current) playCue('tick')
  }, [tickAt])

  // Compares the clock until 3 s have passed, then starts the ride once. Unmounting or cancelling clears it,
  // so a countdown that did not finish never starts the ride.
  useEffect(() => {
    if (countFrom === null) return
    const id = setInterval(() => {
      const left = COUNTDOWN_MS - (performance.now() - countFrom)
      if (left > 0) {
        setShown(Math.ceil(left / 1000))
        return
      }
      clearInterval(id)
      if (soundRef.current) playCue('go')
      onStartRef.current()
      setCountFrom(null)
    }, COUNTDOWN_CHECK_MS)
    return () => clearInterval(id)
  }, [countFrom])

  // Space, Enter or Escape cancel the countdown. A repeat (a held key) does nothing, so the press that started it
  // cannot cancel it. The listener is added after that press has been handled.
  useEffect(() => {
    if (!counting) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!COUNTDOWN_KEYS.includes(e.key)) return
      e.preventDefault()
      if (e.repeat) return
      cancelCountdown()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [counting])

  function startCountdown() {
    setShown(3)
    setCountFrom(performance.now())
  }

  function cancelCountdown() {
    // The release of this key must not press the button that gets focus next.
    armed.current = false
    setCountFrom(null)
  }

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

  const title = counting ? 'Starting in' : state === 'ready' ? props.rideName : TITLES[state]
  // Footer buttons: the same height, the primary at least min-w-36. Full width on phones, where they stack.
  const size = 'min-h-12 w-full whitespace-nowrap rounded-xl px-6 text-lg font-semibold sm:w-auto'
  const primaryClass = `${BUTTON_PRIMARY} ${size} sm:min-w-36`
  const secondaryClass = `${BUTTON_SECONDARY} ${size}`

  // Wide screens show [secondary] [primary]; the primary takes focus. In the DOM the primary comes first, so the
  // Tab order matches phones, where the buttons stack with the primary on top.
  let secondary: ReactNode = null
  let primary: ReactNode
  if (counting) {
    primary = (
      <button type="button" ref={primaryRef} className={`${secondaryClass} sm:min-w-36`} onClick={cancelCountdown}>
        Cancel
      </button>
    )
  } else {
    const leave = state === 'ready' || props.notBegun
    secondary = (
      <button type="button" className={secondaryClass} onClick={guarded(leave ? props.onCancel : props.onEnd)}>
        {leave ? 'Cancel' : 'End ride'}
      </button>
    )
    primary =
      state === 'disconnected' ? (
        <button type="button" ref={primaryRef} className={primaryClass} onClick={guarded(props.onReconnect)} disabled={props.reconnecting}>
          {props.reconnecting ? 'Reconnecting' : 'Reconnect trainer'}
        </button>
      ) : (
        <button type="button" ref={primaryRef} className={primaryClass} onClick={guarded(state === 'ready' ? startCountdown : props.onStart)}>
          {state === 'ready' ? 'Start' : 'Resume'}
        </button>
      )
  }

  // Not while counting down, and not while the trainer is gone: then only the trainer matters.
  const hrButton =
    // The error goes with the button: once the strap is back there is nothing left to report.
    !counting && state !== 'disconnected' && props.onHr && props.hrAction ? (
      <div data-part="gate-hr" className="flex flex-col items-start gap-2">
        <button type="button" className={secondaryClass} onClick={guarded(props.onHr)} disabled={props.hrBusy}>
          {props.hrBusy ? 'Connecting heart rate' : props.hrAction === 'connect' ? 'Connect heart rate' : 'Reconnect heart rate'}
        </button>
        {props.hrError ? <span className="text-base text-out">{props.hrError}</span> : null}
      </div>
    ) : null

  const hint = counting
    ? 'Space, Enter or Escape cancels'
    : state === 'ready'
      ? 'Press Space or Enter'
      : state === 'disconnected'
        ? 'Ride paused'
        : props.autoPaused
          ? 'Paused, start pedalling to resume'
          : 'Press Space to resume'

  let body: ReactNode
  if (counting) {
    body = (
      <p data-testid="countdown" aria-live="assertive" aria-atomic="true" className="flex items-center justify-center">
        <span
          key={shown}
          data-readout="countdown"
          className="theme-big inline-block font-numeric text-[144px] font-bold leading-none motion-safe:animate-[count-in_250ms_ease-out]"
        >
          {shown}
        </span>
      </p>
    )
  } else if (state === 'ready') {
    body = (
      <>
        <p className="truncate text-lg text-fg" title={props.summary}>
          {props.summary}
        </p>
        <ul aria-label="Devices" className="flex flex-col gap-2 text-base text-muted">
          {props.devices.map(d => (
            <li key={d.label} className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                data-status={d.connected ? 'on' : 'off'}
                className={`size-2.5 shrink-0 rounded-full ${d.connected ? 'bg-accent' : 'border-2 border-muted'}`}
              />
              <span className="truncate" title={d.label}>
                {d.label}
              </span>
            </li>
          ))}
        </ul>
      </>
    )
  } else if (state === 'disconnected') {
    body = (
      <p className="text-lg text-muted">
        The ride is paused and the trainer carries no workout load.
        {props.reconnectError ? <span className="mt-2 block text-out">{props.reconnectError}</span> : null}
      </p>
    )
  } else {
    body = (
      <dl className="flex gap-10">
        <div className="flex flex-col gap-1">
          <dt data-part="gate-figure-label" className="text-sm text-muted">Elapsed</dt>
          <dd data-part="gate-figure" className="font-numeric text-[40px] font-semibold leading-none">{props.elapsed}</dd>
        </div>
        {props.left !== null ? (
          <div className="flex flex-col gap-1">
            <dt data-part="gate-figure-label" className="text-sm text-muted">Left</dt>
            <dd data-part="gate-figure" className="font-numeric text-[40px] font-semibold leading-none">{props.left}</dd>
          </div>
        ) : null}
      </dl>
    )
  }

  return (
    <div
      className="fixed inset-0 z-40 bg-bg/70 backdrop-blur-[2px] motion-safe:animate-[gate-fade_150ms_ease-out]"
      onMouseDown={(e) => {
        // A click on the dimmed page must not pull focus out of the popup.
        if (!dialogRef.current?.contains(e.target as Node)) e.preventDefault()
      }}
    >
      {/* Placed over the visible part of the page, so the popup stays centred on screen with a 16 px gutter even
          when the ride screen overflows a phone. w-screen and h-dvh are the fallback without visualViewport. */}
      <div
        className="absolute top-0 left-0 flex h-dvh w-screen max-w-full items-center justify-center px-4"
        style={visible ?? undefined}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          data-state={counting ? 'counting' : state}
          onKeyDownCapture={guardKeys}
          onKeyDown={trapTab}
          className="theme-card flex w-full max-w-lg flex-col gap-6 rounded-[20px] bg-panel p-6 text-fg sm:p-8"
        >
          {props.warning}
          <h2 id={titleId} data-part="gate-title" className="font-numeric text-[32px] font-semibold leading-tight">
            {title}
          </h2>

          {/* Ready and the countdown share one fixed body height (the 144 px number), so the popup keeps its size when
            Start is pressed. The Ready lines are centred in it and truncate rather than wrap. */}
          <div data-testid="gate-body" data-part="gate-body" className={`flex min-w-0 flex-col gap-4 ${state === 'ready' ? 'h-36 justify-center' : ''}`}>
            {body}
          </div>

          {hrButton}

          <div data-testid="gate-footer" data-part="gate-footer" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <span data-part="gate-hint" className="text-[15px] text-muted">{hint}</span>
            <div data-testid="gate-actions" data-part="gate-actions" className="flex shrink-0 flex-col gap-3 sm:flex-row-reverse sm:items-center">
              {primary}
              {secondary}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
