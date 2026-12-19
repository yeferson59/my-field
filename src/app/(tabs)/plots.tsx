import { useRouter } from 'expo-router'
import type { SQLiteDatabase } from 'expo-sqlite'
import { View } from 'react-native'

import { CropSwatch } from '@/components/icon'
import { PlotMap } from '@/components/plot-map'
import { AppText, Button, LedgerRow, TabScreen } from '@/components/ui'
import { listPlantings, listPlots } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { temperatureAtElevation } from '@/lib/climate'
import { formatNumber, NBSP } from '@/lib/format'
import { parseOutline } from '@/lib/land'
import { isGrowing } from '@/lib/planting'
import { useTheme } from '@/lib/theme'

const load = async (db: SQLiteDatabase) => ({
  plots: await listPlots(db),
  active: (await listPlantings(db)).filter(isGrowing),
})

export default function PlotsScreen() {
  const router = useRouter()
  const theme = useTheme()
  const { data } = useQuery(load)
  return (
    <TabScreen title="Lotes">
      <Button title="Nuevo lote" onPress={() => router.push('/plot-form')} />
      {data?.plots.length === 0 ? <AppText>Todavía no has creado lotes.</AppText> : null}
      <View>
        {data?.plots.map((plot, i) => {
          const plotPlantings = data.active.filter((planting) => planting.plot_id === plot.id)
          const outline = parseOutline(plot.outline)
          const climate = temperatureAtElevation(plot.elevation, plot.region)
          return (
            <LedgerRow
              key={plot.id}
              first={i === 0}
              onPress={() => router.push({ pathname: '/plot/[id]', params: { id: plot.id } })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                {outline ? (
                  <PlotMap
                    outline={outline}
                    fill={plotPlantings[0] ? theme.parcel(plotPlantings[0].crop) : theme.fill}
                    size={72}
                  />
                ) : null}
                <View style={{ flex: 1, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
                    <AppText v="subtitle" accessibilityRole="text" style={{ flex: 1 }}>
                      {plot.name}
                    </AppText>
                    {plot.area != null ? (
                      <AppText v="strong">
                        {formatNumber(plot.area)} {plot.area_unit}
                      </AppText>
                    ) : null}
                  </View>
                  {plot.elevation !== null ? (
                    <AppText v="muted">
                      {formatNumber(Math.round(plot.elevation))}
                      {NBSP}m de altura{climate ? `, unos ${climate.mean}${NBSP}°C` : ''}
                    </AppText>
                  ) : null}
                  {plotPlantings.length === 0 ? (
                    <AppText v="muted">Sin nada sembrado</AppText>
                  ) : (
                    <View
                      style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 8 }}>
                      {plotPlantings.map((planting) => (
                        <View
                          key={planting.id}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <CropSwatch crop={planting.crop} size={36} />
                          <AppText>{planting.crop}</AppText>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            </LedgerRow>
          )
        })}
      </View>
    </TabScreen>
  )
}
