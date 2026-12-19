import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Furrow, TilledSoil } from '@/components/furrow'
import { Hill } from '@/components/hill'
import { CropIcon } from '@/components/icon'
import { AppText } from '@/components/ui'
import type { PlantingSummary, TaskSummary } from '@/db/repository'
import { toISODate } from '@/lib/format'
import { harvestCountdown, plantingAge, waitNotice } from '@/lib/planting'
import { useTheme } from '@/lib/theme'

/** A planting as a piece of land: its crop color, the furrow and the soil below. */
function Ground({
  planting,
  tasks,
  children,
}: {
  planting: PlantingSummary
  tasks: TaskSummary[]
  children: ReactNode
}) {
  const theme = useTheme()
  return (
    <>
      {children}
      {planting.planned ? <TilledSoil /> : <Furrow planting={planting} tasks={tasks} />}
      {/* Extra soil: the next hill overlaps it. */}
      <View style={{ height: 40, backgroundColor: theme.soil }} />
    </>
  )
}

const tasksOf = (tasks: TaskSummary[], planting: PlantingSummary) =>
  tasks.filter((task) => task.planting_id === planting.id)

/** On the home screen: tapping it opens the planting. */
export function Parcel({
  planting,
  tasks,
  order,
}: {
  planting: PlantingSummary
  tasks: TaskSummary[]
  order: number
}) {
  const router = useRouter()
  const theme = useTheme()
  const color = theme.parcel(planting.crop)
  const today = toISODate(new Date())
  const wait = waitNotice(planting, today)
  const status = [plantingAge(planting, today), harvestCountdown(planting, today), wait]
    .filter(Boolean)
    .join('. ')
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${planting.crop} en ${planting.plot_name}, ${status}`}
      onPress={() => router.push({ pathname: '/planting/[id]', params: { id: planting.id } })}
      style={{ backgroundColor: color }}>
      {({ pressed }) => (
        <>
          <Hill color={color} shape={order} />
          <Ground planting={planting} tasks={tasksOf(tasks, planting)}>
            <View style={[styles.header, pressed && { opacity: 0.55 }]}>
              <CropIcon crop={planting.crop} size={56} />
              <View style={{ flex: 1 }}>
                <AppText v="title" accessibilityRole="text">
                  {[planting.crop, planting.variety].filter(Boolean).join(' ')}
                </AppText>
                <AppText>{planting.plot_name}</AppText>
                {wait ? <AppText v="strong">{wait}</AppText> : null}
              </View>
            </View>
          </Ground>
        </>
      )}
    </Pressable>
  )
}

/** Header of the planting screen. */
export function PlantingCover({
  planting,
  tasks,
}: {
  planting: PlantingSummary
  tasks: TaskSummary[]
}) {
  return (
    <Ground planting={planting} tasks={tasks}>
      <View style={[styles.header, { paddingTop: 4 }]}>
        <CropIcon crop={planting.crop} size={84} />
        <View style={{ flex: 1 }}>
          <AppText v="display">{planting.crop}</AppText>
          <AppText>
            {planting.variety
              ? `${planting.variety}, en ${planting.plot_name}`
              : planting.plot_name}
          </AppText>
        </View>
      </View>
    </Ground>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 6,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
})
