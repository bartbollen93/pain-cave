import { useMemo, useState, useEffect } from 'react'
import { BUTTON_SECONDARY } from '../components/buttons'
import { ftpFromTest } from '../../ftpTest/ftpTest'
import { withFtp } from '../../profile/rider'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../../storage/settings'
import { FtpResultDialog } from '../components/FtpResultDialog'
import { ExportButtons, RideStats } from '../components/RideReport'
import { useRideReport } from '../components/useRideReport'
import { useFolderSave } from '../components/useFolderSave'
import type { FolderSave } from '../../storage/folder'
import type { Ride, RideSample } from '../../storage/rides'

// loadReleaseFailed: the trainer did not confirm the last load release, so it may still hold a load.
// saveToFolder: write the .fit and a backup to the folder chosen in Settings, right after the ride.
type Props = {
  ride: Ride; samples?: RideSample[]; loadReleaseFailed?: boolean; showFtpResult?: boolean; saveToFolder?: boolean; onDone: () => void
}

// One line under the buttons on what happened to the chosen folder, with a button when Chrome wants permission or a write failed.
function FolderStatus({ result, saving, onRetry }: { result: FolderSave | null; saving: boolean; onRetry: () => void }) {
  if (!result || result.status === 'none') return null
  const retry = (label: string) => (
    <button type="button" onClick={onRetry} disabled={saving} className={`${BUTTON_SECONDARY} rounded-lg px-4 py-1.5 text-sm font-semibold`}>{label}</button>
  )
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted">
      {result.status === 'saved' ? <p>Saved the .fit and a backup to {result.folder}.</p> : null}
      {result.status === 'needs-access' ? <><p>Chrome needs your permission to save to {result.folder}.</p>{retry(`Save to ${result.folder}`)}</> : null}
      {result.status === 'failed' ? <><p>Could not save to {result.folder}: {result.error}.</p>{retry('Try again')}</> : null}
    </div>
  )
}

// The screen right after a ride. An activity opened later shows the same report in ActivityDialog.
export function SummaryScreen({ ride, samples: given, loadReleaseFailed = false, showFtpResult = false, saveToFolder = false, onDone }: Props) {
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
  const folder = useFolderSave(ride, samples, saveToFolder)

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
      <FolderStatus result={folder.result} saving={folder.saving} onRetry={() => void folder.retry()} />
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
