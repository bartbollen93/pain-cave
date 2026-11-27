import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { FtpTestResult } from '../../ftpTest/ftpTest'
import { formatDuration } from '../../metrics/rideStats'
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from './buttons'

type Props = {
  result: FtpTestResult
  currentFtp: number
  // Saves the measured FTP. A rejection keeps the dialog open.
  onSave: (ftpW: number) => Promise<void>
  onClose: () => void
}

const FOCUSABLE = 'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
const SIZE = 'min-h-12 w-full whitespace-nowrap rounded-xl px-6 text-lg font-semibold sm:w-auto'

// The popup after an FTP test: the measured FTP with the choice to use it, or why the test did not count.
export function FtpResultDialog({ result, currentFtp, onSave, onClose }: Props) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    primaryRef.current?.focus()
  }, [])

  // The primary button is disabled while saving, which drops focus. After a failed save it takes focus back.
  useEffect(() => {
    if (failed && !saving) primaryRef.current?.focus()
  }, [failed, saving])

  // Focus that lands outside the popup comes back to the primary button.
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const dialog = dialogRef.current
      if (dialog && e.target instanceof Node && !dialog.contains(e.target)) primaryRef.current?.focus()
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [])

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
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

  async function use(ftpW: number) {
    setSaving(true)
    setFailed(false)
    try {
      await onSave(ftpW)
    } catch {
      setSaving(false)
      setFailed(true)
      return
    }
    onClose()
  }

  const primaryClass = `${BUTTON_PRIMARY} ${SIZE} sm:min-w-36`
  const secondaryClass = `${BUTTON_SECONDARY} ${SIZE}`

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-bg/70 px-4 backdrop-blur-[2px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-part="ftp-result"
        onKeyDown={onKeyDown}
        className="theme-card flex w-full max-w-lg flex-col gap-6 rounded-[20px] bg-panel p-6 text-fg sm:p-8"
      >
        <h2 id={titleId} data-part="ftp-result-title" className="font-numeric text-[32px] font-semibold leading-tight">
          {result.complete ? 'Your FTP' : 'FTP test not complete'}
        </h2>
        {result.complete ? (
          <>
            <p data-part="ftp-result-figure" className="theme-big font-numeric text-[64px] font-bold leading-none">{result.ftpW} W</p>
            <p className="text-lg text-muted">
              {`95 % of ${result.avgW} W, your 20 minute average. Current FTP ${currentFtp} W.`}
            </p>
          </>
        ) : (
          <p className="text-lg text-muted">
            {`You rode ${formatDuration(result.seconds)} of the 20 minute test. Your FTP stays at ${currentFtp} W.`}
          </p>
        )}
        {failed ? (
          <p role="alert" className="text-base font-semibold text-out">Could not save the FTP</p>
        ) : null}
        <div data-part="ftp-result-actions" className="flex flex-col gap-3 sm:flex-row-reverse sm:items-center">
          {result.complete ? (
            <>
              <button type="button" ref={primaryRef} className={primaryClass} disabled={saving} onClick={() => void use(result.ftpW)}>
                {`Use ${result.ftpW} W`}
              </button>
              <button type="button" className={secondaryClass} disabled={saving} onClick={onClose}>
                {`Keep ${currentFtp} W`}
              </button>
            </>
          ) : (
            <button type="button" ref={primaryRef} className={primaryClass} onClick={onClose}>OK</button>
          )}
        </div>
      </div>
    </div>
  )
}
