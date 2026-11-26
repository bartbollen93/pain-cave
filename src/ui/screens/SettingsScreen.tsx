import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { BUTTON_DANGER, BUTTON_DANGER_SOLID, BUTTON_SECONDARY } from '../components/buttons'
import { BIKE_PRESETS, type BikeType, type Position } from '../../physics/bikes'
import { hrZoneUppers, type HrZoneBasis } from '../../metrics/zones'
import { bindingLabel, findConflict } from '../../keys/shortcuts'
import { applyTheme, normalizeTheme, THEME_EVENT, THEME_LABELS, THEMES, type ThemeName } from '../../theme/themes'
import { exportBackup, importBackup } from '../../storage/backup'
import { deleteAllRides } from '../../storage/rides'
import { cdaForBike, DEFAULT_SETTINGS, loadSettings, saveSettings, type Action, type Settings } from '../../storage/settings'

type Props = { onBack: () => void }

const ACTION_LABELS: Record<Action, string> = {
  togglePause: 'Pause or resume', up: 'Target up', down: 'Target down', bigUp: 'Target up, large', bigDown: 'Target down, large',
  nextBlock: 'Next block', prevBlock: 'Previous block', toggleErg: 'ERG', cyclePosition: 'Position', lap: 'Lap',
  fullscreen: 'Full screen', help: 'Help', cycleTheme: 'Switch theme',
}
const BIKE_LABELS: Record<BikeType, string> = { road: 'Road', 'road-clipons': 'Road with clip-ons', gravel: 'Gravel', tt: 'Time trial' }
const POSITIONS: Position[] = ['hoods', 'drops', 'aero']
const GEAR_COUNT = 24

const field = 'rounded-lg border border-border bg-panel-raised px-3 py-2 text-fg'
const button = `${BUTTON_SECONDARY} rounded-xl px-4 py-2`
const dangerSolid = `${BUTTON_DANGER_SOLID} rounded-xl px-4 py-2 font-semibold`
const danger = `${BUTTON_DANGER} rounded-xl px-4 py-2 font-semibold`

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="theme-card flex flex-col gap-4 rounded-2xl bg-panel p-6">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>
      {children}
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 text-fg">
      <span>{label}</span>
      {children}
    </label>
  )
}

type NumProps = { label: string; value: number | null; min?: number; max?: number; step?: number; unit?: string; onCommit: (n: number) => void; }

// Keeps what the user types as text and only saves a value that parses and is in range.
function NumberField({ label, value, min, max, step, unit, onCommit }: NumProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value == null ? '' : String(value))
  return (
    <Row label={label}>
      <span className="flex items-center gap-2">
        <input
          type="number" aria-label={label} className={`${field} w-24 text-right`} value={shown} min={min} max={max} step={step}
          onChange={(e) => {
            setDraft(e.target.value)
            const n = e.target.valueAsNumber
            if (Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max)) onCommit(n)
          }}
          onBlur={() => setDraft(null)}
        />
        {unit ? <span className="w-8 text-muted">{unit}</span> : null}
      </span>
    </Row>
  )
}

