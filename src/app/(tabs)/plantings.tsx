import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { CropSwatch } from '@/components/icon'
import { PlanRow } from '@/components/rows'
import { AppText, Button, LedgerRow, Section, TabScreen } from '@/components/ui'
import { listPlantings, type PlantingSummary } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { formatMoney, toISODate } from '@/lib/format'
import { harvestCountdown, isGrowing, plansOf, plantingAge } from '@/lib/planting'

export default function PlantingsScreen() {
  const router = useRouter()
  const { data } = useQuery(listPlantings)
  const groups = [
    { title: 'En el campo', items: data?.filter(isGrowing) ?? [] },
    { title: 'Por sembrar', items: plansOf(data ?? []) },
    { title: 'Terminadas', items: data?.filter((planting) => planting.ended_on) ?? [] },
  ]
  return (
    <TabScreen title="Siembras">
      <View style={{ gap: 12 }}>
        <Button title="Nueva siembra" onPress={() => router.push('/planting-form')} />
        <Button
          type="secondary"
          title="Planear antes de sembrar"
          onPress={() => router.push({ pathname: '/planting-form', params: { planned: '1' } })}
        />
      </View>
      {data?.length === 0 ? (
        <AppText>
          Todavía no has registrado siembras. Si apenas lo estás pensando, planéala: verás cuánto
          cuesta y si deja ganancia.
        </AppText>
      ) : null}
      {groups.map(({ title, items }) =>
        items.length > 0 ? (
          <Section key={title} title={title}>
            <View>
              {items.map((planting, i) =>
                planting.planned ? (
                  <PlanRow key={planting.id} planting={planting} first={i === 0} />
                ) : (
                  <PlantingRow key={planting.id} planting={planting} first={i === 0} />
                )
              )}
            </View>
            {items.filter((planting) => planting.planned).length > 1 ? (
              <Button
                type="secondary"
                title="Comparar planes"
                onPress={() => router.push('/compare')}
              />
            ) : null}
          </Section>
        ) : null
      )}
    </TabScreen>
  )
}

function PlantingRow({ planting, first }: { planting: PlantingSummary, first: boolean }) {
  const router = useRouter()
  const today = toISODate(new Date())
  const balance = planting.total_sales - planting.total_cost
  const accounts =
    planting.total_sales > 0
      ? `${balance >= 0 ? 'Ganancia' : 'Pérdida'} ${formatMoney(Math.abs(balance))}`
      : planting.total_cost > 0
        ? `Gastado ${formatMoney(planting.total_cost)}`
        : null
  return (
    <LedgerRow
      first={first}
      onPress={() => router.push({ pathname: '/planting/[id]', params: { id: planting.id } })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <CropSwatch crop={planting.crop} size={64} />
        <View style={{ flex: 1 }}>
          <AppText v="strong">
            {[planting.crop, planting.variety].filter(Boolean).join(' ')}
          </AppText>
          <AppText v="muted">
            {planting.plot_name}, {plantingAge(planting, today)}
          </AppText>
          <AppText v="muted">
            {[harvestCountdown(planting, today), accounts].filter(Boolean).join('. ')}
          </AppText>
        </View>
      </View>
    </LedgerRow>
  )
}
