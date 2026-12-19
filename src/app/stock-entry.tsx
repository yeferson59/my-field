import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'

import { DateField } from '@/components/date-field'
import { ActivityIcon } from '@/components/icon'
import { OwedField } from '@/components/owed-field'
import { AppText, Button, Field, Label, Options, Sheet, TileGrid } from '@/components/ui'
import {
  deleteStockEntry,
  getStockEntry,
  listSupplies,
  saveStockEntry,
  type StockEntry,
  type SupplySummary,
} from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { parseOwed } from '@/lib/accounts'
import { formatQuantity } from '@/lib/budget'
import { singularUnit, SUPPLY_TYPES, supplyUnits } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { formatMoney, formatNumber, parseMoney, parseNumber, toISODate } from '@/lib/format'

const NEW = 'new'

const TYPE_OPTIONS = SUPPLY_TYPES.map((t) => ({
  id: t.id as string,
  name: t.name,
  icon: <ActivityIcon type={t.id} size={42} />,
}))

/** Buying for the store, or losing part of what was there. */
export default function StockEntryScreen() {
  const { id, supplyId, kind } = useLocalSearchParams<{
    id?: string
    supplyId?: string
    kind?: StockEntry['kind']
  }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => ({
      entry: id ? await getStockEntry(db, id) : null,
      supplies: await listSupplies(db),
    }),
    [id]
  )
  const { data } = useQuery(load)
  const isLoss = (data?.entry?.kind ?? kind) === 'loss'
  const fixed = data?.supplies.find((s) => s.id === (data.entry?.supply_id ?? supplyId))
  // A loss is always of something that is already in the store.
  const missing = data && ((id && !data.entry) || ((data.entry || supplyId || isLoss) && !fixed))
  return (
    <>
      <Stack.Screen
        options={{
          title: isLoss ? 'Dañado o perdido' : id ? 'Editar compra' : 'Compra para la bodega',
        }}
      />
      {!data ? null : missing ? (
        <Sheet>
          <AppText>Este registro ya no existe.</AppText>
        </Sheet>
      ) : (
        <Form entry={data.entry} supplies={data.supplies} fixed={fixed ?? null} isLoss={isLoss} />
      )}
    </>
  )
}

