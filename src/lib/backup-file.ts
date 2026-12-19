import { Directory, File, FileMode, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import type { SQLiteDatabase } from 'expo-sqlite'

import { readBackup } from '@/db/backup'
import { openBackupZip, packBackup, type OpenedBackup } from '@/lib/backup-zip'
import { toISODate } from '@/lib/format'
import { photoFile } from '@/lib/photos'

/** Creates the .zip and opens the share menu (Files, WhatsApp, Drive…). */
export async function exportBackup(
  db: SQLiteDatabase
): Promise<{ photos: number, missing: number }> {
  const folder = new Directory(Paths.cache, 'backups')
  if (folder.exists) folder.delete() // older backups, already shared
  folder.create({ intermediates: true })

  const file = new File(folder, `mi-campo-${toISODate(new Date())}.zip`)
  file.create()
  const output = file.open(FileMode.WriteOnly)
  let result
  try {
    result = await packBackup(
      await readBackup(db),
      async (name) => {
        const photo = photoFile(name)
        return photo.exists ? await photo.bytes() : null
      },
      (chunk) => output.writeBytes(chunk)
    )
  } finally {
    output.close()
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/zip',
    UTI: 'public.zip-archive',
    dialogTitle: 'Guardar copia de seguridad',
  })
  return result
}

/** Lets the person pick a file and opens it. `null` if they cancel. */
export async function pickBackup(): Promise<(OpenedBackup & { close: () => void }) | null> {
  const picked = await File.pickFileAsync()
  if (picked.canceled) return null
  const file = picked.result
  const entry = file.open(FileMode.ReadOnly)
  try {
    const opened = await openBackupZip({
      size: file.size ?? 0,
      read: async (start, length) => {
        entry.offset = start
        return entry.readBytes(length)
      },
    })
    return { ...opened, close: () => entry.close() }
  } catch (error) {
    entry.close()
    throw error
  }
}

export async function restorePhoto(file: string, bytes: () => Promise<Uint8Array>) {
  const target = photoFile(file)
  if (target.exists) return
  target.parentDirectory.create({ intermediates: true, idempotent: true })
  await target.write(await bytes())
}
