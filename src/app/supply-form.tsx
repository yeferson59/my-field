import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback } from 'react'

import { AppText, Button, Field, Sheet } from '@/components/ui'
import { getSupply, saveSupply, type SupplySummary } from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { showAlert } from '@/lib/dialogs'

export default function SupplyFormScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => ({ supply: await getSupply(db, id) }),
    [id]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: 'Cambiar nombre' }} />
      {!data ? null : data.supply ? (
        <Form supply={data.supply} />
      ) : (
        <Sheet>
          <AppText>Este insumo ya no está en la bodega.</AppText>
        </Sheet>
      )}
    </>
  )
}

function Form({ supply }: { supply: SupplySummary }) {
  const db = useSQLiteContext()
  const { values: v, update, submit, saving } = useForm({ name: supply.name })

  const save = () =>
    submit(async () => {
      if (!v.name.trim()) {
        showAlert('Falta el nombre', 'Escribe cómo se llama, por ejemplo Urea.')
        return false
      }
      await saveSupply(db, { ...supply, name: v.name.trim() })
    })

  return (
    <Sheet>
      <Field label="Nombre" value={v.name} onChangeText={(name) => update({ name })} />
      <Button title="Guardar" disabled={saving} onPress={() => void save()} />
    </Sheet>
  )
}
