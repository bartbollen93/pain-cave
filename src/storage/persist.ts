// Asks the browser to keep this site's storage, so Chrome never evicts the rides under disk pressure.
// Clearing the site data by hand still deletes them. Resolves to whether the storage is persistent.
export async function persistStorage(): Promise<boolean> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
  if (!storage?.persist || !storage.persisted) return false
  try {
    if (await storage.persisted()) return true
    return await storage.persist()
  } catch {
    return false
  }
}

// Whether the storage is persistent already, without asking for it. False where the browser cannot tell.
export async function isStoragePersisted(): Promise<boolean> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
  if (!storage?.persisted) return false
  try {
    return await storage.persisted()
  } catch {
    return false
  }
}
