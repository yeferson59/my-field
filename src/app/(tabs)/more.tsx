import { useRouter } from 'expo-router'
import { openDatabaseAsync, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useState } from 'react'
import { Linking } from 'react-native'

import { AppText, Button, Section, TabScreen } from '@/components/ui'
import { countRecords, mergeBackup } from '@/db/backup'
import { readSetting, saveSetting } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { exportBackup, pickBackup, restorePhoto } from '@/lib/backup-file'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { shortDate, toISODate } from '@/lib/format'
import { notificationStatus, requestNotifications, scheduleNotifications } from '@/lib/reminders'

const LAST_BACKUP = 'last_backup'

const load = async (db: SQLiteDatabase) => ({
  last: await readSetting(db, LAST_BACKUP),
  notifications: await notificationStatus(),
})

const NOTIFICATION_TEXT = {
  enabled: 'Activados. A las 6 de la mañana te aviso lo que toca ese día, y lo que hay que cobrar o pagar, aunque no haya internet.',
  'not-asked': 'Actívalos para que el teléfono te avise lo que toca cada día.',
  blocked: 'Están apagados en los ajustes del teléfono.',
  unavailable: 'Los avisos solo funcionan en el teléfono.',
} as const

export default function MoreScreen() {
  const router = useRouter()
  const db = useSQLiteContext()
  const { data, reload } = useQuery(load)
  const [busy, setBusy] = useState<'backup' | 'restore' | null>(null)

  const run = async (which: 'backup' | 'restore', error: string, action: () => Promise<void>) => {
    setBusy(which)
    try {
      await action()
    } catch (e) {
      showAlert(error, e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const create = () =>
    run('backup', 'No se pudo crear la copia', async () => {
      const { missing } = await exportBackup(db)
      await saveSetting(db, LAST_BACKUP, toISODate(new Date()))
      await reload()
      if (missing > 0) {
        showAlert('Copia creada con fotos faltantes', `No se encontraron ${missing} fotos.`)
      }
    })

  const restore = () =>
    run('restore', 'No se pudo restaurar', async () => {
      const opened = await pickBackup()
      if (!opened) return
      try {
        const { backup, photos } = opened
        const proceed = await askConfirmation(
          `Copia del ${shortDate(toISODate(new Date(backup.created_at)))}`,
          `Tiene ${countRecords(backup, 'plantings')} siembras, ${countRecords(backup, 'activities')} actividades y ${photos.length} fotos. ` +
            'Se suma a lo que hay en este teléfono, sin borrar nada.',
          'Restaurar'
        )
        if (!proceed) return
        // Photos first: if something fails, the database stays as it was.
        for (const f of photos) await restorePhoto(f.file, f.read)
        const scratch = await openDatabaseAsync(':memory:', { useNewConnection: true })
        try {
          await mergeBackup(db, scratch, backup)
        } finally {
          await scratch.closeAsync()
        }
        showAlert('Listo', 'La copia quedó restaurada.')
      } finally {
        opened.close()
      }
    })

  const enableNotifications = async () => {
    if (data?.notifications === 'blocked') {
      await Linking.openSettings()
      return
    }
    await requestNotifications()
    await scheduleNotifications(db)
    await reload()
  }

  return (
    <TabScreen title="Más">
      <Section title="Bodega">
        <AppText>El abono, la semilla y lo demás que compraste y todavía no has usado.</AppText>
        <Button type="secondary" title="Ver bodega" onPress={() => router.push('/store')} />
      </Section>
      <Section title="Cuentas">
        <AppText>Cuánto has gastado y vendido, y qué siembra te rindió más.</AppText>
        <Button type="secondary" title="Ver cuentas" onPress={() => router.push('/accounts')} />
        <Button
          type="secondary"
          title="Por cobrar y por pagar"
          onPress={() => router.push('/debts')}
        />
        <Button
          type="secondary"
          title="Anotar gasto de la finca"
          onPress={() => router.push('/expense')}
        />
      </Section>
      <Section title="Copia de seguridad">
        <AppText>
          Tus datos solo están en este teléfono. Guarda una copia en Archivos, en una memoria USB o
          envíatela cuando haya señal.
        </AppText>
        <AppText v="muted">
          {data?.last
            ? `Última copia creada: ${shortDate(data.last)}`
            : 'Aún no has creado ninguna copia.'}
        </AppText>
        <Button
          title={busy === 'backup' ? 'Creando…' : 'Crear copia'}
          disabled={busy !== null}
          onPress={() => void create()}
        />
        <Button
          type="secondary"
          title={busy === 'restore' ? 'Restaurando…' : 'Restaurar una copia'}
          disabled={busy !== null}
          onPress={() => void restore()}
        />
      </Section>
      {data ? (
        <Section title="Avisos">
          <AppText>{NOTIFICATION_TEXT[data.notifications]}</AppText>
          {data.notifications === 'not-asked' || data.notifications === 'blocked' ? (
            <Button
              type="secondary"
              title={data.notifications === 'blocked' ? 'Abrir ajustes' : 'Activar avisos'}
              onPress={() => void enableNotifications()}
            />
          ) : null}
        </Section>
      ) : null}
    </TabScreen>
  )
}
