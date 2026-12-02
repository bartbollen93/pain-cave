import { fitFileName, rideToFit } from '../export/fit'
import { backupFileName, exportBackup } from './backup'
import { getDb } from './db'
import type { Ride, RideSample } from './rides'

// The folder the rider picked for the .fit files and the backup, through the File System Access API (Chrome and Edge).
// Its handle is kept in the settings store under its own key, so a backup neither carries nor replaces it.
const KEY = 'folder'

type Mode = { mode: 'readwrite' }
// The permission calls are in Chrome but not yet in the DOM types.
export type FolderHandle = FileSystemDirectoryHandle & {
  queryPermission?: (d: Mode) => Promise<PermissionState>
  requestPermission?: (d: Mode) => Promise<PermissionState>
}
type Picker = (o: Mode & { id?: string; startIn?: string }) => Promise<FolderHandle>

function picker(): Picker | undefined {
  return typeof window === 'undefined' ? undefined : (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker
}

export function folderSupported(): boolean {
  return Boolean(picker())
}

export async function getFolder(): Promise<FolderHandle | null> {
  return ((await (await getDb()).get('settings', KEY)) as FolderHandle | undefined) ?? null
}

// Opens the folder picker and keeps the folder. Null when the rider cancels.
export async function chooseFolder(): Promise<FolderHandle | null> {
  const pick = picker()
  if (!pick) return null
  let handle: FolderHandle
  try {
    handle = await pick({ mode: 'readwrite', id: 'pain-cave', startIn: 'documents' })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null
    throw e
  }
  await (await getDb()).put('settings', handle, KEY)
  return handle
}

export async function forgetFolder(): Promise<void> {
  await (await getDb()).delete('settings', KEY)
}

// Whether the app may write to the folder. ask: show Chrome's prompt when it is needed, which only works from a click.
export async function folderAccess(handle: FolderHandle, ask: boolean): Promise<boolean> {
  const mode: Mode = { mode: 'readwrite' }
  if (!handle.queryPermission) return true
  if ((await handle.queryPermission(mode)) === 'granted') return true
  if (!ask || !handle.requestPermission) return false
  return (await handle.requestPermission(mode)) === 'granted'
}

async function writeFile(dir: FolderHandle, name: string, data: Blob): Promise<void> {
  const file = await dir.getFileHandle(name, { create: true })
  const out = await file.createWritable()
  try {
    await out.write(data)
    await out.close()
  } catch (e) {
    await out.abort().catch(() => {})
    throw e
  }
}

export type FolderSave =
  | { status: 'none' }
  | { status: 'saved'; folder: string; files: string[] }
  | { status: 'needs-access'; folder: string }
  | { status: 'failed'; folder: string; error: string }

// Writes the ride's .fit and a fresh backup to the chosen folder. ask: as for folderAccess.
export async function saveRideToFolder(ride: Ride, samples: RideSample[], ask = false): Promise<FolderSave> {
  const dir = await getFolder()
  if (!dir) return { status: 'none' }
  try {
    if (!(await folderAccess(dir, ask))) return { status: 'needs-access', folder: dir.name }
    const fit = fitFileName(ride)
    const backup = backupFileName()
    await writeFile(dir, fit, new Blob([rideToFit(ride, samples) as BlobPart], { type: 'application/octet-stream' }))
    await writeFile(dir, backup, new Blob([await exportBackup()], { type: 'application/json' }))
    return { status: 'saved', folder: dir.name, files: [fit, backup] }
  } catch (e) {
    // A folder that was moved or deleted in Finder ends up here, as a NotFoundError.
    const error = e instanceof DOMException && e.name === 'NotFoundError' ? 'the folder is gone' : e instanceof Error ? e.message : 'unknown error'
    return { status: 'failed', folder: dir.name, error }
  }
}
