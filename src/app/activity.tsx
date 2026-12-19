import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'

import { DateField } from '@/components/date-field'
import { ActivityIcon } from '@/components/icon'
import { OwedField } from '@/components/owed-field'
import { PhotosField, type FormPhoto } from '@/components/photos-field'
import { AppText, Button, Field, Label, Options, Sheet, TileGrid } from '@/components/ui'
import {
  deleteActivity,
  getActivity,
  getTask,
  harvestWait,
  listPlantings,
  listSupplies,
  saveActivity,
  type Activity,
  type Photo,
  type PlantingSummary,
  type SupplySummary,
  type Task,
} from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { parseOwed } from '@/lib/accounts'
import { formatQuantity } from '@/lib/budget'
import { ACTIVITY_TYPES, activityTypeFor } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import {
  addDays,
  formatMoney,
  formatNumber,
  parseMoney,
  parseNumber,
  plainDate,
  toISODate,
} from '@/lib/format'
import { photoUri, savePhoto } from '@/lib/photos'
import { waitReason } from '@/lib/planting'

const TYPE_OPTIONS = ACTIVITY_TYPES.map((t) => ({
  id: t.id as string,
  name: t.name,
  icon: <ActivityIcon type={t.id} size={42} />,
}))

/** Chosen when nothing came out of the store. */
const NOT_STORED = 'none'

export default function ActivityScreen() {
  const router = useRouter()
  const { id, plantingId, taskId, supplyId } = useLocalSearchParams<{
    id?: string
    plantingId?: string
    taskId?: string
    supplyId?: string
  }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => {
      const existing = id ? await getActivity(db, id) : null
      const task = taskId ? await getTask(db, taskId) : null
      const selected = existing?.activity.planting_id ?? task?.planting_id ?? plantingId
      const plantings = (await listPlantings(db)).filter(
        (planting) => !planting.ended_on || planting.id === selected
      )
      // What ran out cannot be used, except by the activity that already used it.
      const supplies = (await listSupplies(db)).filter(
        (supply) => supply.stock > 0 || supply.id === existing?.activity.supply_id
      )
      return { existing, plantings, task, selected, supplies }
    },
    [id, plantingId, taskId]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar actividad' : 'Nueva actividad' }} />
      {!data ? null : data.plantings.length === 0 ? (
        <Sheet>
          <AppText>Primero registra una siembra para anotar sus actividades.</AppText>
          <Button title="Registrar siembra" onPress={() => router.push('/planting-form')} />
        </Sheet>
      ) : (
        <Form
          plantings={data.plantings}
          plantingId={data.selected}
          task={data.task}
          supplies={data.supplies}
          supplyId={supplyId}
          activity={data.existing?.activity ?? null}
          savedPhotos={data.existing?.photos ?? []}
        />
      )}
    </>
  )
}

