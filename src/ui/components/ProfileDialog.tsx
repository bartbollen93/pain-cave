import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { withFtp, withMaxHr } from '../../profile/rider'
import type { Settings } from '../../storage/settings'
import { useEditableSettings } from '../../storage/useEditableSettings'
import { BUTTON_SECONDARY } from './buttons'
import { FtpHistory } from './FtpHistory'
import { PersonalRecordList } from './PersonalRecords'
import { Popup, PopupClose } from './Popup'
import { NumberField, Section, TextField } from './settingsFields'

// onChanged: called once something is saved, so the screen behind can read its data again when the popup closes.
type Props = { onClose: () => void; onChanged?: () => void }

const CLOSE = `${BUTTON_SECONDARY} min-h-12 w-full rounded-xl px-6 text-lg font-semibold sm:w-auto sm:min-w-36`

// The rider: their name and the numbers workout targets, zones and virtual speed are worked out from, with their
// records and FTP history. In the same popup as Settings, over the start screen.
export function ProfileDialog({ onClose, onChanged = () => {} }: Props) {
  const [s, saveChange] = useEditableSettings()
  const [now] = useState(() => Date.now())
  const closeRef = useRef<HTMLButtonElement>(null)
  const changed = useRef(onChanged)
  useEffect(() => {
    changed.current = onChanged
  })
  const update = useCallback((patch: Partial<Settings>) => {
    saveChange(patch)
    changed.current()
  }, [saveChange])

  const frame = (body: ReactNode) => (
    <Popup title="Profile" subtitle="Changes are saved as you make them." closeLabel="Close profile" part="profile"
      backdropTestId="profile-backdrop" focusRef={closeRef} onClose={onClose}>
      {body}
      <div className="flex shrink-0 justify-end">
        <PopupClose buttonRef={closeRef} className={CLOSE}>Close</PopupClose>
      </div>
    </Popup>
  )

  if (!s) return frame(<p className="text-muted">Loading</p>)
  return frame(
    // Only the profile scrolls, so the title and Close stay in view.
    <div data-part="profile-body" className="-mx-1 flex min-h-0 shrink flex-col gap-6 overflow-y-auto px-1">
      <Section raised id="you" title="You" description="Workout targets, zones and virtual speed are worked out from these.">
        <TextField label="Name" hint="Used to greet you on the home screen" value={s.name} placeholder="Your name" onCommit={(v) => update({ name: v })} />
        <NumberField label="FTP" hint="Workout targets are a share of this" value={s.ftp} min={50} max={600} unit="W" onCommit={(n) => update(withFtp(s, n, 'manual'))} />
        <NumberField label="Weight" hint={s.riderKg == null ? 'Add your weight for a better speed' : 'Used for virtual speed'}
          value={s.riderKg} min={30} max={200} step={0.1} unit="kg" onCommit={(n) => update({ riderKg: n })} />
        <NumberField label="Max heart rate" hint="The highest heart rate you reach" value={s.maxHr} min={100} max={230} unit="bpm"
          onCommit={(n) => update(withMaxHr(s, n))} />
      </Section>
      <Section raised id="personal-records" title="Personal records" description="Your best average power over each duration, from every ride.">
        <PersonalRecordList />
      </Section>
      <Section raised id="ftp-history" title="FTP history" description="Your FTP over time, from changes you make and FTP tests you ride.">
        <FtpHistory history={s.ftpHistory} now={now} />
      </Section>
    </div>,
  )
}
