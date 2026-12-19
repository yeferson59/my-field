import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback } from 'react'
import { StyleSheet, View } from 'react-native'

import { CropSwatch } from '@/components/icon'
import { PlotRain, PlotTemperature } from '@/components/plot-climate'
import { PlotForecast } from '@/components/plot-forecast'
import { PlotMap } from '@/components/plot-map'
import { RainReadings } from '@/components/rain-readings'
import { PlanRow } from '@/components/rows'
import { AppText, Button, Label, LedgerRow, Row, Section, Sheet } from '@/components/ui'
import {
  deletePlot,
  getPlot,
  listPlantings,
  listRainReadings,
  readForecast,
  type Plot,
} from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { temperatureAtElevation } from '@/lib/climate'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { zoneOf } from '@/lib/forecast'
import { formatNumber, NBSP, toISODate } from '@/lib/format'
import { parseOutline } from '@/lib/land'
import { harvestCountdown, isGrowing, plansOf, plantingAge } from '@/lib/planting'
import { measuredByMonth, rainAt } from '@/lib/rain'
import { rateCrop, SUITABILITY_SOURCES, type Suitability } from '@/lib/suitability'
import { TEMPLATES } from '@/lib/templates'
import { useTheme } from '@/lib/theme'

export default function PlotScreen() {
  const router = useRouter()
  const theme = useTheme()
  const db = useSQLiteContext()
  const { id } = useLocalSearchParams<{ id: string }>()
  const load = useCallback(
    async (base: SQLiteDatabase) => {
      const plot = await getPlot(base, id)
      const inPlot = (await listPlantings(base)).filter((planting) => planting.plot_id === id)
      const point = plot?.lat != null && plot.lon != null ? { lat: plot.lat, lon: plot.lon } : null
      return {
        plot,
        point,
        plantings: inPlot.filter(isGrowing),
        plans: plansOf(inPlot),
        rain: point && rainAt(point.lat, point.lon),
        readings: await listRainReadings(base, { plotId: id }),
        forecast: point && (await readForecast(base, zoneOf(point.lat, point.lon))),
      }
    },
    [id]
  )
  const { data, reload } = useQuery(load)

  if (!data) return <Sheet>{null}</Sheet>
  const { plot, point, plantings, plans, rain, readings, forecast } = data
  if (!plot) {
    return (
      <Sheet>
        <AppText>Este lote ya no existe.</AppText>
      </Sheet>
    )
  }

  const climate = temperatureAtElevation(plot.elevation, plot.region)
  const today = toISODate(new Date())
  const edit = (measure = false) =>
    router.push({ pathname: '/plot-form', params: measure ? { id, measure: '1' } : { id } })

  const remove = async () => {
    if (!(await askConfirmation('¿Eliminar este lote?', 'No podrás deshacerlo.', 'Eliminar')))
      return
    try {
      if (await deletePlot(db, id)) router.back()
      else
        showAlert(
          'Este lote tiene siembras',
          'Elimina primero sus siembras y planes para poder borrarlo.'
        )
    } catch (error) {
      showAlert('No se pudo eliminar', error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <>
      <Stack.Screen options={{ headerTitle: '', headerStyle: { backgroundColor: theme.sky } }} />
      <Sheet
        color={theme.sky}
        cover={<Cover plot={plot} fill={plantings[0] && theme.parcel(plantings[0].crop)} />}>
        <View style={{ gap: 12 }}>
          <Button
            title="Sembrar aquí"
            onPress={() => router.push({ pathname: '/planting-form', params: { plotId: id } })}
          />
          <Row>
            <Button
              flex={1}
              type="secondary"
              title="Planear siembra"
              onPress={() =>
                router.push({ pathname: '/planting-form', params: { plotId: id, planned: '1' } })
              }
            />
            <Button flex={1} type="secondary" title="Editar lote" onPress={() => edit()} />
          </Row>
        </View>
        {plantings.length > 0 ? (
          <Section title="Sembrado ahora">
            <View>
              {plantings.map((planting, i) => (
                <LedgerRow
                  key={planting.id}
                  first={i === 0}
                  onPress={() =>
                    router.push({ pathname: '/planting/[id]', params: { id: planting.id } })
                  }>
                  <View style={styles.row}>
                    <CropSwatch crop={planting.crop} size={48} />
                    <View style={{ flex: 1 }}>
                      <AppText v="strong">
                        {[planting.crop, planting.variety].filter(Boolean).join(' ')}
                      </AppText>
                      <AppText v="muted">
                        {[plantingAge(planting, today), harvestCountdown(planting, today)]
                          .filter(Boolean)
                          .join('. ')}
                      </AppText>
                    </View>
                  </View>
                </LedgerRow>
              ))}
            </View>
          </Section>
        ) : null}
        {plans.length > 0 ? (
          <Section title="Por sembrar">
            <View>
              {plans.map((planting, i) => (
                <PlanRow key={planting.id} planting={planting} showPlot={false} first={i === 0} />
              ))}
            </View>
          </Section>
        ) : null}
        {point ? (
          <Section title="Lluvia de los próximos días">
            <PlotForecast point={point} forecast={forecast} onChange={reload} />
          </Section>
        ) : null}
        {plot.elevation === null || plot.lat === null ? (
          <Section title="El clima de este lote">
            <AppText>
              Mídelo parado en él y sabrás qué temperatura hace, cuánto llueve cada mes y qué
              cultivos se dan bien. No necesita internet.
            </AppText>
            <Button type="secondary" title="Medir con el GPS" onPress={() => edit(true)} />
          </Section>
        ) : null}
        {climate ? (
          <Section title="Temperatura">
            <PlotTemperature climate={climate} />
          </Section>
        ) : plot.elevation !== null && plot.region === null ? (
          <Section title="Temperatura">
            <AppText>Elige la región en “Editar lote” para calcularla.</AppText>
          </Section>
        ) : null}
        {climate ? <Crops mean={climate.mean} /> : null}
        {rain ? (
          <Section title="Lluvia de cada mes">
            <PlotRain rain={rain} measured={measuredByMonth(readings, today)} />
          </Section>
        ) : plot.lat !== null ? (
          <Section title="Lluvia de cada mes">
            <AppText>
              No hay estaciones del IDEAM cerca de este lote para saber cuánto llueve.
            </AppText>
          </Section>
        ) : null}
        <Section title="Lluvia que has medido">
          <RainReadings plotId={id} readings={readings} />
        </Section>
        {plot.notes ? (
          <Section title="Notas">
            <AppText>{plot.notes}</AppText>
          </Section>
        ) : null}
        <Button type="danger" title="Eliminar lote" onPress={() => void remove()} />
      </Sheet>
    </>
  )
}

/** Name on the left and map on the right, over the sky. */
function Cover({ plot, fill }: { plot: Plot, fill?: string }) {
  const theme = useTheme()
  const outline = parseOutline(plot.outline)
  return (
    <View style={styles.cover}>
      <View style={{ flex: 1, gap: 4 }}>
        <AppText v="display">{plot.name}</AppText>
        {plot.area !== null ? (
          <AppText v="strong">
            {formatNumber(plot.area)}
            {NBSP}
            {plot.area_unit}
          </AppText>
        ) : null}
        {plot.elevation !== null ? (
          <AppText>
            A {formatNumber(Math.round(plot.elevation))}
            {NBSP}m de altura
          </AppText>
        ) : null}
      </View>
      {outline ? <PlotMap outline={outline} fill={fill ?? theme.background} size={132} /> : null}
    </View>
  )
}

const GROUPS: { id: Suitability, name: string }[] = [
  { id: 'good', name: 'Se dan bien' },
  { id: 'fair', name: 'Se pueden dar' },
  { id: 'poor', name: 'No convienen' },
]

/** The template crops, rated by the temperature of the plot. */
function Crops({ mean }: { mean: number }) {
  const ratings = TEMPLATES.flatMap(({ name }) => {
    const e = rateCrop(name, mean)
    return e ? [{ name, ...e }] : []
  })
  return (
    <Section title="Qué sembrar aquí">
      {GROUPS.map((g) => {
        const groupCrops = ratings.filter((e) => e.suitability === g.id)
        if (groupCrops.length === 0) return null
        return (
          <Label key={g.id} text={g.name}>
            {groupCrops.map((c) => (
              <View key={c.name} style={styles.row}>
                <CropSwatch crop={c.name} size={44} />
                <View style={{ flex: 1 }}>
                  <AppText>{c.name}</AppText>
                  <AppText v="muted">
                    Prefiere {c.prefers}.{c.note ? ` ${c.note}` : ''}
                  </AppText>
                </View>
              </View>
            ))}
          </Label>
        )
      })}
      <AppText v="muted">
        Solo compara la temperatura, con datos de {SUITABILITY_SOURCES}. También cuentan el agua, el
        suelo y la variedad.
      </AppText>
    </Section>
  )
}

const styles = StyleSheet.create({
  cover: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 44,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
})
