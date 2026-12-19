import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'
import { View } from 'react-native'

import { PlotTemperature } from '@/components/plot-climate'
import { PlotMap } from '@/components/plot-map'
import { PlotMeasurer } from '@/components/plot-measurer'
import { AppText, Button, Field, Label, Options, Sheet } from '@/components/ui'
import { getPlot, listPlots, savePlot, type AreaUnit, type Plot } from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { REGIONS, temperatureAtElevation } from '@/lib/climate'
import { showAlert } from '@/lib/dialogs'
import { formatNumber, NBSP, parseMoney, parseNumber } from '@/lib/format'
import { measure, parseOutline, type Outline } from '@/lib/land'
import { currentLocation } from '@/lib/location'
import { useTheme } from '@/lib/theme'

const UNITS: { id: AreaUnit, name: string }[] = [
  { id: 'ha', name: 'Hectáreas' },
  { id: 'm²', name: 'Metros²' },
]

const REGION_OPTIONS = REGIONS.map((r) => ({ id: r.id as string, name: r.name }))

/** Nobody types decimals in square meters: "2.500" is 2500. In hectares, "2.5" is two and a half. */
const parseArea = (text: string, unit: AreaUnit) =>
  unit === 'm²' ? parseMoney(text) : parseNumber(text)

/** `measure`: opens the GPS measurement right away. */
export default function PlotFormScreen() {
  const { id, measure: withGps } = useLocalSearchParams<{ id?: string, measure?: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => ({
      plot: id ? await getPlot(db, id) : null,
      // Plots are usually in the same region, so suggest the one from another plot.
      region: (await listPlots(db)).find((plot) => plot.region)?.region ?? null,
    }),
    [id]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar lote' : 'Nuevo lote' }} />
      {data ? <Form plot={data.plot} usedRegion={data.region} withGps={withGps === '1'} /> : null}
    </>
  )
}

