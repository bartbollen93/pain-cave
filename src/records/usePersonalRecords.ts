import { useEffect, useState } from 'react'
import { loadPersonalRecords, type PersonalRecord } from './records'

// The personal records, null while they load. A failure shows as no records.
export function usePersonalRecords(): PersonalRecord[] | null {
  const [records, setRecords] = useState<PersonalRecord[] | null>(null)
  useEffect(() => {
    let live = true
    loadPersonalRecords().then((r) => { if (live) setRecords(r) }, () => { if (live) setRecords([]) })
    return () => { live = false }
  }, [])
  return records
}
