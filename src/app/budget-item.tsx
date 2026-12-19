import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'

import { ActivityIcon } from '@/components/icon'
import { AppText, Button, Field, Label, Options, Sheet, TileGrid } from '@/components/ui'
import {
  deleteBudgetItem,
  getBudgetItem,
  getPlanting,
  saveBudgetItem,
  type BudgetItem,
  type PlantingSummary,
} from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { itemTotal } from '@/lib/budget'
import { ACTIVITY_TYPES, activityTypeFor, budgetUnits, singularUnit } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { formatMoney, formatNumber, parseMoney, parseNumber } from '@/lib/format'

// Looking around costs nothing.
const TYPE_OPTIONS = ACTIVITY_TYPES.filter((t) => t.id !== 'observation').map((t) => ({
  id: t.id as string,
  name: t.id === 'other' ? 'Otro gasto' : t.name,
  icon: <ActivityIcon type={t.id} size={42} />,
}))

export default function BudgetItemScreen() {
  const { id, plantingId } = useLocalSearchParams<{ id?: string, plantingId?: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => {
      const item = id ? await getBudgetItem(db, id) : null
      return { item, planting: await getPlanting(db, item?.planting_id ?? plantingId ?? '') }
    },
    [id, plantingId]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar gasto planeado' : 'Gasto planeado' }} />
      {!data ? null : !data.planting || (id && !data.item) ? (
        <Sheet>
          <AppText>Este gasto ya no existe.</AppText>
        </Sheet>
      ) : (
        <Form item={data.item} planting={data.planting} />
      )}
    </>
  )
}

function Form({ item, planting }: { item: BudgetItem | null, planting: PlantingSummary }) {
  const db = useSQLiteContext()
  const [id] = useState(() => item?.id ?? randomUUID())
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    type: item?.type ?? null,
    detail: item?.detail ?? '',
    quantity: item?.quantity != null ? String(item.quantity).replace('.', ',') : '',
    unit: item?.unit ?? null,
    price: item ? formatNumber(item.price) : '',
  })
  const units = v.type ? budgetUnits(activityTypeFor(v.type)) : []
  // When the type changes, a unit that no longer applies goes back to the first one.
  const unit = v.unit && units.includes(v.unit) ? v.unit : (units[0] ?? null)
  const price = parseMoney(v.price)
  const quantity = parseNumber(v.quantity)

  const save = () =>
    submit(async () => {
      if (!v.type) {
        showAlert('Falta el tipo', 'Elige en qué vas a gastar.')
        return false
      }
      if (v.quantity.trim() && !quantity) {
        showAlert('Revisa la cantidad', 'Escribe solo el número, por ejemplo 2,5.')
        return false
      }
      if (price === null) {
        showAlert('Falta cuánto cuesta', 'Escribe el valor, por ejemplo 60.000.')
        return false
      }
      await saveBudgetItem(db, {
        id,
        planting_id: planting.id,
        type: v.type,
        detail: v.detail.trim() || null,
        quantity,
        unit: quantity === null ? null : unit,
        price,
      })
    })

  const remove = async () => {
    if (!(await askConfirmation('¿Eliminar este gasto?', 'No podrás deshacerlo.', 'Eliminar')))
      return
    await submit(() => deleteBudgetItem(db, id))
  }

  return (
    <Sheet>
      <AppText v="subtitle">
        {planting.crop} en {planting.plot_name}
      </AppText>
      <Label text="¿En qué vas a gastar?">
        <TileGrid options={TYPE_OPTIONS} value={v.type} onChange={(type) => update({ type })} />
      </Label>
      {v.type ? (
        <>
          <Field
            label="Nombre (opcional)"
            placeholder="Urea, arada, jornales para sembrar"
            value={v.detail}
            onChangeText={(detail) => update({ detail })}
          />
          <Field
            label="Cantidad (opcional)"
            keyboardType="decimal-pad"
            value={v.quantity}
            onChangeText={(next) => update({ quantity: next })}
          />
          <Options
            options={units.map((u) => ({ id: u, name: u }))}
            value={unit}
            onChange={(u) => update({ unit: u })}
          />
          <Field
            label={quantity && unit ? `Precio de cada ${singularUnit(unit)}` : 'Costo total'}
            keyboardType="decimal-pad"
            value={v.price}
            help={
              price === null
                ? undefined
                : quantity
                  ? `${formatMoney(itemTotal({ price, quantity }))} en total`
                  : `Se guardará como ${formatMoney(price)}`
            }
            onChangeText={(next) => update({ price: next })}
          />
          <Button title="Guardar gasto" disabled={saving} onPress={() => void save()} />
        </>
      ) : null}
      {item ? (
        <Button
          type="danger"
          title="Eliminar gasto"
          disabled={saving}
          onPress={() => void remove()}
        />
      ) : null}
    </Sheet>
  )
}