function Form({
  entry,
  supplies,
  fixed,
  isLoss,
}: {
  entry: StockEntry | null
  supplies: SupplySummary[]
  /** The supply, when it was chosen before opening this screen. */
  fixed: SupplySummary | null
  isLoss: boolean
}) {
  const db = useSQLiteContext()
  const [id] = useState(() => entry?.id ?? randomUUID())
  const [newId] = useState(() => randomUUID())
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    supplyId: fixed?.id ?? (supplies.length === 0 ? NEW : null),
    type: null as string | null,
    name: '',
    unit: null as string | null,
    date: entry?.date ?? toISODate(new Date()),
    quantity: entry ? String(entry.quantity).replace('.', ',') : '',
    cost: entry ? formatNumber(entry.cost) : '',
    owed: entry?.owed != null ? formatNumber(entry.owed) : '',
    due: entry?.due_on ?? null,
    detail: entry?.detail ?? '',
  })
  const isNew = v.supplyId === NEW
  const supply = supplies.find((s) => s.id === v.supplyId) ?? null
  const units = v.type ? supplyUnits(v.type) : []
  // When the type changes, a unit that no longer applies goes back to the first one.
  const newUnit = v.unit && units.includes(v.unit) ? v.unit : (units[0] ?? null)
  const unit = isNew ? newUnit : (supply?.unit ?? null)
  const quantity = parseNumber(v.quantity)
  const cost = parseMoney(v.cost)

  const save = () =>
    submit(async () => {
      const name = v.name.trim()
      if (!isNew && !supply) {
        showAlert('Falta qué compraste', 'Elige uno de la lista o “Algo nuevo”.')
        return false
      }
      if (isNew && !v.type) {
        showAlert('Falta el tipo', 'Elige para qué sirve lo que compraste.')
        return false
      }
      if (isNew && !name) {
        showAlert('Falta el nombre', 'Escribe cómo se llama, por ejemplo Urea.')
        return false
      }
      const same = isNew && supplies.find((s) => s.name.toLowerCase() === name.toLowerCase())
      if (same && same.unit === unit) {
        showAlert(`Ya tienes ${same.name} en la bodega`, 'Elígelo arriba, en “¿Qué compraste?”.')
        return false
      }
      if (!quantity) {
        showAlert('Falta la cantidad', 'Escribe solo el número, por ejemplo 100.')
        return false
      }
      if (!isLoss && cost === null) {
        showAlert('Falta cuánto costó', 'Escribe el total, por ejemplo 180.000, o 0 si fue gratis.')
        return false
      }
      const { owed, error } = isLoss ? { owed: null, error: null } : parseOwed(v.owed, cost)
      if (error) {
        showAlert('Revisa lo que debes', error)
        return false
      }
      const supplyId = supply?.id ?? newId
      await saveStockEntry(
        db,
        {
          id,
          supply_id: supplyId,
          kind: isLoss ? 'loss' : 'purchase',
          date: v.date,
          quantity,
          cost: (isLoss ? entry?.cost : cost) ?? 0,
          owed,
          due_on: owed === null ? null : v.due,
          detail: v.detail.trim() || null,
        },
        isNew && v.type && unit ? { id: newId, name, type: v.type, unit } : undefined
      )
    })

  const remove = async () => {
    const question = isLoss ? '¿Eliminar este registro?' : '¿Eliminar esta compra?'
    const detail = isLoss ? 'Esa cantidad vuelve a la bodega.' : 'No podrás deshacerlo.'
    if (!(await askConfirmation(question, detail, 'Eliminar')) || !entry) return
    await submit(() => deleteStockEntry(db, entry))
  }

  return (
    <Sheet>
      {fixed ? (
        <AppText v="subtitle">{fixed.name}</AppText>
      ) : supplies.length > 0 ? (
        <Label text="¿Qué compraste?">
          <Options
            options={[
              ...supplies.map((s) => ({ id: s.id, name: s.name })),
              { id: NEW, name: 'Algo nuevo' },
            ]}
            value={v.supplyId}
            onChange={(supplyId) => update({ supplyId })}
          />
        </Label>
      ) : null}
      {isNew ? (
        <>
          <Label text="¿Para qué es?">
            <TileGrid options={TYPE_OPTIONS} value={v.type} onChange={(type) => update({ type })} />
          </Label>
          <Field
            label="Nombre"
            placeholder="Urea"
            value={v.name}
            onChangeText={(name) => update({ name })}
          />
          {units.length > 0 ? (
            <Label text="¿Cómo lo mides cuando lo usas?">
              <Options
                options={units.map((u) => ({ id: u, name: u }))}
                value={newUnit}
                onChange={(next) => update({ unit: next })}
              />
            </Label>
          ) : null}
        </>
      ) : null}
      <DateField label="Fecha" value={v.date} onChange={(date) => update({ date })} />
      <Field
        label={`${isLoss ? 'Cuánto se dañó o se perdió' : 'Cuánto compraste'}${unit ? ` (${unit})` : ''}`}
        keyboardType="decimal-pad"
        value={v.quantity}
        help={
          isLoss
            ? `Te ${fixed && fixed.stock === 1 ? 'queda' : 'quedan'} ${formatQuantity(fixed?.stock ?? 0, unit)}.`
            : unit === 'kg'
              ? 'Escribe el total en kilos: 2 bultos de 50 kilos son 100.'
              : unit === 'ml'
                ? 'Escribe el total en mililitros: un litro son 1000.'
                : unit === 'g'
                  ? 'Escribe el total en gramos: un kilo son 1000.'
                  : undefined
        }
        onChangeText={(next) => update({ quantity: next })}
      />
      {isLoss ? null : (
        <>
          <Field
            label="Cuánto costó todo"
            keyboardType="decimal-pad"
            value={v.cost}
            help={
              cost && quantity && unit
                ? `Cada ${singularUnit(unit)} sale a ${formatMoney(Math.round((cost / quantity) * 100) / 100)}.`
                : 'Escribe 0 si lo hiciste tú o te lo regalaron.'
            }
            onChangeText={(next) => update({ cost: next })}
          />
          <OwedField
            label="Cuánto quedaste debiendo (opcional)"
            paid="Ya pagaste"
            value={v.owed}
            total={cost}
            due={v.due}
            onChange={update}
          />
        </>
      )}
      <Field
        label={isLoss ? 'Qué pasó (opcional)' : 'Dónde lo compraste (opcional)'}
        placeholder={isLoss ? 'Se mojó' : undefined}
        value={v.detail}
        onChangeText={(detail) => update({ detail })}
      />
      {isLoss ? (
        <AppText v="muted">Lo que costó contará como gasto de la finca, no de un cultivo.</AppText>
      ) : null}
      <Button
        title={isLoss ? 'Guardar' : 'Guardar compra'}
        disabled={saving}
        onPress={() => void save()}
      />
      {entry ? (
        <Button
          type="danger"
          title={isLoss ? 'Eliminar' : 'Eliminar compra'}
          disabled={saving}
          onPress={() => void remove()}
        />
      ) : null}
    </Sheet>
  )
}
