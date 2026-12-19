import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'

import { DateField } from '@/components/date-field'
import { AppText, Button, Field, Label, Options, Sheet } from '@/components/ui'
import {
  deleteRainReading,
  getRainReading,
  listPlots,
  listRainReadings,
  saveRainReading,
  type Plot,
  type RainReading,
} from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { parseNumber, toISODate } from '@/lib/format'

/** More than this in one day is almost always a typo. */
const MAX_MM = 500

export default function RainScreen() {
  const { id, plotId } = useLocalSearchParams<{ id?: string, plotId?: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => ({
      reading: id ? await getRainReading(db, id) : null,
      plots: await listPlots(db),
      // The rain gauge is usually always in the same plot.
      last: (await listRainReadings(db, { limit: 1 }))[0]?.plot_id,
    }),
    [id]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar lluvia' : 'Anotar lluvia' }} />
      {data ? (
        <Form
          reading={data.reading}
          plots={data.plots}
          plotId={plotId ?? data.last ?? (data.plots.length === 1 ? data.plots[0].id : null)}
        />
      ) : null}
    </>
  )
}

function Form({
  reading,
  plots,
  plotId,
}: {
  reading: RainReading | null
  plots: Plot[]
  plotId: string | null
}) {
  const db = useSQLiteContext()
  const [id] = useState(() => reading?.id ?? randomUUID())
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    plotId: reading?.plot_id ?? plotId,
    mm: reading ? String(reading.mm).replace('.', ',') : '',
    date: reading?.date ?? toISODate(new Date()),
  })
  const plot = plots.find((plot) => plot.id === v.plotId)

  const save = () =>
    submit(async () => {
      const mm = parseNumber(v.mm)
      if (!plot) {
        showAlert('Falta el lote', 'Elige dónde mediste la lluvia.')
        return false
      }
      if (mm === null || mm > MAX_MM) {
        showAlert('Revisa los milímetros', `Escribe un número de 0 a ${MAX_MM}, por ejemplo 12,5.`)
        return false
      }
      await saveRainReading(db, { id, plot_id: plot.id, date: v.date, mm })
    })

  const remove = async () => {
    if (!(await askConfirmation('¿Eliminar esta medida?', 'No podrás deshacerlo.', 'Eliminar')))
      return
    await submit(() => deleteRainReading(db, id))
  }

  return (
    <Sheet>
      {plots.length > 1 ? (
        <Label text="Lote">
          <Options
            options={plots}
            value={v.plotId}
            onChange={(selected) => update({ plotId: selected })}
          />
        </Label>
      ) : plot ? (
        <AppText v="subtitle">{plot.name}</AppText>
      ) : null}
      <Field
        label="Milímetros"
        placeholder="12,5"
        keyboardType="decimal-pad"
        value={v.mm}
        help="¿Sin pluviómetro? Deja al aire libre un tarro de paredes rectas y mide con una regla la altura del agua: un milímetro de agua es un milímetro de lluvia."
        onChangeText={(mm) => update({ mm })}
      />
      <DateField label="Fecha" value={v.date} onChange={(date) => update({ date })} />
      <Button title="Guardar lluvia" disabled={saving} onPress={() => void save()} />
      {reading ? (
        <Button
          type="danger"
          title="Eliminar medida"
          disabled={saving}
          onPress={() => void remove()}
        />
      ) : null}
    </Sheet>
  )
}
