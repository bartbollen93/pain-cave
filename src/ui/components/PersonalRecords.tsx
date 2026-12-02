import { formatDay } from '../../metrics/rideStats'
import { RECORD_SECONDS, recordLabel, type PersonalRecord } from '../../records/records'
import { usePersonalRecords } from '../../records/usePersonalRecords'

// Every record duration on the profile, with the ride that set it.
export function PersonalRecordList() {
  const records = usePersonalRecords()
  if (!records) return null
  const bySec = new Map(records.map((r) => [r.sec, r]))
  return (
    <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
      {RECORD_SECONDS.map((sec) => {
        const r = bySec.get(sec)
        return (
          <li key={sec} className="grid grid-cols-[4rem_5rem_minmax(0,1fr)] items-center gap-3 px-3 py-2">
            <span className="text-muted">{recordLabel(sec)}</span>
            {r ? <span className="text-right font-numeric font-semibold">{r.watts} W</span> : <span className="text-right text-muted">None yet</span>}
            <span className="truncate text-right text-sm text-muted">{r ? `${r.rideName}, ${formatDay(r.startedAt)}` : ''}</span>
          </li>
        )
      })}
    </ul>
  )
}

// On a ride summary: the records this ride holds. Nothing when it holds none.
// raised: inside a popup, whose panel colour the card would otherwise disappear into.
export function RecordsHeld({ rideId, raised = false }: { rideId: string; raised?: boolean }) {
  const records = usePersonalRecords()
  const held: PersonalRecord[] = (records ?? []).filter((r) => r.rideId === rideId)
  if (held.length === 0) return null
  return (
    <section aria-label="Personal records" className={`theme-card flex flex-col gap-3 rounded-2xl p-5 ${raised ? 'bg-panel-raised' : 'bg-panel'}`}>
      <h2 className="text-sm text-muted">Personal records</h2>
      <ul className="flex flex-wrap gap-x-8 gap-y-2">
        {held.map((r) => (
          <li key={r.sec} className="flex items-baseline gap-2">
            <span className="text-muted">{recordLabel(r.sec)}</span>
            <span className="font-numeric text-2xl font-semibold text-accent">{r.watts} W</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
