import type { SQLiteDatabase } from 'expo-sqlite'

import { readBackup } from '@/db/backup'
import { openBackupZip, packBackup, type OpenedBackup } from '@/lib/backup-zip'
import { toISODate } from '@/lib/format'

// Browser preview: same format, using a download and a file picker.
export async function exportBackup(db: SQLiteDatabase) {
  const chunks: Uint8Array[] = []
  const result = await packBackup(
    await readBackup(db),
    async () => null,
    async (chunk) => void chunks.push(chunk)
  )
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(chunks as BlobPart[], { type: 'application/zip' }))
  link.download = `mi-campo-${toISODate(new Date())}.zip`
  link.click()
  return result
}

export async function pickBackup(): Promise<(OpenedBackup & { close: () => void }) | null> {
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
  if (!file) return null
  const opened = await openBackupZip({
    size: file.size,
    read: async (start, length) =>
      new Uint8Array(await file.slice(start, start + length).arrayBuffer()),
  })
  return { ...opened, close: () => {} }
}

export async function restorePhoto() {}