function Form({
  plantings,
  plantingId,
  task,
  supplies,
  supplyId,
  activity,
  savedPhotos,
}: {
  plantings: PlantingSummary[]
  plantingId?: string
  task: Task | null
  supplies: SupplySummary[]
  supplyId?: string
  activity: Activity | null
  savedPhotos: Photo[]
}) {
  const db = useSQLiteContext()
  const [id] = useState(() => activity?.id ?? randomUUID())
  const [nextId] = useState(() => randomUUID())
  // What came out of the store is worked out when saving: here only the rest is written.
  const otherCost =
    activity?.cost != null ? activity.cost - (activity.supply_cost ?? 0) || null : null
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    plantingId:
      activity?.planting_id ?? plantingId ?? (plantings.length === 1 ? plantings[0].id : null),
    type:
      activity?.type ??
      task?.type ??
      supplies.find((supply) => supply.id === supplyId)?.type ??
      null,
    supplyId: activity?.supply_id ?? supplyId ?? null,
    date: activity?.date ?? toISODate(new Date()),
    detail: activity?.detail ?? '',
    quantity: activity?.quantity != null ? String(activity.quantity).replace('.', ',') : '',
    unit: activity?.unit ?? null,
    cost: otherCost !== null ? formatNumber(otherCost) : '',
    owed: activity?.owed != null ? formatNumber(activity.owed) : '',
    due: activity?.due_on ?? null,
    wait: activity?.waiting_days != null ? String(activity.waiting_days) : '',
    notes: activity?.notes ?? task?.title ?? '',
    photos: savedPhotos.map((photo): FormPhoto => ({
      id: photo.id,
      uri: photoUri(photo.file),
      width: 0,
      height: 0,
      file: photo.file,
    })),
  })

  const isPlan = plantings.some((planting) => planting.id === v.plantingId && planting.planned)
  // Nothing can be harvested before it is planted.
  const typeId = isPlan && v.type === 'harvest' ? null : v.type
  const type = typeId ? activityTypeFor(typeId) : null
  const units: readonly string[] = type?.units ?? []
  const choices = supplies.filter((s) => s.type === typeId)
  const supply = choices.find((s) => s.id === v.supplyId) ?? null
  // When the type changes, a unit that no longer applies goes back to the first one.
  const unit = v.unit && units.includes(v.unit) ? v.unit : (units[0] ?? null)
  const available = supply
    ? supply.stock + (supply.id === activity?.supply_id ? (activity.quantity ?? 0) : 0)
    : 0
  const cost = parseMoney(v.cost)
  const isSpraying = typeId === 'spraying'
  const wait = /^\d{1,3}$/.test(v.wait.trim()) ? Number(v.wait) : null

  const save = () =>
    submit(async () => {
      if (!v.plantingId) {
        showAlert('Falta la siembra', 'Elige en qué siembra trabajaste.')
        return false
      }
      if (!typeId || !type) {
        showAlert('Falta el tipo', 'Elige qué hiciste.')
        return false
      }
      const quantity = units.length > 0 ? parseNumber(v.quantity) : null
      if (units.length > 0 && v.quantity.trim() && quantity === null) {
        showAlert('Revisa la cantidad', 'Escribe solo el número, por ejemplo 2,5.')
        return false
      }
      if (supply && !quantity) {
        showAlert('Falta la cantidad', `Escribe cuánto usaste, en ${supply.unit}.`)
        return false
      }
      if (v.cost.trim() && cost === null) {
        showAlert('Revisa el costo', 'Escribe solo el valor, por ejemplo 120.000.')
        return false
      }
      // Without a cost the field is hidden, so nothing can be owed.
      const { owed, error } = cost ? parseOwed(v.owed, cost) : { owed: null, error: null }
      if (error) {
        showAlert('Revisa lo que debes', error)
        return false
      }
      if (isSpraying && v.wait.trim() && wait === null) {
        showAlert('Revisa los días de espera', 'Escribe solo el número, por ejemplo 14.')
        return false
      }
      if (typeId === 'harvest') {
        const pendingWait = await harvestWait(db, v.plantingId, v.date)
        const detail =
          pendingWait && `${waitReason(pendingWait, toISODate(new Date()))} ¿Guardar la cosecha?`
        if (detail && !(await askConfirmation('Todavía no se puede cosechar', detail, 'Guardar'))) {
          return false
        }
      }
      // Files first, then the database: a record never ends up without its photo.
      const photos: Photo[] = []
      for (const photo of v.photos) {
        photos.push({ id: photo.id, file: photo.file ?? (await savePhoto(photo.id, photo)) })
      }
      await saveActivity(
        db,
        {
          id,
          planting_id: v.plantingId,
          type: typeId,
          date: v.date,
          detail: supply ? supply.name : (type.detail && v.detail.trim()) || null,
          quantity,
          unit: quantity === null ? null : supply ? supply.unit : unit,
          cost,
          owed,
          due_on: owed === null ? null : v.due,
          supply_id: supply?.id ?? null,
          supply_cost: null, // `saveActivity` adds it to the cost
          waiting_days: isSpraying ? wait : null,
          notes: v.notes.trim() || null,
        },
        photos,
        task ? { id: task.id, nextId } : undefined
      )
    })

  const remove = async () => {
    const detail = activity?.supply_id
      ? 'Lo que usaste vuelve a la bodega. No podrás deshacerlo.'
      : 'No podrás deshacerlo.'
    if (!(await askConfirmation('¿Eliminar esta actividad?', detail, 'Eliminar'))) return
    await submit(() => deleteActivity(db, id))
  }

  return (
    <Sheet>
      {plantings.length > 1 ? (
        <Label text="Siembra">
          <Options
            options={plantings.map((planting) => ({
              id: planting.id,
              name: `${planting.crop} en ${planting.plot_name}${planting.planned ? ' (por sembrar)' : ''}`,
            }))}
            value={v.plantingId}
            onChange={(next) => update({ plantingId: next })}
          />
        </Label>
      ) : (
        <AppText v="subtitle">
          {plantings[0].crop} en {plantings[0].plot_name}
        </AppText>
      )}
      <Label text="¿Qué hiciste?">
        <TileGrid
          options={isPlan ? TYPE_OPTIONS.filter((o) => o.id !== 'harvest') : TYPE_OPTIONS}
          value={typeId}
          onChange={(next) => update({ type: next })}
        />
      </Label>
      <DateField label="Fecha" value={v.date} onChange={(date) => update({ date })} />
      {choices.length > 0 ? (
        <Label text="¿Salió de la bodega?">
          <Options
            options={[
              ...choices.map(({ id: choice, name }) => ({ id: choice, name })),
              { id: NOT_STORED, name: 'No' },
            ]}
            value={supply?.id ?? NOT_STORED}
            onChange={(next) => update({ supplyId: next })}
          />
        </Label>
      ) : null}
      {type?.detail && !supply ? (
        <Field
          label={`${type.detail} (opcional)`}
          value={v.detail}
          onChangeText={(detail) => update({ detail })}
        />
      ) : null}
      {supply ? (
        <Field
          label={`Cuánto usaste (${supply.unit})`}
          keyboardType="decimal-pad"
          value={v.quantity}
          help={`${
            available > 0 ? `Puedes usar hasta ${formatQuantity(available, supply.unit)}. ` : ''
          }Su costo se calcula solo, con lo que pagaste.`}
          onChangeText={(quantity) => update({ quantity })}
        />
      ) : units.length > 0 ? (
        <>
          <Field
            label="Cantidad (opcional)"
            keyboardType="decimal-pad"
            value={v.quantity}
            onChangeText={(quantity) => update({ quantity })}
          />
          <Options
            options={units.map((u) => ({ id: u, name: u }))}
            value={unit}
            onChange={(u) => update({ unit: u })}
          />
        </>
      ) : null}
      {isSpraying ? (
        <Field
          label="Días de espera para cosechar (opcional)"
          placeholder="14"
          keyboardType="number-pad"
          value={v.wait}
          help={
            wait
              ? `Podrás cosechar desde el ${plainDate(addDays(v.date, wait))}.`
              : 'Está en la etiqueta del producto como “período de carencia”, para cada cultivo.'
          }
          onChangeText={(days) => update({ wait: days })}
        />
      ) : null}
      <Field
        label={supply ? 'Otro costo, como jornales (opcional)' : 'Costo (opcional)'}
        keyboardType="decimal-pad"
        value={v.cost}
        help={cost !== null ? `Se guardará como ${formatMoney(cost)}` : undefined}
        onChangeText={(next) => update({ cost: next })}
      />
      {cost ? (
        <OwedField
          label="Cuánto quedaste debiendo (opcional)"
          paid="Ya pagaste"
          value={v.owed}
          total={cost}
          due={v.due}
          onChange={update}
        />
      ) : null}
      <PhotosField photos={v.photos} onChange={(photos) => update({ photos })} />
      <Field
        label="Notas (opcional)"
        multiline
        value={v.notes}
        onChangeText={(notes) => update({ notes })}
      />
      <Button
        title={saving ? 'Guardando…' : task ? 'Guardar y marcar hecha' : 'Guardar actividad'}
        disabled={saving}
        onPress={() => void save()}
      />
      {activity ? (
        <Button
          type="danger"
          title="Eliminar actividad"
          disabled={saving}
          onPress={() => void remove()}
        />
      ) : null}
    </Sheet>
  )
}
