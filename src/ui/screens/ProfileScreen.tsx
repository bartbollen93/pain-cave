import { useState } from 'react'
import { withFtp, withMaxHr } from '../../profile/rider'
import { FtpHistory } from '../components/FtpHistory'
import { PersonalRecordList } from '../components/PersonalRecords'
import { NumberField, ScreenHeader, Section, TextField } from '../components/settingsFields'
import { useEditableSettings } from '../../storage/useEditableSettings'

type Props = { onBack: () => void }

// The rider: their name and the numbers workout targets, zones and virtual speed are worked out from.
export function ProfileScreen({ onBack }: Props) {
  const [s, update] = useEditableSettings()
  const [now] = useState(() => Date.now())
  if (!s) return <main className="min-h-screen bg-bg p-6 text-muted">Loading</main>
  return (
    <main className="min-h-screen bg-bg text-fg">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-8">
        <ScreenHeader title="Profile" subtitle="Changes are saved as you make them." onBack={onBack} />
        <Section id="you" title="You" description="Workout targets, zones and virtual speed are worked out from these.">
          <TextField label="Name" hint="Used to greet you on the home screen" value={s.name} placeholder="Your name" onCommit={(v) => update({ name: v })} />
          <NumberField label="FTP" hint="Workout targets are a share of this" value={s.ftp} min={50} max={600} unit="W" onCommit={(n) => update(withFtp(s, n, 'manual'))} />
          <NumberField label="Weight" hint={s.riderKg == null ? 'Add your weight for a better speed' : 'Used for virtual speed'}
            value={s.riderKg} min={30} max={200} step={0.1} unit="kg" onCommit={(n) => update({ riderKg: n })} />
          <NumberField label="Max heart rate" hint="The highest heart rate you reach" value={s.maxHr} min={100} max={230} unit="bpm"
            onCommit={(n) => update(withMaxHr(s, n))} />
        </Section>
        <Section id="personal-records" title="Personal records" description="Your best average power over each duration, from every ride.">
          <PersonalRecordList />
        </Section>
        <Section id="ftp-history" title="FTP history" description="Your FTP over time, from changes you make and FTP tests you ride.">
          <FtpHistory history={s.ftpHistory} now={now} />
        </Section>
      </div>
    </main>
  )
}
