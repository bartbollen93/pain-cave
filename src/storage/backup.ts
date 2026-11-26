import { getDb } from './db'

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

export async function importBackup(json: string): Promise<void> {
  const data = JSON.parse(json)
  if (!data || data.version !== 1) throw new Error('Unsupported backup version')
  const db = await getDb()
  const tx = db.transaction(['settings', 'workouts', 'rides', 'samples'], 'readwrite')
  const ops: Promise<unknown>[] = []
  for (const name of ['workouts', 'rides', 'samples'] as const) {
    ops.push(tx.objectStore(name).clear())
    for (const row of data[name] ?? []) ops.push(tx.objectStore(name).put(row))
  }
  if (data.settings) ops.push(tx.objectStore('settings').put(data.settings, 'settings'))
  await Promise.all([...ops, tx.done])
}
