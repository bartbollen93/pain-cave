import { deleteDB, openDB, type IDBPDatabase } from 'idb'

const NAME = 'trainer'
let dbPromise: Promise<IDBPDatabase> | null = null

export function getDb(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(NAME, 1, {
    upgrade(db) {
      db.createObjectStore('settings')
      db.createObjectStore('workouts', { keyPath: 'id' })
      db.createObjectStore('rides', { keyPath: 'id' })
      const samples = db.createObjectStore('samples', { keyPath: ['rideId', 't'] })
      samples.createIndex('rideId', 'rideId')
    },
  })
  return dbPromise
}

/** Closes the connection and deletes the database. Used by tests. */
export async function resetDb(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise
    db.close()
    dbPromise = null
  }
  await deleteDB(NAME)
}
