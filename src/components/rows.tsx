import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import { ActivityIcon, CropSwatch } from '@/components/icon'
import { AppText, LedgerRow } from '@/components/ui'
import type { ActivitySummary, PlantingSummary, TaskSummary } from '@/db/repository'
import { estimateSummary } from '@/lib/budget'
import { activityTypeFor } from '@/lib/catalog'
import { daysBetween, formatMoney, formatNumber, NBSP, shortDate, toISODate } from '@/lib/format'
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
          {activity.owed ? <AppText v="muted">Debes {formatMoney(activity.owed)}</AppText> : null}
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