function Form({
  plot,
  usedRegion,
  withGps,
}: {
  plot: Plot | null
  usedRegion: string | null
  withGps: boolean
}) {
  const db = useSQLiteContext()
  const theme = useTheme()
  const [id] = useState(() => plot?.id ?? randomUUID())
  const [searching, setSearching] = useState(false)
  const [measuring, setMeasuring] = useState(withGps)
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    name: plot?.name ?? '',
    area: plot?.area != null ? String(plot.area).replace('.', ',') : '',
    unit: plot?.area_unit ?? ('ha' as AreaUnit),
    point: plot?.lat != null && plot.lon != null ? { lat: plot.lat, lon: plot.lon } : null,
    elevation: plot?.elevation != null ? formatNumber(Math.round(plot.elevation)) : '',
    region: plot?.region ?? usedRegion,
    outline: parseOutline(plot?.outline ?? null) as Outline | null,
    /** Only known right after measuring. */
    margin: null as number | null,
    notes: plot?.notes ?? '',
  })
  const elevation = parseMoney(v.elevation)
  const climate = temperatureAtElevation(elevation, v.region)
  // The GPS elevation is off by several meters, so round it to tens.
  const elevationFields = (meters: number | null) =>
    meters === null ? {} : { elevation: formatNumber(Math.max(0, Math.round(meters / 10) * 10)) }

  const save = () =>
    submit(async () => {
      const area = parseArea(v.area, v.unit)
      if (!v.name.trim()) {
        showAlert('Falta el nombre', 'Ponle un nombre para reconocerlo, como "La loma".')
        return false
      }
      if (v.area.trim() && area === null) {
        showAlert('Revisa el área', 'Escribe solo el número, por ejemplo 1,5.')
        return false
      }
      if (v.elevation.trim() && elevation === null) {
        showAlert('Revisa la altura', 'Escribe solo los metros, por ejemplo 1.500.')
        return false
      }
      await savePlot(db, {
        id,
        name: v.name.trim(),
        area,
        area_unit: v.unit,
        lat: v.point?.lat ?? null,
        lon: v.point?.lon ?? null,
        elevation,
        outline: v.outline ? JSON.stringify(v.outline) : null,
        region: elevation === null ? null : v.region,
        notes: v.notes.trim() || null,
      })
    })

  const locate = async () => {
    setSearching(true)
    try {
      const r = await currentLocation()
      if (r === 'no-permission') {
        showAlert('Sin permiso de ubicación', 'Actívalo en los ajustes del teléfono.')
      } else if (r === 'no-signal') {
        showAlert('No se encontró el GPS', 'Sal a cielo abierto e inténtalo de nuevo.')
      } else update({ point: { lat: r.lat, lon: r.lon }, ...elevationFields(r.elevation) })
    } catch (error) {
      showAlert('No se pudo ubicar', error instanceof Error ? error.message : String(error))
    } finally {
      setSearching(false)
    }
  }

  return (
    <Sheet>
      {measuring ? (
        <PlotMeasurer
          onCancel={() => setMeasuring(false)}
          onDone={(m) => {
            setMeasuring(false)
            update({
              outline: m.outline,
              margin: m.margin,
              point: { lat: m.lat, lon: m.lon },
              area: String(m.area).replace('.', ','),
              unit: m.unit,
              ...elevationFields(m.elevation),
            })
          }}
        />
      ) : null}
      <Field
        label="Nombre"
        placeholder="La loma"
        value={v.name}
        onChangeText={(name) => update({ name })}
      />
      <Label text="Medida del lote">
        {v.outline ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <PlotMap detail outline={v.outline} fill={theme.parcel('')} size={150} />
            <View style={{ flex: 1, gap: 4 }}>
              <AppText>
                {v.outline.length} esquinas,{' '}
                {formatNumber(Math.round(measure(v.outline).perimeter))}
                {NBSP}m de borde
              </AppText>
              {v.margin !== null ? (
                <AppText v="muted">
                  El área puede variar un {Math.max(1, Math.round(v.margin * 100))}
                  {NBSP}%.
                  {v.margin > 0.1 ? ' El lote es pequeño para el GPS: con cinta sale mejor.' : ''}
                </AppText>
              ) : null}
            </View>
          </View>
        ) : (
          <AppText v="muted">
            Camina hasta cada esquina y márcala. Funciona sin internet y calcula el área y la
            altura.
          </AppText>
        )}
        <Button
          type="secondary"
          title={v.outline ? 'Medir de nuevo' : 'Medir con el GPS'}
          onPress={() => setMeasuring(true)}
        />
      </Label>
      <Field
        label="Área (opcional)"
        placeholder="1,5"
        keyboardType="decimal-pad"
        value={v.area}
        onChangeText={(area) => update({ area })}
      />
      <Options options={UNITS} value={v.unit} onChange={(unit) => update({ unit })} />
      <Label text="Ubicación (opcional)">
        {v.point ? (
          <AppText>
            {v.point.lat.toFixed(5)}, {v.point.lon.toFixed(5)}
          </AppText>
        ) : (
          <AppText v="muted">
            Si no lo vas a medir, párate en el lote y toca el botón. También anota la altura, sin
            internet.
          </AppText>
        )}
        <Button
          type="secondary"
          title={searching ? 'Buscando…' : v.point ? 'Actualizar ubicación' : 'Usar mi ubicación'}
          disabled={searching}
          onPress={() => void locate()}
        />
      </Label>
      <Field
        label="Altura sobre el nivel del mar, en metros (opcional)"
        placeholder="1.500"
        keyboardType="number-pad"
        value={v.elevation}
        onChangeText={(next) => update({ elevation: next })}
      />
      {elevation !== null ? (
        <Label text="Región de Colombia">
          <Options
            options={REGION_OPTIONS}
            value={v.region}
            onChange={(region) => update({ region })}
          />
          {climate ? (
            <View style={{ paddingTop: 8 }}>
              <PlotTemperature climate={climate} />
            </View>
          ) : (
            <AppText v="muted">
              {v.region
                ? 'El estudio de Cenicafé no tiene datos para esa altura en esta región.'
                : 'Elígela para calcular la temperatura: a la misma altura, no en todas hace igual.'}
            </AppText>
          )}
        </Label>
      ) : null}
      <Field
        label="Notas (opcional)"
        multiline
        value={v.notes}
        onChangeText={(notes) => update({ notes })}
      />
      <Button title="Guardar lote" disabled={saving} onPress={() => void save()} />
    </Sheet>
  )
}
