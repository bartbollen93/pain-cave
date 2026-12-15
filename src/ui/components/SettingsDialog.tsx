import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  button, danger, dangerSolid, FOCUS, NumberField, ReadOnly, Row, ROW, ROW_INLINE, RowText, Section, Select, Toggle, UrlField,
} from './settingsFields'
import { BUTTON_SECONDARY } from './buttons'
import { Popup, PopupClose } from './Popup'
import { useEditableSettings } from '../../storage/useEditableSettings'
import { BIKE_PRESETS, type BikeType, type Position } from '../../physics/bikes'
import { hrZoneUppers, type HrZoneBasis } from '../../metrics/zones'
import { bindingLabel, findConflict } from '../../keys/shortcuts'
import { applyTheme, THEME_LABELS, THEMES, type ThemeName } from '../../theme/themes'
import { backupFileName, exportBackup, importBackup } from '../../storage/backup'
import { deleteAllRides } from '../../storage/rides'
import { chooseFolder, folderSupported, forgetFolder, getFolder } from '../../storage/folder'
import { isStoragePersisted } from '../../storage/persist'
import { cdaForBike, DEFAULT_SETTINGS, HIDE_CURSOR_SEC_RANGE, loadSettings, type Action } from '../../storage/settings'

// onChanged: called once something is saved, so the screen behind can read its data again when the popup closes.
type Props = { onClose: () => void; onProfile: () => void; onChanged?: () => void }

const ACTION_LABELS: Record<Action, string> = {
  togglePause: 'Pause or resume', up: 'Target up', down: 'Target down', bigUp: 'Target up, large', bigDown: 'Target down, large',
  nextBlock: 'Next block', prevBlock: 'Previous block', toggleErg: 'ERG', cyclePosition: 'Position', lap: 'Lap',
  fullscreen: 'Full screen', help: 'Help', cycleTheme: 'Switch theme',
}
const BIKE_LABELS: Record<BikeType, string> = { road: 'Road', 'road-clipons': 'Road with clip-ons', gravel: 'Gravel', tt: 'Time trial' }
const POSITIONS: Position[] = ['hoods', 'drops', 'aero']
const GEAR_COUNT = 24

type SectionDef = { id: string; title: string }
const SECTIONS: SectionDef[] = [
  { id: 'heart-rate-zones', title: 'Heart rate zones' },
  { id: 'bike', title: 'Bike' },
  { id: 'during-a-ride', title: 'During a ride' },
  { id: 'virtual-gears', title: 'Virtual gears' },
  { id: 'devices', title: 'Devices' },
  { id: 'training-plan', title: 'Training plan' },
  { id: 'appearance', title: 'Appearance' },
  { id: 'shortcuts', title: 'Shortcuts' },
  { id: 'data', title: 'Data' },
]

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

function zoneRanges(u: [number, number, number, number]): string[] {
  return [`under ${u[0] + 1}`, `${u[0] + 1} to ${u[1]}`, `${u[1] + 1} to ${u[2]}`, `${u[2] + 1} to ${u[3]}`, `${u[3] + 1} and up`]
}

const SUBTITLE = 'Changes are saved as you make them.'
const CLOSE = `${BUTTON_SECONDARY} min-h-12 w-full rounded-xl px-6 text-lg font-semibold sm:w-auto sm:min-w-36`

