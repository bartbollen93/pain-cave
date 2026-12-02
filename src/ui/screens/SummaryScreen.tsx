import { useMemo, useState, useEffect } from 'react'
import { BUTTON_SECONDARY } from '../components/buttons'
import { ftpFromTest } from '../../ftpTest/ftpTest'
import { withFtp } from '../../profile/rider'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../../storage/settings'
import { FtpResultDialog } from '../components/FtpResultDialog'
import { ExportButtons, RideStats } from '../components/RideReport'
import { useRideReport } from '../components/useRideReport'
import type { Ride, RideSample } from '../../storage/rides'

// loadReleaseFailed: the trainer did not confirm the last load release, so it may still hold a load.
type Props = { ride: Ride; samples?: RideSample[]; loadReleaseFailed?: boolean; showFtpResult?: boolean; onDone: () => void }

// The screen right after a ride. An activity opened later shows the same report in ActivityDialog.
export function SummaryScreen({ ride, samples: given, loadReleaseFailed = false, showFtpResult = false, onDone }: Props) {
  const ftpResult = useMemo(() => (ride.ftpTestPower ? ftpFromTest(ride.ftpTestPower) : null), [ride.ftpTestPower])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [popupOpen, setPopupOpen] = useState(showFtpResult)
  useEffect(() => {
    if (!ftpResult) return
    let live = true
    void loadSettings()
      .catch((e: unknown) => {
        console.warn('Could not load the settings', e)
        return DEFAULT_SETTINGS
      })
      .then((s) => { if (live) setSettings(s) })
    return () => { live = false }
  }, [ftpResult])
  const { samples, stats, download } = useRideReport(ride, given)

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 bg-bg p-6 text-fg">
      <header>
        <h1 className="text-2xl font-semibold">{ride.name}</h1>
        <p className="text-muted">Ride complete</p>
      </header>
      {loadReleaseFailed ? (
        <div role="alert" className="rounded-2xl bg-out px-6 py-3 text-lg font-semibold text-on-zone">
          Load release failed, stop pedalling hard
        </div>
      ) : null}
      <RideStats ride={ride} stats={stats} ftpResult={showFtpResult ? null : ftpResult} />
      {/* Same 3-column grid and gap as the stat cards, so the button edges line up with the cards. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <ExportButtons onDownload={download} disabled={!samples} />
        <button type="button" onClick={onDone} className={`${BUTTON_SECONDARY} rounded-2xl px-6 py-3 sm:col-span-3`}>Done</button>
      </div>
      {ftpResult && popupOpen && settings ? (
        <FtpResultDialog
          result={ftpResult}
          currentFtp={settings.ftp}
          onSave={async (ftp) => {
            // Read again: the theme key may have saved settings while the result was open.
            const current = await loadSettings()
            await saveSettings({ ...current, ...withFtp(current, ftp, 'test') })
          }}
          onClose={() => setPopupOpen(false)}
        />
      ) : null}
    </main>
  )
}
