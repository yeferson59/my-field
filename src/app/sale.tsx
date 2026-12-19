import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'

import { DateField } from '@/components/date-field'
import { OwedField } from '@/components/owed-field'
import { AppText, Button, Field, Options, Sheet } from '@/components/ui'
import {
  deleteSale,
  getPlanting,
  getSale,
  listHarvested,
  saveSale,
  type PlantingSummary,
  type Sale,
} from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { parseOwed } from '@/lib/accounts'
import { activityTypeFor, singularUnit } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { formatMoney, formatNumber, parseMoney, parseNumber, toISODate } from '@/lib/format'

const UNITS = activityTypeFor('harvest').units.map((u) => ({ id: u as string, name: u }))

export default function SaleScreen() {
  const { id, plantingId } = useLocalSearchParams<{ id?: string, plantingId?: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => {
      const sale = id ? await getSale(db, id) : null
      const planting = await getPlanting(db, sale?.planting_id ?? plantingId ?? '')
      const harvested = planting ? await listHarvested(db, planting.id) : []
      return { sale, planting, unit: harvested[0]?.unit ?? null }
    },
    [id, plantingId]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar venta' : 'Nueva venta' }} />
      {!data ? null : !data.planting || (id && !data.sale) ? (
        <Sheet>
          <AppText>Esta venta ya no existe.</AppText>
        </Sheet>
      ) : (
        <Form sale={data.sale} planting={data.planting} unit={data.unit} />
      )}
    </>
  )
}

function Form({
  sale,
  planting,
  unit,
}: {
  sale: Sale | null
  planting: PlantingSummary
  unit: string | null
}) {
  const db = useSQLiteContext()
  const [id] = useState(() => sale?.id ?? randomUUID())
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    date: sale?.date ?? toISODate(new Date()),
    quantity: sale?.quantity != null ? String(sale.quantity).replace('.', ',') : '',
    unit: sale?.unit ?? unit ?? UNITS[0].id,
    value: sale ? formatNumber(sale.value) : '',
    owed: sale?.owed != null ? formatNumber(sale.owed) : '',
    due: sale?.due_on ?? null,
    buyer: sale?.buyer ?? '',
    notes: sale?.notes ?? '',
  })
  const value = parseMoney(v.value)
  const quantity = parseNumber(v.quantity)

  const save = () =>
    submit(async () => {
      if (value === null) {
        showAlert('Falta en cuánto vendiste', 'Escribe el total, por ejemplo 350.000.')
        return false
      }
      if (v.quantity.trim() && quantity === null) {
        showAlert('Revisa la cantidad', 'Escribe solo el número, por ejemplo 2,5.')
        return false
      }
      const { owed, error } = parseOwed(v.owed, value)
      if (error) {
        showAlert('Revisa lo que te deben', error)
        return false
      }
      await saveSale(db, {
        id,
        planting_id: planting.id,
        date: v.date,
        quantity,
        unit: quantity === null ? null : v.unit,
        value,
        owed,
        due_on: owed === null ? null : v.due,
        buyer: v.buyer.trim() || null,
        notes: v.notes.trim() || null,
      })
    })

  const remove = async () => {
    if (!(await askConfirmation('¿Eliminar esta venta?', 'No podrás deshacerlo.', 'Eliminar')))
      return
    await submit(() => deleteSale(db, id))
  }

  const help =
    value === null
      ? undefined
      : quantity
        ? `${formatMoney(value)} en total, ${formatMoney(value / quantity)} por ${singularUnit(v.unit)}`
        : `Se guardará como ${formatMoney(value)}`

  return (
    <Sheet>
      <AppText v="subtitle">
        {planting.crop} en {planting.plot_name}
      </AppText>
      <DateField label="Fecha" value={v.date} onChange={(date) => update({ date })} />
      <Field
        label="Cantidad vendida (opcional)"
        keyboardType="decimal-pad"
        value={v.quantity}
        onChangeText={(next) => update({ quantity: next })}
      />
      <Options options={UNITS} value={v.unit} onChange={(u) => update({ unit: u })} />
      <Field
        label="Total de la venta"
        keyboardType="decimal-pad"
        value={v.value}
        help={help}
        onChangeText={(next) => update({ value: next })}
      />
      <OwedField
        label="Cuánto te quedaron debiendo (opcional)"
        paid="Ya te pagaron"
        value={v.owed}
        total={value}
        due={v.due}
        onChange={update}
      />
      <Field
        label="Comprador (opcional)"
        value={v.buyer}
        onChangeText={(buyer) => update({ buyer })}
      />
      <Field
        label="Notas (opcional)"
        multiline
        value={v.notes}
        onChangeText={(notes) => update({ notes })}
      />
      <Button title="Guardar venta" disabled={saving} onPress={() => void save()} />
      {sale ? (
        <Button
          type="danger"
          title="Eliminar venta"
          disabled={saving}
          onPress={() => void remove()}
        />
      ) : null}
    </Sheet>
  )
}
