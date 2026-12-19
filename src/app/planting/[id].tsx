import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback } from 'react'
import { View } from 'react-native'

import { Budget } from '@/components/budget'
import { PlantingCover } from '@/components/parcel'
import { Journal, TaskRow } from '@/components/rows'
import { AppText, Button, Ledger, LedgerRow, Row, Section, Sheet } from '@/components/ui'
import {
  deletePlanting,
  getPlanting,
  harvestWait,
  listActivities,
  listBudget,
  listHarvested,
  listSales,
  listTasks,
  setPlantingEnd,
} from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { estimate, formatQuantity } from '@/lib/budget'
import { dueText } from '@/lib/accounts'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import {
  addDays,
  daysBetween,
  formatMoney,
  plainDate,
  shortDate,
  toISODate,
} from '@/lib/format'
import { planDate, waitNotice, waitReason } from '@/lib/planting'
import { useTheme } from '@/lib/theme'

export default function PlantingScreen() {
  const router = useRouter()
  const theme = useTheme()
  const db = useSQLiteContext()
  const { id } = useLocalSearchParams<{ id: string }>()
  const load = useCallback(
    async (base: SQLiteDatabase) => ({
      planting: await getPlanting(base, id),
      activities: await listActivities(base, { plantingId: id }),
      tasks: await listTasks(base, { plantingId: id }),
      items: await listBudget(base, id),
      sales: await listSales(base, id),
      harvested: await listHarvested(base, id),
      wait: await harvestWait(base, id, toISODate(new Date())),
    }),
    [id]
  )
  const { data, reload } = useQuery(load)

  if (!data) return <Sheet>{null}</Sheet>
  const { planting, activities, tasks, items, sales, harvested, wait } = data
  if (!planting) {
    return (
      <Sheet>
        <AppText>Esta siembra ya no existe.</AppText>
      </Sheet>
    )
  }

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action()
    } catch (error) {
      showAlert('No se pudo guardar', error instanceof Error ? error.message : String(error))
    }
  }

  const changeEnd = async () => {
    if (
      !planting.ended_on &&
      !(await askConfirmation('¿Terminar esta siembra?', 'Su historial se conserva.', 'Terminar'))
    )
      return
    await attempt(async () => {
      await setPlantingEnd(db, planting.id, planting.ended_on ? null : toISODate(new Date()))
      await reload()
    })
  }

  const remove = async () => {
    const [title, detail] = planting.planned
      ? ['¿Eliminar este plan?', 'También se borrarán su presupuesto, gastos y recordatorios.']
      : [
          '¿Eliminar esta siembra?',
          'También se borrarán sus actividades, fotos, ventas, presupuesto y recordatorios.',
        ]
    const returned = activities.some((activity) => activity.supply_id)
      ? ' Lo que usó de la bodega vuelve a ella.'
      : ''
    if (!(await askConfirmation(title, detail + returned, 'Eliminar'))) return
    await attempt(async () => {
      await deletePlanting(db, planting.id)
      router.back()
    })
  }

  const color = theme.parcel(planting.crop)
  const today = toISODate(new Date())
  const { planned, income } = estimate(planting)
  const hasAccounts =
    sales.length > 0 || planting.total_cost > 0 || harvested.length > 0 || planned > 0
  const balance = planting.total_sales - planting.total_cost
  const firstHarvest = activities
    .filter((activity) => activity.type === 'harvest')
    .reduce<string | null>((f, activity) => (!f || activity.date < f ? activity.date : f), null)
  const header = (
    <Stack.Screen options={{ headerTitle: '', headerStyle: { backgroundColor: color } }} />
  )
  const todo =
    tasks.length > 0 ? (
      <Section title="Por hacer">
        <View>
          {tasks.map((task, i) => (
            <TaskRow key={task.id} task={task} first={i === 0} />
          ))}
        </View>
      </Section>
    ) : null

  if (planting.planned) {
    return (
      <>
        {header}
        <Sheet color={color} cover={<PlantingCover planting={planting} tasks={tasks} />}>
          <View style={{ gap: 12 }}>
            <AppText v="strong">{planDate(planting, today)}</AppText>
            <Button
              type={items.length > 0 ? 'primary' : 'secondary'}
              title="Ya lo sembré"
              onPress={() =>
                router.push({
                  pathname: '/planting-form',
                  params: { id: planting.id, plant: '1' },
                })
              }
            />
            <Row>
              <Button
                flex={1}
                type="secondary"
                title="Anotar gasto"
                onPress={() =>
                  router.push({ pathname: '/activity', params: { plantingId: planting.id } })
                }
              />
              <Button
                flex={1}
                type="secondary"
                title="Recordatorio"
                onPress={() =>
                  router.push({ pathname: '/task', params: { plantingId: planting.id } })
                }
              />
            </Row>
          </View>
          {todo}
          <Budget planting={planting} items={items} activities={activities} onChange={reload} />
          {activities.length > 0 ? (
            <Section title="Lo que ya hiciste">
              <Journal activities={activities} />
            </Section>
          ) : null}
          <Section title="Datos del plan">
            {planting.days_to_harvest ? (
              <AppText>
                Si siembras ese día, cosecharías desde el{' '}
                {plainDate(addDays(planting.planted_on, planting.days_to_harvest))}.
              </AppText>
            ) : null}
            {planting.notes ? <AppText>{planting.notes}</AppText> : null}
            <Button
              type="secondary"
              title="Editar plan"
              onPress={() =>
                router.push({ pathname: '/planting-form', params: { id: planting.id } })
              }
            />
            <Button type="danger" title="Eliminar plan" onPress={() => void remove()} />
          </Section>
        </Sheet>
      </>
    )
  }

  const openBudget = () =>
    router.push({ pathname: '/budget', params: { plantingId: planting.id } })
  return (
    <>
      {header}
      <Sheet color={color} cover={<PlantingCover planting={planting} tasks={tasks} />}>
        {wait && !planting.ended_on ? (
          <View style={{ gap: 4 }}>
            <AppText v="subtitle" style={{ color: theme.danger }}>
              {waitNotice(planting, today)}
            </AppText>
            <AppText>{waitReason(wait, today)}</AppText>
          </View>
        ) : null}
        <View style={{ gap: 12 }}>
          {planting.ended_on ? null : (
            <Button
              title="Registrar actividad"
              onPress={() =>
                router.push({ pathname: '/activity', params: { plantingId: planting.id } })
              }
            />
          )}
          <Row>
            <Button
              flex={1}
              type="secondary"
              title="Anotar venta"
              onPress={() =>
                router.push({ pathname: '/sale', params: { plantingId: planting.id } })
              }
            />
            {planting.ended_on ? null : (
              <Button
                flex={1}
                type="secondary"
                title="Recordatorio"
                onPress={() =>
                  router.push({ pathname: '/task', params: { plantingId: planting.id } })
                }
              />
            )}
          </Row>
        </View>
        {todo}
        {hasAccounts ? (
          <Section title="Cuentas">
            <View style={{ gap: 6 }}>
              {harvested.length > 0 ? (
                <Ledger
                  name="Cosechado"
                  value={harvested
                    .map((harvest) => formatQuantity(harvest.quantity, harvest.unit))
                    .join(', ')}
                />
              ) : null}
              {sales.length > 0 ? (
                <Ledger name="Vendido" value={formatMoney(planting.total_sales)} />
              ) : null}
              <Ledger name="Gastado" value={formatMoney(planting.total_cost)} />
              {sales.length > 0 ? (
                <View style={{ borderTopWidth: 2, borderTopColor: theme.ink, paddingTop: 8 }}>
                  <Ledger
                    total
                    name={balance >= 0 ? 'Ganancia hasta hoy' : 'Pérdida hasta hoy'}
                    value={formatMoney(Math.abs(balance))}
                  />
                </View>
              ) : null}
            </View>
            {planned > 0 ? (
              <>
                <AppText>
                  Planeaste gastar {formatMoney(planned)}
                  {income !== null
                    ? ` y ${income >= planned ? 'ganar' : 'perder'} ${formatMoney(Math.abs(income - planned))}`
                    : ''}
                  .
                </AppText>
                <Button type="secondary" title="Ver presupuesto" onPress={openBudget} />
              </>
            ) : null}
          </Section>
        ) : null}
        {sales.length > 0 ? (
          <Section title="Ventas">
            <View>
              {sales.map((sale, i) => (
                <LedgerRow
                  key={sale.id}
                  first={i === 0}
                  onPress={() => router.push({ pathname: '/sale', params: { id: sale.id } })}>
                  <Ledger name={shortDate(sale.date)} value={formatMoney(sale.value)} />
                  {sale.quantity != null || sale.buyer ? (
                    <AppText v="muted">
                      {[
                        sale.quantity != null ? formatQuantity(sale.quantity, sale.unit) : null,
                        sale.buyer,
                      ]
                        .filter(Boolean)
                        .join(' a ')}
                    </AppText>
                  ) : null}
                  {sale.owed ? (
                    <AppText v="muted">
                      {[`Te deben ${formatMoney(sale.owed)}`, dueText(sale.due_on, today)]
                        .filter(Boolean)
                        .join('. ')}
                    </AppText>
                  ) : null}
                </LedgerRow>
              ))}
            </View>
          </Section>
        ) : null}
        <Section title="Historial">
          {activities.length === 0 ? <AppText>Sin actividades aún.</AppText> : null}
          <Journal activities={activities} />
        </Section>
        <Section title="Datos de la siembra">
          <AppText>
            Se sembró el {plainDate(planting.planted_on)}.
            {firstHarvest
              ? ` La primera cosecha fue a los ${daysBetween(planting.planted_on, firstHarvest)} días.`
              : planting.days_to_harvest && !planting.ended_on
                ? ` Cosecha aproximada desde el ${plainDate(addDays(planting.planted_on, planting.days_to_harvest))}.`
                : ''}
          </AppText>
          {planting.notes ? <AppText>{planting.notes}</AppText> : null}
          {planned === 0 && !planting.ended_on ? (
            <Button type="secondary" title="Hacer presupuesto" onPress={openBudget} />
          ) : null}
          <Button
            type="secondary"
            title="Editar siembra"
            onPress={() => router.push({ pathname: '/planting-form', params: { id: planting.id } })}
          />
          <Button
            type="secondary"
            title={planting.ended_on ? 'Volver a activar' : 'Terminar siembra'}
            onPress={() => void changeEnd()}
          />
          <Button type="danger" title="Eliminar siembra" onPress={() => void remove()} />
        </Section>
      </Sheet>
    </>
  )
}
