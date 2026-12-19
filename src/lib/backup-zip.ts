import { inflateSync, strFromU8, strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate'

import { validateBackup, type Backup } from '../db/backup.ts'

/*
 * The backup is a regular .zip: datos.json and the fotos/ folder. The person can open it, so those
 * names stay in Spanish. It is written and read in chunks to avoid loading every photo into memory.
 */

const DATA_FILE = 'datos.json'
const DAMAGED = 'El archivo está dañado o incompleto.'

/** Name the app gives to its photos. Any other is ignored when restoring. */
export const isPhoto = (file: string) => /^[0-9a-f-]{36}\.jpg$/i.test(file)

export async function packBackup(
  backup: Backup,
  readPhoto: (file: string) => Promise<Uint8Array | null>,
  write: (chunk: Uint8Array) => Promise<void>
): Promise<{ photos: number, missing: number }> {
  const pending: Uint8Array[] = []
  let failure: Error | null = null
  const zip = new Zip((error, chunk) => {
    if (error) failure = error
    else pending.push(chunk)
  })
  const flush = async () => {
    if (failure) throw failure
    for (const chunk of pending.splice(0)) await write(chunk)
  }

  const data = new ZipDeflate(DATA_FILE, { level: 6 })
  zip.add(data)
  data.push(strToU8(JSON.stringify(backup)), true)
  await flush()

  let photos = 0
  let missing = 0
  for (const { file, deleted_at } of backup.tables.photos ?? []) {
    if (deleted_at || typeof file !== 'string' || !isPhoto(file)) continue
    const bytes = await readPhoto(file)
    if (!bytes) {
      missing++
      continue
    }
    const entry = new ZipPassThrough(`fotos/${file}`) // a JPG is already compressed
    zip.add(entry)
    entry.push(bytes, true)
    await flush()
    photos++
  }
  zip.end()
  await flush()
  return { photos, missing }
}

export type Source = {
  size: number
  read: (start: number, length: number) => Promise<Uint8Array>
}
type Entry = { name: string, method: number, length: number, position: number }

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength)

/** Reads the index at the end of every .zip. */
async function readIndex(source: Source): Promise<Entry[]> {
  const tailLength = Math.min(source.size, 22 + 65_535)
  const tail = await source.read(source.size - tailLength, tailLength)
  const v = view(tail)
  let end = tail.length - 22
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error(DAMAGED)

  const index = await source.read(v.getUint32(end + 16, true), v.getUint32(end + 12, true))
  const vi = view(index)
  const entries: Entry[] = []
  const count = v.getUint16(end + 10, true)
  let p = 0
  while (entries.length < count) {
    if (vi.getUint32(p, true) !== 0x02014b50) throw new Error(DAMAGED)
    const nameLength = vi.getUint16(p + 28, true)
    entries.push({
      name: strFromU8(index.subarray(p + 46, p + 46 + nameLength)),
      method: vi.getUint16(p + 10, true),
      length: vi.getUint32(p + 20, true),
      position: vi.getUint32(p + 42, true),
    })
    p += 46 + nameLength + vi.getUint16(p + 30, true) + vi.getUint16(p + 32, true)
  }
  return entries
}

async function extract(source: Source, entry: Entry): Promise<Uint8Array> {
  const header = view(await source.read(entry.position, 30))
  if (header.getUint32(0, true) !== 0x04034b50) throw new Error(DAMAGED)
  const dataStart = entry.position + 30 + header.getUint16(26, true) + header.getUint16(28, true)
  const bytes = await source.read(dataStart, entry.length)
  if (bytes.length !== entry.length) throw new Error(DAMAGED)
  return entry.method === 0 ? bytes : inflateSync(bytes)
}

export type OpenedBackup = {
  backup: Backup
  photos: { file: string, read: () => Promise<Uint8Array> }[]
}

export async function openBackupZip(source: Source): Promise<OpenedBackup> {
  let entries: Entry[]
  let raw: unknown
  try {
    entries = await readIndex(source)
    const data = entries.find((entry) => entry.name === DATA_FILE)
    raw = data ? JSON.parse(strFromU8(await extract(source, data))) : null
  } catch {
    throw new Error(DAMAGED)
  }
  return {
    backup: validateBackup(raw),
    photos: entries
      .map((entry) => ({
        file: entry.name.replace(/^fotos\//, ''),
        read: () => extract(source, entry),
      }))
      .filter((f) => isPhoto(f.file)),
  }
}