// Saved on blur or Enter when it is empty or a web address; anything else shows an error and is not saved.
function UrlField({ label, value, placeholder, onCommit }: { label: string; value: string; placeholder: string; onCommit: (v: string) => void }) {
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
    <div className="flex flex-col gap-1">
      <label className="flex items-center justify-between gap-4 text-fg">
        <span>{label}</span>
        <input
          type="url" aria-label={label} aria-invalid={error} className={`${field} w-80 max-w-full`} placeholder={placeholder}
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

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const pad = (n: number) => String(n).padStart(2, '0')
function backupName(): string {
  const d = new Date()
  return `trainer-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

function zoneRanges(u: [number, number, number, number]): string[] {
  return [`under ${u[0] + 1}`, `${u[0] + 1} to ${u[1]}`, `${u[1] + 1} to ${u[2]}`, `${u[2] + 1} to ${u[3]}`, `${u[3] + 1} and up`]
}

export function SettingsScreen({ onBack }: Props) {
  const [s, setS] = useState<Settings | null>(null)
  const [capturing, setCapturing] = useState<Action | null>(null)
  const [shortcutError, setShortcutError] = useState<string | null>(null)
  const [zoneError, setZoneError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [dataMessage, setDataMessage] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void loadSettings().then((loaded) => { if (live) setS(loaded) })
    return () => { live = false }
  }, [])

  // The theme key works here too; keep the select in step with it.
  useEffect(() => {
    const onTheme = (e: Event) => {
      const theme = normalizeTheme((e as CustomEvent).detail)
      setS((prev) => (prev && prev.theme !== theme ? { ...prev, theme } : prev))
    }
    window.addEventListener(THEME_EVENT, onTheme)
    return () => window.removeEventListener(THEME_EVENT, onTheme)
  }, [])

  const update = useCallback((patch: Partial<Settings>) => {
    setS((prev) => {
      if (!prev) return prev
      const next = { ...prev, ...patch }
      void saveSettings(next)
      return next
    })
  }, [])

  useEffect(() => {
    if (!capturing || !s) return
    function onKey(e: KeyboardEvent) {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      if (!s || !capturing) return
      if (e.key === 'Escape') { setCapturing(null); setShortcutError(null); return }
      // Printable keys already encode shift in the key itself, so shift is only recorded for arrows and Space.
      const printable = e.key.length === 1 && e.key !== ' '
      const binding = printable ? { key: e.key } : { key: e.key, shift: e.shiftKey }
      const conflict = findConflict(s.shortcuts, capturing, binding)
      if (conflict) {
        setShortcutError(`${bindingLabel(binding)} is already used by ${ACTION_LABELS[conflict]}`)
        return
      }
      setShortcutError(null)
      update({ shortcuts: { ...s.shortcuts, [capturing]: binding } })
      setCapturing(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [capturing, s, update])

  if (!s) return <main className="min-h-screen bg-bg p-6 text-muted">Loading</main>

  const uppers = hrZoneUppers(s.hrZones)
  const preset = BIKE_PRESETS[s.bikeType]

  function setZones(basis: HrZoneBasis) {
    setZoneError(null)
    update({ hrZones: basis })
  }

  function setBasisKind(kind: HrZoneBasis['kind']) {
    setZoneError(null)
    if (kind === 'max') update({ hrZones: { kind: 'max', maxHr: s!.maxHr } })
    else if (kind === 'threshold') update({ hrZones: { kind: 'threshold', lthr: Math.round(s!.maxHr * 0.9) } })
    else update({ hrZones: { kind: 'custom', upper: hrZoneUppers(s!.hrZones) } })
  }

  function setCustom(i: number, n: number) {
    if (s!.hrZones.kind !== 'custom') return
    const upper = [...s!.hrZones.upper] as [number, number, number, number]
    upper[i] = n
    if (upper.some((v, j) => j > 0 && v <= upper[j - 1])) {
      setZoneError('Each boundary must be higher than the one before')
      return
    }
    setZones({ kind: 'custom', upper })
  }

  async function onImport(file: File | undefined) {
    if (!file) return
    try {
      await importBackup(await file.text())
      setS(await loadSettings())
      setDataMessage('Backup imported')
    } catch (e) {
      setDataMessage(`Import failed: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }

  async function onDeleteRides() {
    await deleteAllRides()
    setConfirmDelete(false)
    setDataMessage('All rides deleted')
  }

  const devices: { key: 'trainerId' | 'hrId'; label: string }[] = [
    { key: 'trainerId', label: 'Trainer' }, { key: 'hrId', label: 'Heart rate' },
  ]

  return (
    <main className="mx-auto flex min-h-screen max-w-7xl flex-col gap-6 bg-bg p-6 text-fg">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Settings</h1>
        <button type="button" onClick={onBack} className={button}>Back</button>
      </header>

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="flex flex-col gap-6">
          <Section title="Look">
            <Row label="Theme">
              <select aria-label="Theme" className={field} value={s.theme}
                onChange={(e) => { const theme = e.target.value as ThemeName; applyTheme(theme); update({ theme }) }}>
                {THEMES.map((t) => <option key={t} value={t}>{THEME_LABELS[t]}</option>)}
              </select>
            </Row>
          </Section>

          <Section title="Rider">
            <NumberField label="FTP" value={s.ftp} min={50} max={600} unit="W" onCommit={(n) => update({ ftp: n })} />
            <NumberField label="Weight" value={s.riderKg} min={30} max={200} step={0.1} unit="kg" onCommit={(n) => update({ riderKg: n })} />
            {s.riderKg == null ? <p className="text-sm text-muted">Add your weight for a better speed</p> : null}
            <NumberField label="Max heart rate" value={s.maxHr} min={100} max={230} unit="bpm" onCommit={(n) => update(s.hrZones.kind === 'max' ? { maxHr: n, hrZones: { kind: 'max', maxHr: n } } : { maxHr: n })} />
          </Section>

          <Section title="Bike">
            <Row label="Bike type">
              <select aria-label="Bike type" className={field} value={s.bikeType}
                onChange={(e) => { const bikeType = e.target.value as BikeType; update({ bikeType, cda: cdaForBike(bikeType) }) }}>
                {(Object.keys(BIKE_LABELS) as BikeType[]).map((b) => <option key={b} value={b}>{BIKE_LABELS[b]}</option>)}
              </select>
            </Row>
            <NumberField label="Bike weight" value={s.bikeKg} min={3} max={40} step={0.1} unit="kg" onCommit={(n) => update({ bikeKg: n })} />
            {POSITIONS.filter((p) => preset[p] != null).map((p) => (
              <NumberField key={p} label={`CdA ${p}`} value={s.cda[p]} min={0.1} max={0.8} step={0.01} unit="m2"
                onCommit={(n) => update({ cda: { ...s.cda, [p]: n } })} />
            ))}
          </Section>
        </div>

        <div className="flex flex-col gap-6">
          <Section title="During a ride">
            <Row label="Power display">
              <select aria-label="Power display" className={field} value={s.powerWindowSec}
                onChange={(e) => update({ powerWindowSec: Number(e.target.value) as 1 | 3 | 10 })}>
                <option value="1">1 s</option><option value="3">3 s</option><option value="10">10 s</option>
              </select>
            </Row>
            <NumberField label="Power margin" value={s.marginPct} min={1} max={20} unit="%" onCommit={(n) => update({ marginPct: n })} />
            <NumberField label="Target step" value={s.targetStepW} min={1} max={50} unit="W" onCommit={(n) => update({ targetStepW: n })} />
            <NumberField label="Session step" value={s.sessionStepPct} min={1} max={10} unit="%" onCommit={(n) => update({ sessionStepPct: n })} />
            <Row label="Units"><span className="text-muted">km/h, kg</span></Row>
            <Row label="Keep screen awake">
              <input type="checkbox" aria-label="Keep screen awake" checked={s.keepAwake} onChange={(e) => update({ keepAwake: e.target.checked })} />
            </Row>
            <Row label="Countdown beep">
              <input type="checkbox" aria-label="Countdown beep" checked={s.blockSound} onChange={(e) => update({ blockSound: e.target.checked })} />
            </Row>
            <Row label="Spoken cues">
              <input type="checkbox" aria-label="Spoken cues" checked={s.spokenCues} onChange={(e) => update({ spokenCues: e.target.checked })} />
            </Row>
          </Section>

          <Section title="Training plan">
            <UrlField label="Plan address" value={s.planUrl} placeholder="http://localhost:3000/api/training/ride" onCommit={(v) => update({ planUrl: v })} />
            <p className="text-sm text-muted">The start screen shows the next open trainer session from this address. Leave it empty to hide it.</p>
          </Section>

          <Section title="Virtual gears">
            <Row label="Gears"><span className="text-muted">{GEAR_COUNT}, read-only</span></Row>
            <Row label="Lightest"><span className="text-muted">34 x 34</span></Row>
            <Row label="Heaviest"><span className="text-muted">50 x 11</span></Row>
            <NumberField label="Start gear" value={s.startGear} min={1} max={GEAR_COUNT} onCommit={(n) => update({ startGear: n })} />
          </Section>

          <Section title="Devices">
            {devices.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-4">
                <div>
                  <div>{label}</div>
                  <div className="text-sm text-muted">{s.devices[key] ?? 'Not remembered'}</div>
                </div>
                {s.devices[key] ? (
                  <button type="button" className={button} aria-label={`Forget ${label.toLowerCase()}`}
                    onClick={() => update({ devices: { ...s.devices, [key]: undefined } })}>Forget</button>
                ) : null}
              </div>
            ))}
          </Section>
        </div>

        <div className="flex flex-col gap-6">
          <Section title="Heart rate zones">
            <Row label="Zone basis">
              <select aria-label="Zone basis" className={field} value={s.hrZones.kind} onChange={(e) => setBasisKind(e.target.value as HrZoneBasis['kind'])}>
                <option value="max">Max HR</option><option value="threshold">Threshold HR</option><option value="custom">Custom</option>
              </select>
            </Row>
            {s.hrZones.kind === 'threshold' ? (
              <NumberField label="Threshold heart rate" value={s.hrZones.lthr} min={80} max={220} unit="bpm" onCommit={(n) => setZones({ kind: 'threshold', lthr: n })} />
            ) : null}
            {s.hrZones.kind === 'custom'
              ? s.hrZones.upper.map((v, i) => (
                  <NumberField key={i} label={`Zone ${i + 1} upper`} value={v} min={30} max={250} unit="bpm" onCommit={(n) => setCustom(i, n)} />
                ))
              : null}
            {zoneError ? <p role="alert" className="text-sm text-out">{zoneError}</p> : null}
            <ul className="flex flex-col gap-1">
              {zoneRanges(uppers).map((r, i) => (
                <li key={i} className="flex justify-between"><span className="text-muted">Zone {i + 1}</span><span>{r}</span></li>
              ))}
            </ul>
          </Section>

          <Section title="Shortcuts">
            <ul className="flex flex-col gap-2">
              {(Object.keys(s.shortcuts) as Action[]).map((a) => (
                <li key={a} className="flex items-center justify-between gap-4">
                  <span>{ACTION_LABELS[a]}</span>
                  <button type="button" aria-label={`Rebind ${ACTION_LABELS[a]}`} className={`${button} min-w-24`}
                    onClick={() => { setShortcutError(null); setCapturing(a) }}>
                    {capturing === a ? 'Press a key' : bindingLabel(s.shortcuts[a])}
                  </button>
                </li>
              ))}
            </ul>
            {shortcutError ? <p role="alert" className="text-sm text-out">{shortcutError}</p> : null}
            <button type="button" className={button} onClick={() => { setCapturing(null); setShortcutError(null); update({ shortcuts: DEFAULT_SETTINGS.shortcuts }) }}>
              Reset to defaults
            </button>
          </Section>

          <Section title="Data">
            <div className="flex flex-wrap gap-3">
              <button type="button" className={button} onClick={async () => download(backupName(), await exportBackup())}>Export backup</button>
              <label className={`${button} cursor-pointer`}>
                Import backup
                <input type="file" accept="application/json,.json" className="sr-only" aria-label="Import backup"
                  onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = '' }} />
              </label>
            </div>
            {confirmDelete ? (
              <div className="flex flex-col gap-3">
                <p>Delete every ride? This cannot be undone.</p>
                <div className="flex gap-3">
                  <button type="button" className={dangerSolid} onClick={() => void onDeleteRides()}>Yes, delete</button>
                  <button type="button" className={button} onClick={() => setConfirmDelete(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className={`${danger} self-start`} onClick={() => setConfirmDelete(true)}>Delete all rides</button>
            )}
            {dataMessage ? <p role="status" className="text-sm text-muted">{dataMessage}</p> : null}
          </Section>
        </div>
      </div>
    </main>
  )
}
