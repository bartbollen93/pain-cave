import { useEffect, useRef, useState } from 'react'
import { BUTTON_SECONDARY } from '../components/buttons'
import { ActivityList } from '../components/ActivityOverview'
import { DEFAULT_SETTINGS, loadSettings } from '../../storage/settings'
import type { Ride } from '../../storage/rides'

type Props = { onBack: () => void; onOpenRide: (ride: Ride) => void }

// Every finished ride, so the home screen only needs the latest few and keeps its height.
export function ActivitiesScreen({ onBack, onOpenRide }: Props) {
  const [ftp, setFtp] = useState<number | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    let live = true
    loadSettings().then((s) => { if (live) setFtp(s.ftp) }, () => { if (live) setFtp(DEFAULT_SETTINGS.ftp) })
    return () => { live = false }
  }, [])
  return (
    <main className="min-h-screen bg-bg text-fg">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-8">
        <header className="flex flex-col gap-4">
          <button type="button" onClick={onBack} className={`${BUTTON_SECONDARY} inline-flex h-10 items-center gap-1.5 self-start rounded-lg pr-4 pl-3 text-sm font-semibold`}>
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4">
              <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Home
          </button>
          <h1 ref={title} tabIndex={-1} className="font-numeric text-[28px] font-bold outline-none">Activities</h1>
        </header>
        {ftp === null ? null : <ActivityList ftp={ftp} onOpen={onOpenRide} focusAfterDelete={title} />}
      </div>
    </main>
  )
}
