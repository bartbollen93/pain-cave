import { useMemo, useRef } from 'react'
import { ftpFromTest } from '../../ftpTest/ftpTest'
import { formatDateTime } from '../../metrics/rideStats'
import type { Ride, RideSample } from '../../storage/rides'
import { BUTTON_SECONDARY } from './buttons'
import { Popup, PopupClose } from './Popup'
import { ExportButtons, RideStats } from './RideReport'
import { useRideReport } from './useRideReport'

// A finished ride opened from the activity list, in the same popup as a workout's details. It shows the report
// the summary showed after the ride. An FTP test result is a stat card here: saving it as the FTP happens after the ride.
export function ActivityDialog({ ride, samples: given, onClose }: { ride: Ride; samples?: RideSample[]; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const ftpResult = useMemo(() => (ride.ftpTestPower ? ftpFromTest(ride.ftpTestPower) : null), [ride.ftpTestPower])
  const { samples, stats, download } = useRideReport(ride, given)
  return (
    <Popup
      title={ride.name}
      subtitle={formatDateTime(ride.startedAt)}
      closeLabel="Close activity"
      part="activity-detail"
      backdropTestId="activity-backdrop"
      focusRef={closeRef}
      onClose={onClose}
    >
      {/* Only the report scrolls, so the name and the buttons stay in view on a low screen. */}
      <div data-part="activity-report" className="-mx-1 flex min-h-0 shrink flex-col gap-4 overflow-y-auto px-1">
        <RideStats ride={ride} stats={stats} ftpResult={ftpResult} raised />
      </div>
      {/* Same 3-column grid as on the summary after a ride; on a phone too, so the report keeps most of the height. */}
      <div className="grid shrink-0 grid-cols-3 gap-2 sm:gap-4">
        <ExportButtons onDownload={download} disabled={!samples} compact />
        <PopupClose buttonRef={closeRef} className={`${BUTTON_SECONDARY} col-span-3 rounded-2xl px-6 py-3`}>Close</PopupClose>
      </div>
    </Popup>
  )
}
