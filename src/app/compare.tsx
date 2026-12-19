import { Stack, useRouter } from 'expo-router'
import type { SQLiteDatabase } from 'expo-sqlite'
import { useState } from 'react'
import { View } from 'react-native'

import { CropSwatch } from '@/components/icon'
import { AppText, Bar, Ledger, LedgerRow, Options, Sheet } from '@/components/ui'
import { listPlantings, listPlots } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { comparePlans, estimate, type PlanMetric } from '@/lib/budget'
import { formatMoney } from '@/lib/format'
import { plansOf } from '@/lib/planting'
import { harvestTime } from '@/lib/templates'
import { useTheme } from '@/lib/theme'

const METRICS: { id: PlanMetric, name: string, help: string }[] = [
  { id: 'total', name: 'En total', help: 'Lo que dejaría cada siembra al final.' },
  {
    id: 'perThousand',
    name: `Por cada ${formatMoney(1000)}`,
    help: `Lo que ganarías por cada ${formatMoney(1000)} que gastes. Mira esta si tienes poca plata para empezar.`,
  },
  {
    id: 'perMonth',
    name: 'Por mes',
    help: 'La ganancia repartida en los meses hasta la cosecha. Un cultivo rápido deja el lote libre para volver a sembrar.',
  },
  {
    id: 'perHectare',
    name: 'Por hectárea',
    help: 'Para comparar lotes de distinto tamaño.',
  },
]

const load = async (db: SQLiteDatabase) => ({
  plans: plansOf(await listPlantings(db)),
  plots: await listPlots(db),
})

export default function CompareScreen() {
  const router = useRouter()
  const theme = useTheme()
  const { data } = useQuery(load)
  const [metric, setMetric] = useState<PlanMetric>('total')
  const title = <Stack.Screen options={{ title: 'Comparar planes' }} />
  if (!data) return title

  const rows = comparePlans(data.plans, data.plots, metric)
  const best = rows[0]?.value ?? 0
  return (
    <>
      {title}
      <Sheet>
        <View style={{ gap: 12 }}>
          <AppText v="strong">Ganancia esperada</AppText>
          <Options options={METRICS} value={metric} onChange={setMetric} />
          <AppText v="muted">{METRICS.find((m) => m.id === metric)?.help}</AppText>
        </View>
        {rows.length === 0 ? <AppText>No tienes siembras planeadas.</AppText> : null}
        <View>
          {rows.map(({ planting, value, missing }, i) => {
            const { income, planned, extra } = estimate(planting)
            return (
              <LedgerRow
                key={planting.id}
                first={i === 0}
                onPress={() =>
                  router.push({ pathname: '/planting/[id]', params: { id: planting.id } })
                }>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <CropSwatch crop={planting.crop} size={56} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <AppText v="strong">
                      {[planting.crop, planting.variety].filter(Boolean).join(' ')} en{' '}
                      {planting.plot_name}
                    </AppText>
                    {value !== null ? (
                      <Ledger
                        name={value >= 0 ? 'Ganarías' : 'Perderías'}
                        value={formatMoney(Math.abs(value))}
                      />
                    ) : (
                      <AppText style={{ color: theme.danger }}>{missing}</AppText>
                    )}
                    {value !== null && value > 0 ? <Bar share={value / best} /> : null}
                    <AppText v="muted">
                      {[
                        planned > 0 ? `Gastas ${formatMoney(planned + extra)}` : null,
                        income !== null ? `vendes ${formatMoney(income)}` : null,
                        planting.days_to_harvest
                          ? `cosechas en ${harvestTime([planting.days_to_harvest, planting.days_to_harvest])}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(', ')
                        .replace(/^./, (letter) => letter.toUpperCase())}
                    </AppText>
                  </View>
                </View>
              </LedgerRow>
            )
          })}
        </View>
        <AppText v="muted">
          Son cuentas con lo que anotaste en cada plan. Los precios y la cosecha pueden cambiar.
        </AppText>
      </Sheet>
    </>
  )
}
