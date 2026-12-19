import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'

import { DateField } from '@/components/date-field'
import { ActivityIcon } from '@/components/icon'
import { AppText, Button, Field, Label, Sheet, TileGrid } from '@/components/ui'
import {
  completeTask,
  deleteTask,
  getPlanting,
  getTask,
  saveTask,
  type PlantingSummary,
  type Task,
} from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { ACTIVITY_TYPES } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { addDays, toISODate } from '@/lib/format'

const TYPE_OPTIONS = ACTIVITY_TYPES.map((t) => ({
  id: t.id as string,
  name: t.name,
  icon: <ActivityIcon type={t.id} size={42} />,
}))

export default function TaskScreen() {
  const { id, plantingId } = useLocalSearchParams<{ id?: string, plantingId?: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => {
      const task = id ? await getTask(db, id) : null
      const planting = await getPlanting(db, task?.planting_id ?? plantingId ?? '')
      return { task, planting }
    },
    [id, plantingId]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Recordatorio' : 'Nuevo recordatorio' }} />
      {!data ? null : !data.planting || (id && !data.task) ? (
        <Sheet>
          <AppText>Este recordatorio ya no está pendiente.</AppText>
        </Sheet>
      ) : (
        <Form task={data.task} planting={data.planting} />
      )}
    </>
  )
}

function Form({ task, planting }: { task: Task | null, planting: PlantingSummary }) {
  const db = useSQLiteContext()
  const [id] = useState(() => task?.id ?? randomUUID())
  const [nextId] = useState(() => randomUUID())
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    title: task?.title ?? '',
    type: task?.type ?? null,
    date: task?.date ?? addDays(toISODate(new Date()), 1),
    every: task?.every_days ? String(task.every_days) : '',
  })

  const save = () =>
    submit(async () => {
      const type = ACTIVITY_TYPES.find((t) => t.id === v.type)
      if (!type) {
        showAlert('Falta el tipo', 'Elige qué hay que hacer.')
        return false
      }
      const every = v.every.trim()
      if (every && !(/^\d{1,3}$/.test(every) && Number(every) > 0)) {
        showAlert('Revisa la repetición', 'Escribe cada cuántos días, por ejemplo 3.')
        return false
      }
      await saveTask(db, {
        id,
        planting_id: planting.id,
        title: v.title.trim() || type.name,
        type: type.id,
        date: v.date,
        // If the date was changed by hand, it stops moving with the planting date.
        day: task && task.date === v.date ? task.day : null,
        every_days: every ? Number(every) : null,
      })
    })

  const remove = async () => {
    if (
      !(await askConfirmation('¿Eliminar este recordatorio?', 'No podrás deshacerlo.', 'Eliminar'))
    )
      return
    await submit(() => deleteTask(db, id))
  }

  return (
    <Sheet>
      <AppText v="subtitle">
        {planting.crop} en {planting.plot_name}
      </AppText>
      <Label text="¿Qué hay que hacer?">
        <TileGrid options={TYPE_OPTIONS} value={v.type} onChange={(type) => update({ type })} />
      </Label>
      <Field
        label="Nombre (opcional)"
        placeholder="Regar el lado de abajo"
        value={v.title}
        onChangeText={(title) => update({ title })}
      />
      <DateField future label="Fecha" value={v.date} onChange={(date) => update({ date })} />
      <Field
        label="Repetir cada cuántos días (opcional)"
        keyboardType="number-pad"
        value={v.every}
        help="El siguiente se cuenta desde el día en que lo hagas."
        onChangeText={(every) => update({ every })}
      />
      <Button title="Guardar recordatorio" disabled={saving} onPress={() => void save()} />
      {task ? (
        <>
          <Button
            type="secondary"
            title="Marcar hecho sin registrar"
            disabled={saving}
            onPress={() =>
              void submit(() => completeTask(db, { id: task.id, nextId }, toISODate(new Date())))
            }
          />
          <Button
            type="danger"
            title="Eliminar recordatorio"
            disabled={saving}
            onPress={() => void remove()}
          />
        </>
      ) : null}
    </Sheet>
  )
}
