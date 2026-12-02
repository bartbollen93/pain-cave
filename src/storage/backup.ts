import { getDb } from './db'

const pad = (n: number) => String(n).padStart(2, '0')

// trainer-backup-2026-12-02.json: one file per day, so a second backup on the same day replaces the first.
export function backupFileName(d = new Date()): string {
  return `trainer-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

export async function exportBackup(): Promise<string> {
  const db = await getDb()
  const [settings, workouts, rides, samples] = await Promise.all([
    db.get('settings', 'settings'),
    db.getAll('workouts'),
    db.getAll('rides'),
    db.getAll('samples'),
  ])
  return JSON.stringify({ version: 1, settings: settings ?? null, workouts, rides, samples })
}

function validate(data: unknown): asserts data is {
  version: 1; settings?: unknown; workouts?: Record<string, unknown>[]; rides?: Record<string, unknown>[]; samples?: Record<string, unknown>[]
} {
  const d = data as Record<string, unknown> | null
  if (!d || typeof d !== 'object' || d.version !== 1) throw new Error('Unsupported backup version')
  const keys: Record<string, string[]> = { workouts: ['id'], rides: ['id'], samples: ['rideId', 't'] }
  for (const [name, fields] of Object.entries(keys)) {
    const rows = d[name] ?? []
    if (!Array.isArray(rows)) throw new Error(`Invalid backup: ${name} is not a list`)
    for (const row of rows) {
      if (!row || typeof row !== 'object' || fields.some((f) => (row as Record<string, unknown>)[f] == null)) {
        throw new Error(`Invalid backup: a row in ${name} lacks its key`)
      }
    }
  }
}

// A backup from before profiles has no name and no welcome: keep the rider's own, so the welcome does not come back.
function keepRider(imported: Record<string, unknown>, current: Record<string, unknown> | undefined): Record<string, unknown> {
  if ('welcomed' in imported) return imported
  return { ...imported, welcomed: true, name: typeof current?.name === 'string' ? current.name : '' }
}

export async function importBackup(json: string): Promise<void> {
  const data = JSON.parse(json)
  validate(data)
  const db = await getDb()
  const settings = data.settings ? keepRider(data.settings as Record<string, unknown>, await db.get('settings', 'settings')) : null
  const tx = db.transaction(['settings', 'workouts', 'rides', 'samples'], 'readwrite')
  const ops: Promise<unknown>[] = []
  try {
    for (const name of ['workouts', 'rides', 'samples'] as const) {
      ops.push(tx.objectStore(name).clear())
      for (const row of data[name] ?? []) ops.push(tx.objectStore(name).put(row))
    }
    if (settings) ops.push(tx.objectStore('settings').put(settings, 'settings'))
  } catch (e) {
    tx.abort()
    await Promise.allSettled([...ops, tx.done])
    throw e
  }
  await Promise.all([...ops, tx.done])
}
