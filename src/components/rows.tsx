import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { useSQLiteContext } from 'expo-sqlite'
import { Pressable, StyleSheet, View } from 'react-native'

import { ActivityIcon, CropSwatch } from '@/components/icon'
import { AppText, Ledger, LedgerRow } from '@/components/ui'
import {
  settleDebt,
  type ActivitySummary,
  type Debt,
  type PlantingSummary,
  type TaskSummary,
} from '@/db/repository'
import { debtAction, debtName, dueText } from '@/lib/accounts'
import { estimateSummary } from '@/lib/budget'
import { activityTypeFor } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import {
  daysBetween,
  formatMoney,
  formatNumber,
  NBSP,
  plainDate,
  shortDate,
  toISODate,
} from '@/lib/format'
import { photoUri } from '@/lib/photos'
import { planDate } from '@/lib/planting'
import { useTheme } from '@/lib/theme'

export function dueLabel(task: TaskSummary, today: string): string {
  const daysLate = daysBetween(task.date, today)
  return daysLate > 0
    ? `Atrasada ${daysLate} ${daysLate === 1 ? 'día' : 'días'}`
    : shortDate(task.date, today)
}

/** Tapping the text opens the reminder. The empty circle marks it as done. */
export function TaskRow({
  task,
  showPlanting = false,
  first = false,
}: {
  task: TaskSummary
  showPlanting?: boolean
  first?: boolean
}) {
  const router = useRouter()
  const theme = useTheme()
  const today = toISODate(new Date())
  return (
    <LedgerRow first={first}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/task', params: { id: task.id } })}
          style={({ pressed }) => [styles.row, { flex: 1 }, pressed && { opacity: 0.55 }]}>
          <ActivityIcon type={task.type} />
          <View style={{ flex: 1 }}>
            <AppText v="strong">{task.title}</AppText>
            {showPlanting ? (
              <AppText v="muted">
                {task.crop} en {task.plot_name}
              </AppText>
            ) : null}
            <AppText v="muted" style={task.date < today && { color: theme.danger }}>
              {dueLabel(task, today)}
              {task.every_days ? `, cada ${task.every_days} días` : ''}
            </AppText>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ya lo hice: ${task.title}`}
          hitSlop={8}
          onPress={() => router.push({ pathname: '/activity', params: { taskId: task.id } })}
          style={({ pressed }) => [
            styles.circle,
            { borderColor: theme.ink },
            pressed && { backgroundColor: theme.action },
          ]}
        />
      </View>
    </LedgerRow>
  )
}

const DEBT_PATHS = {
  sale: '/sale',
  activity: '/activity',
  expense: '/expense',
  purchase: '/stock-entry',
} as const

/** Tapping the text opens the sale or the expense. The empty circle marks it as paid. */
export function DebtRow({
  debt,
  action = false,
  first = false,
  onSettled,
}: {
  debt: Debt
  /** Says whether to collect or to pay, for lists that mix both. */
  action?: boolean
  first?: boolean
  onSettled: () => Promise<void>
}) {
  const router = useRouter()
  const db = useSQLiteContext()
  const theme = useTheme()
  const { kind, id, date, owed, due_on, type, crop, plot_name } = debt
  const today = toISODate(new Date())
  const due = dueText(due_on, today)

  const settle = async () => {
    const question = kind === 'sale' ? '¿Ya te pagaron todo?' : '¿Ya pagaste todo?'
    const detail = `${debtName(debt)}: ${formatMoney(owed)}`
    if (!(await askConfirmation(question, detail, 'Sí, todo'))) return
    try {
      await settleDebt(db, debt)
      await onSettled()
    } catch (error) {
      showAlert('No se pudo guardar', error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <LedgerRow first={first}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: DEBT_PATHS[kind], params: { id } })}
          style={({ pressed }) => [styles.row, { flex: 1 }, pressed && { opacity: 0.55 }]}>
          {kind === 'sale' ? (
            <CropSwatch crop={crop ?? ''} size={44} />
          ) : (
            <ActivityIcon type={type ?? 'other'} />
          )}
          <View style={{ flex: 1 }}>
            <Ledger name={action ? debtAction(debt) : debtName(debt)} value={formatMoney(owed)} />
            {due ? (
              <AppText v="muted" style={due_on! < today && { color: theme.danger }}>
                {due}
              </AppText>
            ) : null}
            <AppText v="muted">
              Desde el {plainDate(date)}
              {crop
                ? `, ${crop.toLowerCase()} en ${plot_name}`
                : kind === 'purchase'
                  ? ', para la bodega'
                  : ', gasto de la finca'}
            </AppText>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ya está pago: ${debtName(debt)}`}
          hitSlop={8}
          onPress={() => void settle()}
          style={({ pressed }) => [
            styles.circle,
            { borderColor: theme.ink },
            pressed && { backgroundColor: theme.action },
          ]}
        />
      </View>
    </LedgerRow>
  )
}

