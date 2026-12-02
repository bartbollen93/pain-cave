import { useState, type FormEvent } from 'react'
import { withFtp, withMaxHr } from '../../profile/rider'
import { loadSettings, saveSettings, type Settings } from '../../storage/settings'
import { field, Row } from '../components/settingsFields'
import { PRIMARY, SECONDARY } from './startStyles'

type Props = { settings: Settings; onDone: (next: Settings) => void }

type Num = { label: string; min: number; max: number; unit: string; optional?: boolean }
const FTP: Num = { label: 'FTP', min: 50, max: 600, unit: 'W' }
const WEIGHT: Num = { label: 'Weight', min: 30, max: 200, unit: 'kg', optional: true }
const MAX_HR: Num = { label: 'Max heart rate', min: 100, max: 230, unit: 'bpm' }

// A number from a field, null for an empty optional field, or undefined when it cannot be saved.
function parse(text: string, n: Num): number | null | undefined {
  if (text.trim() === '') return n.optional ? null : undefined
  const v = Number(text)
  return Number.isFinite(v) && v >= n.min && v <= n.max ? v : undefined
}

function NumberInput({ n, value, onChange, disabled }: { n: Num; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <span className="relative block w-full">
      <input type="number" aria-label={n.label} className={`${field} pr-12 text-right disabled:opacity-50`} min={n.min} max={n.max}
        step={n.unit === 'kg' ? 0.1 : 1} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 w-7 -translate-y-1/2 text-left text-sm text-muted">{n.unit}</span>
    </span>
  )
}

// The first start: who rides, and the numbers targets and zones are worked out from. Shown until it is done or skipped.
export function WelcomeScreen({ settings, onDone }: Props) {
  const [name, setName] = useState(settings.name)
  const [ftp, setFtp] = useState(String(settings.ftp))
  const [ftpUnknown, setFtpUnknown] = useState(false)
  const [kg, setKg] = useState(settings.riderKg == null ? '' : String(settings.riderKg))
  const [maxHr, setMaxHr] = useState(String(settings.maxHr))
  const [error, setError] = useState<string | null>(null)

  // Reads the stored settings again, so a theme picked with the theme key meanwhile is kept.
  const finish = async (patch: (current: Settings) => Partial<Settings>) => {
    const current = await loadSettings()
    const next = { ...current, ...patch(current), welcomed: true }
    await saveSettings(next)
    onDone(next)
  }

  const ride = async (e: FormEvent) => {
    e.preventDefault()
    const f = ftpUnknown ? settings.ftp : parse(ftp, FTP)
    const w = parse(kg, WEIGHT)
    const h = parse(maxHr, MAX_HR)
    const bad = [f === undefined && FTP, w === undefined && WEIGHT, h === undefined && MAX_HR].filter((x): x is Num => !!x)
    if (bad.length > 0) {
      setError(bad.map((n) => `${n.label} should be between ${n.min} and ${n.max} ${n.unit}`).join('. '))
      return
    }
    await finish((current) => ({
      ...withMaxHr(current, h as number), ...(ftpUnknown ? {} : withFtp(current, f as number, 'manual')), name: name.trim(), riderKg: w as number | null,
    }))
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4 py-6 text-fg sm:px-6 sm:py-10">
      <form onSubmit={ride} noValidate className="theme-card flex w-full max-w-xl flex-col gap-6 rounded-2xl bg-panel p-6 sm:p-8">
        <div className="flex flex-col gap-1">
          <h1 data-part="app-title" className="font-numeric text-[28px] font-bold">Welcome to the pain cave</h1>
          <p className="text-muted">Tell the app who is riding. Workout targets, zones and virtual speed are worked out from these, and you can change them later on your profile.</p>
        </div>
        <Row label="Name">
          <input type="text" aria-label="Name" className={field} placeholder="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // Enter goes on to FTP: finishing here would keep the default numbers the welcome is for.
              if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.form?.querySelector<HTMLInputElement>('input[aria-label="FTP"]')?.focus() }
            }} />
        </Row>
        <div className="flex flex-col gap-2">
          <Row label="FTP" hint="The power you can hold for about an hour">
            <NumberInput n={FTP} value={ftp} onChange={setFtp} disabled={ftpUnknown} />
          </Row>
          <label className="flex items-center gap-2 self-end text-sm text-muted">
            <input type="checkbox" checked={ftpUnknown} onChange={(e) => setFtpUnknown(e.target.checked)} className="size-4 accent-accent" />
            I don't know yet
          </label>
          {ftpUnknown ? <p className="text-sm text-muted">The app starts from {settings.ftp} W. Ride the FTP test from the home screen to find your own.</p> : null}
        </div>
        <Row label="Weight" hint="For a realistic virtual speed">
          <NumberInput n={WEIGHT} value={kg} onChange={setKg} />
        </Row>
        <Row label="Max heart rate" hint="The highest heart rate you reach">
          <NumberInput n={MAX_HR} value={maxHr} onChange={setMaxHr} />
        </Row>
        {error ? <p role="alert" className="text-sm text-out">{error}</p> : null}
        <div className="flex justify-end gap-3">
          <button type="button" className={SECONDARY} onClick={() => void finish(() => ({}))}>Skip</button>
          <button type="submit" className={PRIMARY}>Let's ride</button>
        </div>
      </form>
    </main>
  )
}
