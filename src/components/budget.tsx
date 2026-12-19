import { randomUUID } from 'expo-crypto'
import { useRouter } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { ActivityIcon } from '@/components/icon'
import { AppText, Button, Ledger, LedgerRow, Section } from '@/components/ui'
import {
  listActivities,
  listOwnHarvests,
  listPlantings,
  listPlots,
  startBudget,
  type Activity,
  type BudgetItem,
  type PlantingSummary,
} from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import {
  budgetFromSpending,
  describeBreakEven,
  estimate,
  formatQuantity,
  groupBudget,
  itemTotal,
  previousCosts,
  profitLabel,
  type BudgetGroup,
} from '@/lib/budget'
import { activityTypeFor, singularUnit } from '@/lib/catalog'
import { showAlert } from '@/lib/dialogs'
import { formatMoney } from '@/lib/format'
import { useTheme } from '@/lib/theme'

/** What the planting should cost and leave, next to what was really spent. */
export function Budget({
  planting,
  items,
  activities,
  onChange,
}: {
  planting: PlantingSummary
  items: BudgetItem[]
  activities: Activity[]
  /** Called after writing something here, to read it again. */
  onChange: () => Promise<void>
}) {
  const router = useRouter()
  const theme = useTheme()
  const { income, planned, extra, profit, perThousand } = estimate(planting)
  const { expected_quantity: quantity, expected_unit: unit, expected_price: price } = planting
  const hasExpected = quantity !== null || price !== null
  const breakEven = describeBreakEven(planting)
  const groups = groupBudget(items, activities)
  const params = { plantingId: planting.id }
  return (
    <>
      <Section title="Lo que esperas ganar">
        {items.length === 0 || !hasExpected ? (
          <AppText>
            Anota lo que vas a gastar y lo que esperas cosechar. Así sabes si deja ganancia antes de
            poner la plata.
          </AppText>
        ) : null}
        {income !== null || planned > 0 ? (
          <View style={{ gap: 6 }}>
            {income !== null ? <Ledger name="Venta esperada" value={formatMoney(income)} /> : null}
            {planned > 0 ? <Ledger name="Gastos planeados" value={formatMoney(planned)} /> : null}
            {extra > 0 ? (
              <Ledger name="Gastado por encima de lo planeado" value={formatMoney(extra)} />
            ) : null}
            {profit !== null ? (
              <View style={[styles.total, { borderTopColor: theme.ink }]}>
                <Ledger total name={profitLabel(profit)} value={formatMoney(Math.abs(profit))} />
              </View>
            ) : null}
          </View>
        ) : null}
        {breakEven ? <AppText>{breakEven}</AppText> : null}
        {perThousand !== null && perThousand > 0 ? (
          <AppText v="muted">
            Por cada {formatMoney(1000)} que gastes, te quedarían {formatMoney(Math.round(perThousand))}{' '}
            de ganancia. Sirve para comparar un cultivo con otro.
          </AppText>
        ) : null}
      </Section>
      <Section title="Cosecha esperada">
        {hasExpected ? (
          <Ledger
            name={quantity !== null ? formatQuantity(quantity, unit) : 'Falta la cantidad'}
            value={
              price !== null
                ? `${formatMoney(price)} cada ${singularUnit(unit ?? 'unidad')}`
                : 'Falta el precio'
            }
          />
        ) : null}
        <Button
          type="secondary"
          title={hasExpected ? 'Cambiar cosecha o precio' : 'Anotar cosecha y precio'}
          onPress={() => router.push({ pathname: '/expected-harvest', params })}
        />
      </Section>
      <Section title="Gastos planeados">
        {groups.length > 0 ? (
          <View>
            {groups.map((group, i) => (
              <Group key={group.type} group={group} first={i === 0} />
            ))}
          </View>
        ) : null}
        <Button
          // With nothing written yet, this is the first thing to do.
          type={planting.planned && items.length === 0 ? 'primary' : 'secondary'}
          title="Agregar gasto planeado"
          onPress={() => router.push({ pathname: '/budget-item', params })}
        />
        {items.length === 0 ? <PreviousCosts planting={planting} onChange={onChange} /> : null}
      </Section>
    </>
  )
}