// Settings, in the same popup as a workout's details, over the start screen.
export function SettingsDialog({ onClose, onProfile, onChanged = () => {} }: Props) {
  const [s, saveChange, setLoaded] = useEditableSettings()
  const closeRef = useRef<HTMLButtonElement>(null)
  const changed = useRef(onChanged)
  useEffect(() => {
    changed.current = onChanged
  })
  const update = useCallback<typeof saveChange>((patch) => {
    saveChange(patch)
    changed.current()
  }, [saveChange])
  const setS: typeof setLoaded = (next) => {
    setLoaded(next)
    changed.current()
  }
  const [capturing, setCapturing] = useState<Action | null>(null)
  const [shortcutError, setShortcutError] = useState<string | null>(null)
  const [zoneError, setZoneError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [dataMessage, setDataMessage] = useState<string | null>(null)
  // The name of the chosen save folder, null when there is none, undefined while it is read.
  const [folder, setFolder] = useState<string | null | undefined>(undefined)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    getFolder().then((h) => { if (live) setFolder(h?.name ?? null) }, () => { if (live) setFolder(null) })
    void isStoragePersisted().then((p) => { if (live) setPersisted(p) })
    return () => { live = false }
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

  const frame = (body: ReactNode) => (
    <Popup title="Settings" subtitle={SUBTITLE} closeLabel="Close settings" part="settings" backdropTestId="settings-backdrop"
      focusRef={closeRef} onClose={onClose} wide>
      {body}
      <div className="flex shrink-0 justify-end">
        <PopupClose buttonRef={closeRef} className={CLOSE}>Close</PopupClose>
      </div>
    </Popup>
  )

  if (!s) return frame(<p className="text-muted">Loading</p>)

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

  async function onChooseFolder() {
    try {
      const handle = await chooseFolder()
      if (handle) {
        setFolder(handle.name)
        setDataMessage(`Rides now save to ${handle.name}`)
      }
    } catch (e) {
      setDataMessage(`Could not use that folder: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }

  async function onForgetFolder() {
    await forgetFolder()
    setFolder(null)
    setDataMessage('Rides no longer save to a folder')
  }

  async function onDeleteRides() {
    await deleteAllRides()
    changed.current()
    setConfirmDelete(false)
    setDataMessage('All rides deleted')
  }

  const devices: { key: 'trainerId' | 'hrId'; label: string }[] = [
    { key: 'trainerId', label: 'Trainer' }, { key: 'hrId', label: 'Heart rate' },
  ]

  return frame(
    // Only the settings scroll, so the title and Close stay in view.
    <div data-part="settings-body" className="-mx-1 flex min-h-0 shrink flex-col gap-8 overflow-y-auto px-1">
      <p className="theme-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel-raised px-6 py-4 text-muted">
        Your name, FTP, weight and max heart rate are on your profile.
        <button type="button" onClick={onProfile} className={button}>Profile</button>
      </p>

      <div className="grid gap-8 lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start">
        <nav aria-label="Settings sections" className="hidden lg:sticky lg:top-0 lg:block">
          <ul className="flex flex-col gap-1">
            {SECTIONS.map((sec) => (
              <li key={sec.id}>
                <a href={`#${sec.id}`} className={`block rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-panel-raised hover:text-fg ${FOCUS}`}
                  onClick={(e) => { e.preventDefault(); document.getElementById(sec.id)?.scrollIntoView({ block: 'start' }) }}>
                  {sec.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 max-w-3xl flex-col gap-6">
          <Section raised id="heart-rate-zones" title="Heart rate zones" description="Colour the heart rate on the ride screen.">
            <Row label="Zones from">
              <Select label="Zone basis" value={s.hrZones.kind} onChange={(v) => setBasisKind(v as HrZoneBasis['kind'])}>
                <option value="max">Max heart rate</option><option value="threshold">Threshold heart rate</option><option value="custom">Custom</option>
              </Select>
            </Row>
            {s.hrZones.kind === 'max' ? (
              <ReadOnly label="Max heart rate" hint="Change it on your profile" value={`${s.maxHr} bpm`} />
            ) : null}
            {s.hrZones.kind === 'threshold' ? (
              <NumberField label="Threshold heart rate" hint="Your heart rate at FTP effort" value={s.hrZones.lthr} min={80} max={220} unit="bpm"
                onCommit={(n) => setZones({ kind: 'threshold', lthr: n })} />
            ) : null}
            {s.hrZones.kind === 'custom'
              ? s.hrZones.upper.map((v, i) => (
                  <NumberField key={i} label={`Zone ${i + 1} upper`} value={v} min={30} max={250} unit="bpm" onCommit={(n) => setCustom(i, n)} />
                ))
              : null}
            {zoneError ? <p role="alert" className="text-sm text-out">{zoneError}</p> : null}
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {zoneRanges(uppers).map((r, i) => (
                <li key={i} className={`${ROW_INLINE} px-3 py-2`}>
                  <span className="text-muted">Zone {i + 1}</span>
                  <span className="text-right">{r}</span>
                </li>
              ))}
            </ul>
          </Section>

          <Section raised id="bike" title="Bike" description="Used for virtual speed. CdA is your air drag: lower is faster. Picking a bike type fills in typical values.">
            <Row label="Bike type">
              <Select label="Bike type" value={s.bikeType} onChange={(v) => { const bikeType = v as BikeType; update({ bikeType, cda: cdaForBike(bikeType) }) }}>
                {(Object.keys(BIKE_LABELS) as BikeType[]).map((b) => <option key={b} value={b}>{BIKE_LABELS[b]}</option>)}
              </Select>
            </Row>
            <NumberField label="Bike weight" value={s.bikeKg} min={3} max={40} step={0.1} unit="kg" onCommit={(n) => update({ bikeKg: n })} />
            {POSITIONS.filter((p) => preset[p] != null).map((p) => (
              <NumberField key={p} label={`CdA ${p}`} value={s.cda[p]} min={0.1} max={0.8} step={0.01} unit="m²"
                onCommit={(n) => update({ cda: { ...s.cda, [p]: n } })} />
            ))}
          </Section>

          <Section raised id="during-a-ride" title="During a ride">
            <Row label="Power display" hint="Average shown as the big power number">
              <Select label="Power display" value={s.powerWindowSec} onChange={(v) => update({ powerWindowSec: Number(v) as 1 | 3 | 10 })}>
                <option value="1">1 second</option><option value="3">3 seconds</option><option value="10">10 seconds</option>
              </Select>
            </Row>
            <NumberField label="Power margin" hint="How far off the target still counts as on target" value={s.marginPct} min={1} max={20} unit="%"
              onCommit={(n) => update({ marginPct: n })} />
            <NumberField label="Target step" hint="Target up and down change the current block by this" value={s.targetStepW} min={1} max={50} unit="W"
              onCommit={(n) => update({ targetStepW: n })} />
            <NumberField label="Session step" hint="Target up and down, large, change the whole workout by this" value={s.sessionStepPct} min={1} max={10} unit="%"
              onCommit={(n) => update({ sessionStepPct: n })} />
            <Toggle label="Keep screen awake" hint="Stops the screen from dimming while you ride" checked={s.keepAwake} onChange={(on) => update({ keepAwake: on })} />
            <Toggle label="Countdown beep" hint="3, 2, 1 beeps before the start and each block change" checked={s.blockSound} onChange={(on) => update({ blockSound: on })} />
            <Toggle label="Soft start" hint="Eases the trainer back to the target over 10 seconds after a pause" checked={s.softStart} onChange={(on) => update({ softStart: on })} />
            <Toggle label="Ease off at low cadence" hint="Eases the trainer off when your cadence drops under 50 rpm" checked={s.ergBailout} onChange={(on) => update({ ergBailout: on })} />
            <Toggle label="Auto-pause" hint="Pauses when you stop pedalling in a workout and resumes when you start again" checked={s.autoPause} onChange={(on) => update({ autoPause: on })} />
            <Toggle label="Hide the mouse pointer" hint="Hides the pointer during a ride when the mouse is still" checked={s.hideCursor} onChange={(on) => update({ hideCursor: on })} />
            {s.hideCursor ? (
              <NumberField label="Hide after" hint="Seconds without mouse movement" value={s.hideCursorSec}
                min={HIDE_CURSOR_SEC_RANGE[0]} max={HIDE_CURSOR_SEC_RANGE[1]} step={1} unit="s"
                onCommit={(n) => { if (Number.isInteger(n)) update({ hideCursorSec: n }) }} />
            ) : null}
          </Section>

          <Section raised id="virtual-gears" title="Virtual gears" description={`Free rides use ${GEAR_COUNT} virtual gears, from 34 x 34 to 50 x 11.`}>
            <NumberField label="Start gear" hint={`1 is the lightest, ${GEAR_COUNT} the heaviest`} value={s.startGear} min={1} max={GEAR_COUNT}
              onCommit={(n) => update({ startGear: n })} />
          </Section>

          <Section raised id="devices" title="Devices" description="Remembered devices reconnect on their own after a refresh. Forget one to pick another next time.">
            {devices.map(({ key, label }) => (
              <div key={key} className={ROW_INLINE}>
                <RowText label={label} hint={s.devices[key] ? 'Remembered' : 'Not remembered'} />
                {s.devices[key] ? (
                  <button type="button" className={`${button} w-full`} aria-label={`Forget ${label.toLowerCase()}`}
                    onClick={() => update({ devices: { ...s.devices, [key]: undefined } })}>Forget</button>
                ) : <span />}
              </div>
            ))}
          </Section>

          <Section raised id="training-plan" title="Training plan">
            <UrlField label="Plan address" hint="The start screen shows the next open trainer session from this address. Leave it empty to hide it."
              value={s.planUrl} placeholder="http://localhost:3000/api/training/ride" onCommit={(v) => update({ planUrl: v })} />
          </Section>

          <Section raised id="appearance" title="Appearance">
            <Row label="Theme">
              <Select label="Theme" value={s.theme} onChange={(v) => { const theme = v as ThemeName; applyTheme(theme); update({ theme }) }}>
                {THEMES.map((t) => <option key={t} value={t}>{THEME_LABELS[t]}</option>)}
              </Select>
            </Row>
            <ReadOnly label="Units" value="km/h, kg" />
          </Section>

          <Section raised id="shortcuts" title="Shortcuts" description="Click a key, then press the new key for it. Escape cancels.">
            <ul className="flex flex-col gap-2">
              {(Object.keys(s.shortcuts) as Action[]).map((a) => (
                <li key={a} className={ROW_INLINE}>
                  <span>{ACTION_LABELS[a]}</span>
                  <button type="button" aria-label={`Rebind ${ACTION_LABELS[a]}`} className={`${button} w-full ${capturing === a ? 'border-accent text-accent' : ''}`}
                    onClick={() => { setShortcutError(null); setCapturing(a) }}>
                    {capturing === a ? 'Press a key' : bindingLabel(s.shortcuts[a])}
                  </button>
                </li>
              ))}
            </ul>
            {shortcutError ? <p role="alert" className="text-sm text-out">{shortcutError}</p> : null}
            <button type="button" className={`${button} self-start`} onClick={() => { setCapturing(null); setShortcutError(null); update({ shortcuts: DEFAULT_SETTINGS.shortcuts }) }}>
              Reset to defaults
            </button>
          </Section>

          <Section raised id="data" title="Data" description="Rides and settings live in this browser only. A backup moves them to another browser or computer.">
            <div className={ROW}>
              <RowText label="Save folder" hint={!folderSupported()
                ? 'Needs Chrome or Edge'
                : folder
                  ? `After each ride the .fit and a backup are saved to ${folder}`
                  : 'Pick a folder, for example in Documents or iCloud Drive, and each ride saves its .fit and a backup there'} />
              {folderSupported() && folder !== undefined ? (
                <div className="flex gap-2">
                  <button type="button" className={`${button} flex-1`} onClick={() => void onChooseFolder()}>{folder ? 'Change' : 'Choose folder'}</button>
                  {folder ? <button type="button" className={button} aria-label="Forget save folder" onClick={() => void onForgetFolder()}>Forget</button> : null}
                </div>
              ) : <span />}
            </div>
            {persisted === null ? null : (
              <ReadOnly label="Storage" hint={persisted ? 'The browser keeps your rides, even when the disk runs full' : 'The browser may clear your rides when the disk runs full'}
                value={persisted ? 'Protected' : 'Not protected'} />
            )}
            <div className="flex flex-wrap gap-3">
              <button type="button" className={button} onClick={async () => download(backupFileName(), await exportBackup())}>Export backup</button>
              <label className={`${button} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
                Import backup
                <input type="file" accept="application/json,.json" className="sr-only" aria-label="Import backup"
                  onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = '' }} />
              </label>
            </div>
            <div className="flex flex-col gap-3 border-t border-border pt-5">
              {confirmDelete ? (
                <>
                  <p>Delete every ride? This cannot be undone.</p>
                  <div className="flex gap-3">
                    <button type="button" className={dangerSolid} onClick={() => void onDeleteRides()}>Yes, delete</button>
                    <button type="button" className={button} onClick={() => setConfirmDelete(false)}>Cancel</button>
                  </div>
                </>
              ) : (
                <button type="button" className={`${danger} self-start`} onClick={() => setConfirmDelete(true)}>Delete all rides</button>
              )}
            </div>
            {dataMessage ? <p role="status" className="text-sm text-muted">{dataMessage}</p> : null}
          </Section>
        </div>
      </div>
    </div>
  )
}
