import { useRouter } from 'expo-router'
import type { SQLiteDatabase } from 'expo-sqlite'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { TilledSoil } from '@/components/furrow'
import { Backdrop, Hill } from '@/components/hill'
import { Parcel } from '@/components/parcel'
import { DebtRow, dueLabel, Journal, PlanRow, TaskRow } from '@/components/rows'
import { AppText, Button, Row, Section, useTabInsets } from '@/components/ui'
import {
  listActivities,
  listDebts,
  listPlantings,
  listPlots,
  listRainReadings,
  listTasks,
  readForecast,
  readSetting,
  type TaskSummary,
} from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { describeRain } from '@/lib/forecast'
import {
  addDays,
  daysBetween,
  formatNumber,
  longDate,
  NBSP,
  shortDate,
  toISODate,
} from '@/lib/format'
import { isGrowing, planDate, plansOf } from '@/lib/planting'
import { useTheme } from '@/lib/theme'

const load = async (db: SQLiteDatabase) => {
  const plantings = await listPlantings(db)
  return {
    plots: await listPlots(db),
    active: plantings.filter(isGrowing),
    plans: plansOf(plantings),
    recent: await listActivities(db, { limit: 8 }),
    tasks: await listTasks(db),
    debts: await listDebts(db),
    lastBackup: await readSetting(db, 'last_backup'),
    forecast: await readForecast(db),
    reading: (await listRainReadings(db, { limit: 1 }))[0],
  }
}

