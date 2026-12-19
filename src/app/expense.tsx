import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'

import { DateField } from '@/components/date-field'
import { ActivityIcon } from '@/components/icon'
import { OwedField } from '@/components/owed-field'
import { AppText, Button, Field, Label, Sheet, TileGrid } from '@/components/ui'
import { deleteExpense, getExpense, saveExpense, type Expense } from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { parseOwed } from '@/lib/accounts'
import { EXPENSE_TYPES } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { formatMoney, formatNumber, parseMoney, toISODate } from '@/lib/format'

const TYPE_OPTIONS = EXPENSE_TYPES.map((t) => ({
  id: t.id as string,
  name: t.name,
  icon: <ActivityIcon type={t.id} size={42} />,
}))

export default function ExpenseScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => ({ expense: id ? await getExpense(db, id) : null }),
    [id]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar gasto' : 'Gasto de la finca' }} />
      {!data ? null : id && !data.expense ? (
        <Sheet>
          <AppText>Este gasto ya no existe.</AppText>
        </Sheet>
      ) : (
        <Form expense={data.expense} />
      )}
    </>
  )
}

function Form({ expense }: { expense: Expense | null }) {
  const db = useSQLiteContext()
  const [id] = useState(() => expense?.id ?? randomUUID())
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    type: expense?.type ?? null,
    date: expense?.date ?? toISODate(new Date()),
    detail: expense?.detail ?? '',
    cost: expense ? formatNumber(expense.cost) : '',
    owed: expense?.owed != null ? formatNumber(expense.owed) : '',
    due: expense?.due_on ?? null,
    notes: expense?.notes ?? '',
  })
  const cost = parseMoney(v.cost)

  const save = () =>
    submit(async () => {
      if (!v.type) {
        showAlert('Falta el tipo', 'Elige en qué gastaste.')
        return false
      }
      if (!cost) {
        showAlert('Falta cuánto costó', 'Escribe el total, por ejemplo 120.000.')
        return false
      }
      const { owed, error } = parseOwed(v.owed, cost)
      if (error) {
        showAlert('Revisa lo que debes', error)
        return false
      }
      await saveExpense(db, {
        id,
        type: v.type,
        date: v.date,
        detail: v.detail.trim() || null,
        cost,
        owed,
        due_on: owed === null ? null : v.due,
        notes: v.notes.trim() || null,
      })
    })

  const remove = async () => {
    if (!(await askConfirmation('¿Eliminar este gasto?', 'No podrás deshacerlo.', 'Eliminar')))
      return
    await submit(() => deleteExpense(db, id))
  }

  return (
    <Sheet>
      <AppText>
        Para lo que sirve a toda la finca. Si el gasto fue de un solo cultivo, anótalo en esa siembra.
      </AppText>
      <Label text="¿En qué gastaste?">
        <TileGrid options={TYPE_OPTIONS} value={v.type} onChange={(type) => update({ type })} />
      </Label>
      <DateField label="Fecha" value={v.date} onChange={(date) => update({ date })} />
      <Field
        label="Qué compraste o pagaste (opcional)"
        placeholder="Dos machetes"
        value={v.detail}
        onChangeText={(detail) => update({ detail })}
      />
      <Field
        label="Cuánto costó"
        keyboardType="decimal-pad"
        value={v.cost}
        help={cost !== null ? `Se guardará como ${formatMoney(cost)}` : undefined}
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
      <Field
        label="Notas (opcional)"
        multiline
        value={v.notes}
        onChangeText={(notes) => update({ notes })}
      />
      <Button title="Guardar gasto" disabled={saving} onPress={() => void save()} />
      {expense ? (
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
