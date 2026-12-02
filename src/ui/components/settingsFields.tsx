import { useState, type ReactNode } from 'react'
import { BUTTON_DANGER, BUTTON_DANGER_SOLID, BUTTON_SECONDARY } from './buttons'
import { SelectArrow } from './SelectArrow'

// The rows and fields of the Settings and Profile screens.

// Every control sits in one column of this width at the right of its row, so dropdowns, number fields,
// switches and buttons share one left and one right edge. On phones the label and its hint take the full
// width and the control goes under them, so the hint is not squeezed into a column a few words wide.
export const ROW = 'grid grid-cols-1 gap-y-2 sm:grid-cols-[minmax(0,1fr)_13rem] sm:items-center sm:gap-x-6 sm:gap-y-1'
// For small controls (a switch, a key, a short value) that stay beside their label on phones as well.
export const ROW_INLINE = 'grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_13rem] sm:gap-x-6'
export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
export const field = `h-10 w-full rounded-lg border border-border bg-panel-raised px-3 text-fg ${FOCUS}`
export const button = `${BUTTON_SECONDARY} inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-semibold`
export const dangerSolid = `${BUTTON_DANGER_SOLID} inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold`
export const danger = `${BUTTON_DANGER} inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold`

// raised: inside a popup, whose panel colour the card would otherwise disappear into.
export function Section({ id, title, description, raised = false, children }: { id: string; title: string; description?: string; raised?: boolean; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`theme-card flex scroll-mt-0 flex-col gap-5 rounded-2xl p-6 ${raised ? 'bg-panel-raised' : 'bg-panel'}`}>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}

export function RowText({ label, hint }: { label: string; hint?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span>{label}</span>
      {hint ? <span className="text-sm text-muted">{hint}</span> : null}
    </span>
  )
}

// A setting: its name and an optional one-line explanation on the left, the control in the shared column on the right.
export function Row({ label, hint, inline = false, children }: { label: string; hint?: ReactNode; inline?: boolean; children: ReactNode }) {
  return (
    <label className={`${inline ? ROW_INLINE : ROW} text-fg`}>
      <RowText label={label} hint={hint} />
      {children}
    </label>
  )
}

// A value the rider cannot change, right-aligned with the text inside the controls above and below it.
export function ReadOnly({ label, hint, value }: { label: string; hint?: ReactNode; value: ReactNode }) {
  return (
    <div className={ROW_INLINE}>
      <RowText label={label} hint={hint} />
      <span className="pr-3 text-right text-muted">{value}</span>
    </div>
  )
}

export function Select({ label, value, onChange, children }: { label: string; value: string | number; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <span className="relative block w-full">
      <select aria-label={label} className={`${field} cursor-pointer appearance-none pr-9`} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
      <SelectArrow />
    </span>
  )
}

// A switch for on and off settings. It stays a checkbox for assistive technology and tests.
export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <Row label={label} hint={hint} inline>
      <input
        type="checkbox" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)}
        className={`relative h-6 w-11 cursor-pointer appearance-none justify-self-end rounded-full border border-border bg-panel-raised transition-colors checked:border-accent checked:bg-accent motion-reduce:transition-none ${FOCUS}
          before:absolute before:top-0.5 before:left-0.5 before:size-[18px] before:rounded-full before:bg-muted before:transition-transform before:content-[''] checked:before:translate-x-5 checked:before:bg-bg motion-reduce:before:transition-none`}
      />
    </Row>
  )
}

type NumProps = {
  label: string; hint?: ReactNode; value: number | null; min?: number; max?: number; step?: number; unit?: string; onCommit: (n: number) => void
}

// Keeps what the user types as text and only saves a value that parses and is in range. The unit sits inside the box.
export function NumberField({ label, hint, value, min, max, step, unit, onCommit }: NumProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value == null ? '' : String(value))
  return (
    <Row label={label} hint={hint}>
      <span className="relative block w-full">
        <input
          type="number" aria-label={label} className={`${field} text-right ${unit ? 'pr-12' : ''}`} value={shown} min={min} max={max} step={step}
          onChange={(e) => {
            setDraft(e.target.value)
            const n = e.target.valueAsNumber
            if (Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max)) onCommit(n)
          }}
          onBlur={() => setDraft(null)}
        />
        {unit ? <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 w-7 -translate-y-1/2 text-left text-sm text-muted">{unit}</span> : null}
      </span>
    </Row>
  )
}

// Saved on blur or Enter when it is empty or a web address; anything else shows an error and is not saved.
// The address is long, so the field takes the full width under its label.
export function UrlField({ label, hint, value, placeholder, onCommit }: { label: string; hint: ReactNode; value: string; placeholder: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const commit = () => {
    if (draft === null) return
    const v = draft.trim()
    let ok = v === ''
    try {
      ok = ok || ['http:', 'https:'].includes(new URL(v).protocol)
    } catch {
      ok = false
    }
    setError(!ok)
    if (ok) {
      onCommit(v)
      setDraft(null)
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-2 text-fg">
        <RowText label={label} hint={hint} />
        <input
          type="url" aria-label={label} aria-invalid={error} className={field} placeholder={placeholder}
          value={draft ?? value}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
        />
      </label>
      {error ? <p role="alert" className="text-sm text-out">Use an address that starts with http:// or https://</p> : null}
    </div>
  )
}

// A one-line text, saved trimmed on blur or Enter.
export function TextField({ label, hint, value, placeholder, onCommit }: {
  label: string; hint?: ReactNode; value: string; placeholder?: string; onCommit: (v: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    onCommit(draft.trim())
    setDraft(null)
  }
  return (
    <Row label={label} hint={hint}>
      <input
        type="text" aria-label={label} className={field} placeholder={placeholder} autoComplete="off" value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
      />
    </Row>
  )
}

// The top of a screen reached from home: the Home button, the title and one line under it.
export function ScreenHeader({ title, subtitle, onBack }: { title: string; subtitle: string; onBack: () => void }) {
  return (
    <header className="flex flex-col gap-4">
      <button type="button" onClick={onBack} className={`${button} self-start gap-1.5 pl-3`}>
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4">
          <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Home
      </button>
      <div className="flex flex-col gap-1">
        <h1 className="font-numeric text-[28px] font-bold">{title}</h1>
        <p className="text-muted">{subtitle}</p>
      </div>
    </header>
  )
}