/** The screen is the field: a sky with what is due today, the plantings as parcels, and the ground. */
export default function HomeScreen() {
  const router = useRouter()
  const theme = useTheme()
  const { top, bottom } = useTabInsets()
  const { data, reload } = useQuery(load)
  if (!data) return <View style={{ flex: 1, backgroundColor: theme.sky }} />

  const { plots, active, plans, recent, tasks, debts, lastBackup, forecast, reading } = data
  const today = toISODate(new Date())
  const [first, ...others] = tasks.filter((task) => task.date <= today)
  const upcoming = tasks.filter((task) => task.date > today)
  const inAWeek = addDays(today, 7)
  const dueDebts = debts.filter((debt) => debt.due_on && debt.due_on <= today)
  const week = [
    ...upcoming.map((task) => ({ date: task.date, task, debt: null })),
    ...debts
      .filter((debt) => debt.due_on && debt.due_on > today)
      .map((debt) => ({ date: debt.due_on!, task: null, debt })),
  ]
    .filter(({ date }) => date <= inAWeek)
    .sort((a, b) => a.date.localeCompare(b.date))
  const backupMissing = recent.length >= 5 && (!lastBackup || daysBetween(lastBackup, today) > 14)
  const hasPlantings = active.length > 0
  const hasGround = week.length > 0 || plans.length > 0 || backupMissing || recent.length > 0
  const logActivity = () => router.push('/activity')
  const rainToday = forecast?.days.find((day) => day.date === today)

  return (
    <ScrollView style={{ backgroundColor: theme.sky }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[styles.sky, { paddingTop: top }]}>
        <View style={{ gap: 2 }}>
          <View style={styles.date}>
            <AppText v="strong">{longDate(today)}</AppText>
            {plots.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => router.push('/rain')}
                style={({ pressed }) => [
                  styles.record,
                  { backgroundColor: theme.veil },
                  pressed && { opacity: 0.6 },
                ]}>
                <AppText v="caption">Anotar lluvia</AppText>
              </Pressable>
            ) : null}
          </View>
          {rainToday ? (
            <AppText>Pronóstico: {describeRain(rainToday).toLowerCase()}.</AppText>
          ) : null}
          {reading?.date === today ? (
            <AppText>
              Hoy mediste {formatNumber(reading.mm)}
              {NBSP}mm en {reading.plot_name}.
            </AppText>
          ) : null}
        </View>
        {plots.length === 0 ? (
          <Greeting
            title="Empieza por tu tierra"
            text="Un lote es el pedazo de tierra donde siembras. Todo se guarda en este teléfono y funciona sin internet.">
            <Button title="Crear mi primer lote" onPress={() => router.push('/plot-form')} />
          </Greeting>
        ) : first ? (
          <>
            <TodayTask task={first} today={today} />
            <Row>
              <Button
                flex={3}
                title="Ya lo hice"
                onPress={() => router.push({ pathname: '/activity', params: { taskId: first.id } })}
              />
              <Button flex={5} type="veil" title="Registrar actividad" onPress={logActivity} />
            </Row>
            {others.length > 0 ? (
              <View>
                <AppText v="strong">También toca</AppText>
                {others.map((task, i) => (
                  <TaskRow key={task.id} task={task} showPlanting first={i === 0} />
                ))}
              </View>
            ) : null}
          </>
        ) : !hasPlantings ? (
          <Greeting
            title="La tierra está lista"
            text={
              plans[0]
                ? `Tienes planeado sembrar ${plans[0].crop.toLowerCase()} en ${plans[0].plot_name}. ${planDate(plans[0], today)}.`
                : 'Registra lo que ya sembraste, o planea antes de sembrar para saber si deja ganancia.'
            }>
            {plans[0] ? (
              <Button
                title="Ver el plan"
                onPress={() =>
                  router.push({ pathname: '/planting/[id]', params: { id: plans[0].id } })
                }
              />
            ) : (
              <>
                <Button
                  title="Registrar una siembra"
                  onPress={() => router.push('/planting-form')}
                />
                <Button
                  type="veil"
                  title="Planear antes de sembrar"
                  onPress={() =>
                    router.push({ pathname: '/planting-form', params: { planned: '1' } })
                  }
                />
              </>
            )}
          </Greeting>
        ) : (
          <Greeting
            title={dueDebts.length > 0 ? 'Hoy no hay labores' : 'Hoy no toca nada'}
            text={
              upcoming[0]
                ? `Lo próximo: ${upcoming[0].title}, ${shortDate(upcoming[0].date, today).toLowerCase()}.`
                : 'Anota lo que hagas, o crea un recordatorio desde la siembra.'
            }>
            <Button title="Registrar actividad" onPress={logActivity} />
          </Greeting>
        )}
        {dueDebts.length > 0 ? (
          <View>
            <AppText v="strong">Para cobrar o pagar</AppText>
            {dueDebts.map((debt, i) => (
              <DebtRow
                key={`${debt.kind}-${debt.id}`}
                debt={debt}
                action
                first={i === 0}
                onSettled={reload}
              />
            ))}
          </View>
        ) : null}
      </View>
      {hasPlantings ? (
        active.map((planting, i) => (
          <Parcel key={planting.id} planting={planting} tasks={tasks} order={i} />
        ))
      ) : (
        <View style={{ marginTop: 'auto' }}>
          <TilledSoil />
          <View
            style={{ height: hasGround ? 70 : 150, marginTop: -6, backgroundColor: theme.soil }}
          />
        </View>
      )}
      {hasGround ? (
        <View style={{ flexGrow: 1, backgroundColor: theme.background }}>
          <Hill color={theme.background} shape={active.length} />
          <View style={[styles.ground, { paddingBottom: bottom + 40 }]}>
            {week.length > 0 ? (
              <Section title="Próximos 7 días">
                <View>
                  {week.map(({ task, debt }, i) =>
                    task ? (
                      <TaskRow key={task.id} task={task} showPlanting first={i === 0} />
                    ) : (
                      <DebtRow
                        key={`${debt.kind}-${debt.id}`}
                        debt={debt}
                        action
                        first={i === 0}
                        onSettled={reload}
                      />
                    )
                  )}
                </View>
              </Section>
            ) : null}
            {plans.length > 0 ? (
              <Section title="Por sembrar">
                <View>
                  {plans.map((planting, i) => (
                    <PlanRow key={planting.id} planting={planting} first={i === 0} />
                  ))}
                </View>
              </Section>
            ) : null}
            {backupMissing ? (
              <Section title="Guarda una copia">
                <AppText>
                  {lastBackup
                    ? 'Hace más de dos semanas que no guardas una copia de tus datos.'
                    : 'Ya tienes varios registros y ninguna copia. Si pierdes el teléfono, se pierden.'}
                </AppText>
                <Button
                  type="secondary"
                  title="Ir a copia de seguridad"
                  onPress={() => router.push('/more')}
                />
              </Section>
            ) : null}
            {recent.length > 0 ? (
              <Section title="Lo último que hiciste">
                <Journal activities={recent} showPlanting />
              </Section>
            ) : null}
          </View>
          <Backdrop color={theme.background} />
        </View>
      ) : (
        // With nothing else to show, the soil reaches the bottom.
        <View
          style={{
            flexGrow: hasPlantings ? 1 : 0,
            minHeight: hasPlantings ? bottom : 0,
            backgroundColor: theme.soil,
          }}>
          <Backdrop color={theme.soil} />
        </View>
      )}
    </ScrollView>
  )
}

function Greeting({ title, text, children }: { title: string, text: string, children: ReactNode }) {
  return (
    <>
      <View style={{ gap: 8 }}>
        <AppText v="display">{title}</AppText>
        <AppText>{text}</AppText>
      </View>
      {children}
    </>
  )
}

/** The most urgent task is the headline. Tapping it opens the reminder to change it. */
function TodayTask({ task, today }: { task: TaskSummary, today: string }) {
  const router = useRouter()
  const theme = useTheme()
  const overdue = task.date < today
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Abre el recordatorio"
      onPress={() => router.push({ pathname: '/task', params: { id: task.id } })}
      style={({ pressed }) => [{ gap: 8 }, pressed && { opacity: 0.55 }]}>
      <AppText v="display">{task.title}</AppText>
      <AppText>
        {task.crop} en {task.plot_name}
      </AppText>
      {overdue ? (
        <AppText v="strong" style={{ color: theme.danger }}>
          {dueLabel(task, today)}
        </AppText>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  sky: {
    paddingHorizontal: 20,
    paddingBottom: 52,
    gap: 18,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  date: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  record: { minHeight: 44, borderRadius: 12, paddingHorizontal: 14, justifyContent: 'center' },
  ground: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 32,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
})