/** Offers to start from what that crop cost the last time, so nobody has to remember it. */
function PreviousCosts({
  planting,
  onChange,
}: {
  planting: PlantingSummary
  onChange: () => Promise<void>
}) {
  const db = useSQLiteContext()
  const [busy, setBusy] = useState(false)
  const { id, crop, plot_id, plot_name } = planting
  const load = useCallback(
    async (base: SQLiteDatabase) => {
      const harvested = (await listOwnHarvests(base)).map((harvest) => harvest.planting_id)
      const previous = previousCosts(
        { id, crop, plot_id },
        await listPlantings(base),
        await listPlots(base),
        harvested
      )
      if (!previous) return null
      const { source, scale } = previous
      const spending = await listActivities(base, { plantingId: source.id })
      return { source, scale, costs: budgetFromSpending(spending, scale) }
    },
    [id, crop, plot_id]
  )
  const { data } = useQuery(load)
  if (!data) return null

  const { source, scale, costs } = data
  const start = async () => {
    setBusy(true)
    try {
      await startBudget(
        db,
        id,
        costs.map((cost) => ({
          ...cost,
          id: randomUUID(),
          planting_id: id,
          detail: null,
          quantity: null,
          unit: null,
        }))
      )
      await onChange()
    } catch (error) {
      showAlert('No se pudo guardar', error instanceof Error ? error.message : String(error))
    }
    setBusy(false)
  }
  const total = costs.reduce((sum, cost) => sum + cost.price, 0)
  return (
    <>
      <AppText>
        La última vez, tu {source.crop.trim().toLowerCase()} en {source.plot_name} costó{' '}
        {formatMoney(source.total_cost)}.
        {scale !== 1 ? ` Por el tamaño de ${plot_name}, aquí serían unos ${formatMoney(total)}.` : ''}{' '}
        Puedes empezar con esos gastos y cambiar los que hayan subido.
      </AppText>
      <Button
        type="secondary"
        title="Empezar con esos gastos"
        disabled={busy}
        onPress={() => void start()}
      />
    </>
  )
}

function Group({ group, first }: { group: BudgetGroup, first: boolean }) {
  const router = useRouter()
  const theme = useTheme()
  const { type, planned, spent, items } = group
  const left = planned - spent
  return (
    <LedgerRow first={first}>
      <View style={styles.row}>
        <ActivityIcon type={type} />
        <View style={{ flex: 1 }}>
          <Ledger
            name={activityTypeFor(type).name}
            value={items.length > 0 ? formatMoney(planned) : 'Sin planear'}
          />
          {items.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityHint="Abre el gasto para cambiarlo"
              onPress={() => router.push({ pathname: '/budget-item', params: { id: item.id } })}
              style={({ pressed }) => [styles.item, pressed && { opacity: 0.55 }]}>
              <AppText style={styles.link}>{describeItem(item)}</AppText>
              {/* With a single one, it is the same total written above. */}
              {items.length > 1 ? <AppText>{formatMoney(itemTotal(item))}</AppText> : null}
            </Pressable>
          ))}
          {spent > 0 ? (
            <AppText v="muted" style={left < 0 && items.length > 0 && { color: theme.danger }}>
              Gastaste {formatMoney(spent)}
              {items.length === 0
                ? ''
                : left > 0
                  ? `, quedan ${formatMoney(left)}`
                  : left < 0
                    ? `, ${formatMoney(-left)} más de lo planeado`
                    : ', justo lo planeado'}
            </AppText>
          ) : null}
        </View>
      </View>
    </LedgerRow>
  )
}

/** "Urea, 5 bultos a $ 100.000" */
function describeItem({ detail, quantity, unit, price }: BudgetItem): string {
  const amount =
    quantity !== null ? `${formatQuantity(quantity, unit)} a ${formatMoney(price)}` : null
  return [detail, amount].filter(Boolean).join(', ') || 'Cambiar este gasto'
}

const styles = StyleSheet.create({
  total: { borderTopWidth: 2, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  item: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  link: { flexShrink: 1, textDecorationLine: 'underline' },
})
