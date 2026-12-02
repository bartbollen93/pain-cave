import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from 'react'
import { BUTTON_GHOST } from './buttons'

// The frame of the details popups (a workout, an activity): the dimmed backdrop, the panel with the title and a
// cross at the top right, the fade in and out, Escape and a click beside the panel to close, and focus kept inside.

type Props = {
  title: string
  subtitle?: ReactNode
  // The cross's name for assistive technology ("Close details").
  closeLabel: string
  // data-part of the panel and test id of the backdrop, which themes and tests hook into.
  part: string
  backdropTestId: string
  // The control that takes focus on open and gets it back when focus lands outside the popup.
  focusRef: RefObject<HTMLElement | null>
  onClose: () => void
  // Settings needs room for its section list beside the sections; the details popups do not.
  wide?: boolean
  // The content under the title. A PopupClose button in it closes the popup with the same animation as the cross.
  children: ReactNode
}

const CloseContext = createContext<() => void>(() => {})

// A button that closes the popup it sits in.
export function PopupClose({ className, buttonRef, children }: { className: string; buttonRef?: Ref<HTMLButtonElement>; children: ReactNode }) {
  const close = useContext(CloseContext)
  return <button type="button" ref={buttonRef} className={className} onClick={close}>{children}</button>
}

const FOCUSABLE = 'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
// The closing animation; the classes below use the same 140ms.
const POPUP_OUT_MS = 140

function reducedMotion(): boolean {
  // Without matchMedia (tests, old browsers) there is nothing to animate with, so the popup closes at once.
  return typeof window === 'undefined' || typeof window.matchMedia !== 'function'
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function Popup({ title, subtitle, closeLabel, part, backdropTestId, focusRef, onClose, wide = false, children }: Props) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const focus = useRef(focusRef)
  useLayoutEffect(() => {
    focus.current = focusRef
  })
  // Closing plays the out animation first; the parent unmounts the popup after it.
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
  }, [])

  function requestClose() {
    if (closing) return
    // A field that saves on blur (the plan address) saves now, also when Escape closes the popup.
    if (document.activeElement instanceof HTMLElement && dialogRef.current?.contains(document.activeElement)) document.activeElement.blur()
    if (reducedMotion()) {
      onClose()
      return
    }
    setClosing(true)
    closeTimer.current = setTimeout(onClose, POPUP_OUT_MS)
  }

  useEffect(() => {
    focus.current.current?.focus()
    const onFocusIn = (e: FocusEvent) => {
      const dialog = dialogRef.current
      if (dialog && e.target instanceof Node && !dialog.contains(e.target)) focus.current.current?.focus()
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [])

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
      data-testid={backdropTestId}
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
        data-part={part}
        data-state={closing ? 'closing' : 'open'}
        onKeyDown={onKeyDown}
        className={`theme-card flex max-h-full w-full ${wide ? 'max-w-4xl' : 'max-w-2xl'} flex-col gap-5 overflow-hidden rounded-[20px] bg-panel p-6 text-fg sm:p-8 ${closing
          ? 'motion-safe:animate-[popup-out_140ms_ease-in_forwards]'
          : 'motion-safe:animate-[popup-in_180ms_ease-out]'}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={titleId} className="text-[28px] font-semibold leading-tight">{title}</h2>
            {subtitle ? <p className="text-base text-muted">{subtitle}</p> : null}
          </div>
          {/* The usual way out of a popup, top right. A Close button at the bottom stays, and keeps the first focus. */}
          <button type="button" className={`${BUTTON_GHOST} -mr-2 -mt-1 inline-flex size-10 shrink-0 items-center justify-center rounded-[10px]`}
            aria-label={closeLabel} onClick={requestClose}>
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor"
              strokeWidth={2} strokeLinecap="round">
              <path d="M6 6 L18 18 M18 6 L6 18" />
            </svg>
          </button>
        </div>
        <CloseContext value={requestClose}>{children}</CloseContext>
      </div>
    </div>
  )
}