/** A planting that is only a plan, with what it should leave. */
export function PlanRow({
  planting,
  showPlot = true,
  first = false,
}: {
  planting: PlantingSummary
  showPlot?: boolean
  first?: boolean
}) {
  const router = useRouter()
  return (
    <LedgerRow
      first={first}
      onPress={() => router.push({ pathname: '/planting/[id]', params: { id: planting.id } })}>
      <View style={styles.row}>
        <CropSwatch crop={planting.crop} size={56} />
        <View style={{ flex: 1 }}>
          <AppText v="strong">
            {[planting.crop, planting.variety].filter(Boolean).join(' ')}
            {showPlot ? ` en ${planting.plot_name}` : ''}
          </AppText>
          <AppText v="muted">{planDate(planting, toISODate(new Date()))}</AppText>
          <AppText v="muted">{estimateSummary(planting)}</AppText>
        </View>
      </View>
    </LedgerRow>
  )
}

function ActivityRow({
  activity,
  showPlanting,
  first,
}: {
  activity: ActivitySummary
  showPlanting: boolean
  first: boolean
}) {
  const router = useRouter()
  const type = activityTypeFor(activity.type)
  const quantity =
    activity.quantity != null
      ? [formatNumber(activity.quantity), activity.unit].filter(Boolean).join(NBSP)
      : null
  const usedText = [quantity, activity.detail]
    .filter(Boolean)
    .join(type.detail === 'Producto' ? ' de ' : ', ')
  return (
    <LedgerRow
      first={first}
      onPress={() => router.push({ pathname: '/activity', params: { id: activity.id } })}>
      <View style={[styles.row, { alignItems: 'flex-start' }]}>
        <ActivityIcon type={activity.type} />
        <View style={{ flex: 1 }}>
          <View style={styles.header}>
            <AppText v="strong">{type.name}</AppText>
            {activity.cost != null ? (
              <AppText v="strong">{formatMoney(activity.cost)}</AppText>
            ) : null}
          </View>
          {usedText ? <AppText>{usedText}</AppText> : null}
          {activity.owed ? (
            <AppText v="muted">
              {[
                `Debes ${formatMoney(activity.owed)}`,
                dueText(activity.due_on, toISODate(new Date())),
              ]
                .filter(Boolean)
                .join('. ')}
            </AppText>
          ) : null}
          {showPlanting ? (
            <AppText v="muted">
              {activity.crop} en {activity.plot_name}
            </AppText>
          ) : null}
          {activity.notes ? (
            <AppText v="muted" numberOfLines={2}>
              {activity.notes}
            </AppText>
          ) : null}
        </View>
        {activity.photo ? (
          <Image
            source={{ uri: photoUri(activity.photo) }}
            style={styles.photo}
            contentFit="cover"
            accessibilityLabel={activity.photo_count > 1 ? `${activity.photo_count} fotos` : 'Foto'}
          />
        ) : null}
      </View>
    </LedgerRow>
  )
}

/** What was done, grouped by day. Expects the list sorted by date. */
export function Journal({
  activities,
  showPlanting = false,
}: {
  activities: ActivitySummary[]
  showPlanting?: boolean
}) {
  const days: ActivitySummary[][] = []
  for (const activity of activities) {
    const last = days.at(-1)
    if (last?.[0].date === activity.date) last.push(activity)
    else days.push([activity])
  }
  return (
    <View style={{ gap: 16 }}>
      {days.map((dayActivities) => (
        <View key={dayActivities[0].date}>
          <AppText v="caption">{shortDate(dayActivities[0].date)}</AppText>
          {dayActivities.map((activity, i) => (
            <ActivityRow
              key={activity.id}
              activity={activity}
              showPlanting={showPlanting}
              first={i === 0}
            />
          ))}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  circle: { width: 44, height: 44, borderRadius: 22, borderWidth: 3 },
  photo: { width: 64, height: 64, borderRadius: 10 },
})
