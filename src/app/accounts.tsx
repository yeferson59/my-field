import { Stack, useRouter } from 'expo-router'
import type { SQLiteDatabase } from 'expo-sqlite'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { ActivityIcon, CropSwatch } from '@/components/icon'
import { AppText, Bar, Button, Ledger, LedgerRow, Options, Section, Sheet } from '@/components/ui'
import {
  listDebts,
  listExpenses,
  listHarvested,
  listPlantings,
  listPlots,
  listSupplies,
  listTransactions,
} from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { compareHarvests, summarizeAccounts, sumDebts, type Result } from '@/lib/accounts'
import { spendingName } from '@/lib/catalog'
import { formatMoney, formatNumber, NBSP, plainDate, shortDate } from '@/lib/format'
import { useTheme } from '@/lib/theme'

const ALL = 'all'

const load = async (db: SQLiteDatabase) => ({
  transactions: await listTransactions(db),
  farmExpenses: await listExpenses(db),
  debts: await listDebts(db),
  supplies: await listSupplies(db),
  harvests: compareHarvests(await listPlantings(db), await listPlots(db), await listHarvested(db)),
})

export default function AccountsScreen() {
  const router = useRouter()
  const theme = useTheme()
  const { data } = useQuery(load)
  const [selected, setSelected] = useState<string | null>(null)
  const title = <Stack.Screen options={{ title: 'Cuentas' }} />
  if (!data) return title

  const { transactions, farmExpenses, debts, supplies, harvests } = data
  const years = [...new Set(transactions.map((transaction) => transaction.year))].sort().reverse()
  const year = selected ?? years[0]
  const { spent, farm, sold, expenses } = summarizeAccounts(transactions, year === ALL ? null : year)
  const balance = sold - spent
  const { toCollect, toPay } = sumDebts(debts)
  const debtNotes = [
    debts.some((debt) => debt.kind !== 'purchase')
      ? 'Las ventas y los gastos ya están contados arriba, aunque la plata no se haya movido.'
      : null,
    debts.some((debt) => debt.kind === 'purchase')
      ? 'Las compras de la bodega cuentan como gasto cuando las usas.'
      : null,
  ]
  const lost = expenses.find((expense) => expense.type === 'lost')
  const stored = supplies.reduce((sum, supply) => sum + Math.max(0, supply.value), 0)
  const shown = farmExpenses.filter((expense) => year === ALL || expense.date.startsWith(year))
  return (
    <>
      {title}
      <Sheet>
        {transactions.length === 0 && harvests.length === 0 ? (
          <AppText>
            Aquí verás en qué se va la plata y qué siembra rinde más. Anota el costo de lo que
            haces, lo que cosechas y lo que vendes.
          </AppText>
        ) : null}
        {transactions.length > 0 ? (
          <>
            <Section title={year === ALL ? 'Todos los años' : `Año ${year}`}>
              {years.length > 1 ? (
                <Options
                  options={[...years.map((a) => ({ id: a, name: a })), { id: ALL, name: 'Todos' }]}
                  value={year}
                  onChange={setSelected}
                />
              ) : null}
              <View style={{ gap: 6 }}>
                <Ledger name="Vendido" value={formatMoney(sold)} />
                {farm > 0 ? (
                  <>
                    <Ledger name="Gastado en siembras" value={formatMoney(spent - farm)} />
                    <Ledger name="Gastos de la finca" value={formatMoney(farm)} />
                  </>
                ) : (
                  <Ledger name="Gastado" value={formatMoney(spent)} />
                )}
                <View style={[styles.total, { borderTopColor: theme.ink }]}>
                  <Ledger
                    total
                    name={balance >= 0 ? 'Ganancia' : 'Pérdida'}
                    value={formatMoney(Math.abs(balance))}
                  />
                </View>
              </View>
              <Button
                type="secondary"
                title="Compartir en PDF"
                onPress={() => router.push({ pathname: '/report', params: { year } })}
              />
            </Section>
            {expenses.length > 0 ? (
              <Section title="En qué gastaste">
                <View style={{ gap: 14 }}>
                  {expenses.map((g) => (
                    <View key={g.type} style={styles.row}>
                      <ActivityIcon type={g.type} />
                      <View style={{ flex: 1, gap: 4 }}>
                        <Ledger name={spendingName(g.type)} value={formatMoney(g.value)} />
                        {expenses.length > 1 ? <Bar share={g.value / expenses[0].value} /> : null}
                      </View>
                    </View>
                  ))}
                </View>
              </Section>
            ) : null}
          </>
        ) : null}
        {debts.length > 0 ? (
          <Section title="Por cobrar y por pagar">
            <View style={{ gap: 6 }}>
              {toCollect > 0 ? <Ledger name="Te deben" value={formatMoney(toCollect)} /> : null}
              {toPay > 0 ? <Ledger name="Debes" value={formatMoney(toPay)} /> : null}
            </View>
            <AppText v="muted">{debtNotes.filter(Boolean).join(' ')}</AppText>
            <Button type="secondary" title="Ver lo pendiente" onPress={() => router.push('/debts')} />
          </Section>
        ) : null}
        {stored > 0 ? (
          <Section title="En la bodega">
            <Ledger name="Guardado en insumos" value={formatMoney(stored)} />
            <AppText v="muted">
              Todavía no está contado como gasto. Se le carga a cada siembra cuando lo usas.
            </AppText>
            <Button type="secondary" title="Ver bodega" onPress={() => router.push('/store')} />
          </Section>
        ) : null}
        <Section title="Gastos de la finca">
          <AppText>
            Herramientas, cercas, arriendo y lo que sirve a todos los lotes. Bajan la ganancia total,
            pero no se le cargan a ningún cultivo.
          </AppText>
          {shown.length > 0 || lost ? (
            <View>
              {shown.map((expense, i) => (
                <LedgerRow
                  key={expense.id}
                  first={i === 0}
                  onPress={() =>
                    router.push({ pathname: '/expense', params: { id: expense.id } })
                  }>
                  <View style={styles.row}>
                    <ActivityIcon type={expense.type} />
                    <View style={{ flex: 1 }}>
                      <Ledger
                        name={expense.detail ?? spendingName(expense.type)}
                        value={formatMoney(expense.cost)}
                      />
                      <AppText v="muted">
                        {shortDate(expense.date)}
                        {expense.detail ? `, ${spendingName(expense.type).toLowerCase()}` : ''}
                      </AppText>
                    </View>
                  </View>
                </LedgerRow>
              ))}
              {lost ? (
                <LedgerRow first={shown.length === 0} onPress={() => router.push('/store')}>
                  <View style={styles.row}>
                    <ActivityIcon type="lost" />
                    <View style={{ flex: 1 }}>
                      <Ledger name={spendingName('lost')} value={formatMoney(lost.value)} />
                      <AppText v="muted">De la bodega</AppText>
                    </View>
                  </View>
                </LedgerRow>
              ) : null}
            </View>
          ) : null}
          <Button
            type="secondary"
            title="Anotar gasto de la finca"
            onPress={() => router.push('/expense')}
          />
        </Section>
        {harvests.length > 0 ? (
          <Section title="Cosechas por cultivo">
            {harvests.map((c) => (
              <Group key={c.crop} crop={c.crop} results={c.results} />
            ))}
            <AppText v="muted">
              Lo de cada hectárea sale del área de todo el lote. No se calcula si dos siembras
              compartieron el lote o si le falta el área.
            </AppText>
          </Section>
        ) : null}
      </Sheet>
    </>
  )
}

const formatQuantity = ({ quantity, unit }: { quantity: number, unit: string | null }) =>
  [formatNumber(quantity), unit].filter(Boolean).join(NBSP)

function Group({ crop, results }: { crop: string, results: Result[] }) {
  const router = useRouter()
  // Bars only compare harvests measured in the same unit. The first one had the best yield.
  const largest = results[0].perHectare
  const comparable = results.filter((result) => largest && result.perHectare?.unit === largest.unit)
  return (
    <View>
      <View style={styles.row}>
        <CropSwatch crop={crop} size={44} />
        <AppText v="strong">{crop}</AppText>
      </View>
      {results.map((result, i) => {
        const { planting, harvested, perHectare } = result
        const balance = planting.total_sales - planting.total_cost
        return (
          <LedgerRow
            key={planting.id}
            first={i === 0}
            onPress={() =>
              router.push({ pathname: '/planting/[id]', params: { id: planting.id } })
            }>
            <View style={{ gap: 4 }}>
              <Ledger
                name={[planting.plot_name, planting.variety].filter(Boolean).join(', ')}
                value={
                  perHectare
                    ? `${formatQuantity({ ...perHectare, quantity: Math.round(perHectare.quantity) })} por hectárea`
                    : harvested.map(formatQuantity).join(' y ')
                }
              />
              {perHectare && largest && comparable.length > 1 && comparable.includes(result) ? (
                <Bar share={perHectare.quantity / largest.quantity} />
              ) : null}
              <AppText v="muted">
                {[
                  `Sembrado el ${plainDate(planting.planted_on)}${planting.ended_on ? '' : ', sigue en el campo'}`,
                  perHectare ? `Cosecha de ${formatQuantity(harvested[0])}` : null,
                  planting.total_sales > 0 || planting.total_cost > 0
                    ? `${balance >= 0 ? 'Ganancia' : 'Pérdida'} de ${formatMoney(Math.abs(balance))}`
                    : null,
                ]
                  .filter(Boolean)
                  .join('. ')}
              </AppText>
            </View>
          </LedgerRow>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  total: { borderTopWidth: 2, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
})
