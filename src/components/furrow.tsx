import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Ellipse, Path } from 'react-native-svg'

import { AppText } from '@/components/ui'
import type { PlantingSummary, TaskSummary } from '@/db/repository'
import { daysBetween, plainDate, toISODate } from '@/lib/format'
import { computeFurrow, HEIGHT, WIDTH } from '@/lib/furrow'
import { harvestCountdown, plantingDays } from '@/lib/planting'
import { useTheme } from '@/lib/theme'

function leaves(x: number, height: number): string {
  const base = HEIGHT - 6
  const pairs = height < 18 ? 1 : height < 32 ? 2 : 3
  let d = ''
  for (const p of [1, 2, 3].slice(0, pairs)) {
    const y = base - (height * p) / pairs
    const length = 4 + height * 0.17 * (1 - (p - 1) * 0.18)
    const rise = length * 0.75
    for (const side of [-1, 1]) {
      const dx = side * length
      d += `M${x} ${y + 2}q${dx * 0.15} ${-rise} ${dx} ${-rise * 0.8}q${-dx * 0.1} ${rise * 0.95} ${-dx} ${rise * 0.8}Z`
    }
  }
  return d
}

/** The calendar of the planting, drawn as a furrow. */
export function Furrow({ planting, tasks }: { planting: PlantingSummary, tasks: TaskSummary[] }) {
  const theme = useTheme()
  const today = toISODate(new Date())
  const days = plantingDays(planting, today)
  const { plants, seeds, flags } = computeFurrow({
    days,
    total: planting.ended_on ? days : planting.days_to_harvest,
    tasks: tasks.map((task) => daysBetween(planting.planted_on, task.date)),
  })

  // The plants sprout once, when the screen opens.
  const still = useReducedMotion()
  const sprout = useSharedValue(still ? 1 : 0)
  useEffect(() => {
    sprout.set(withDelay(120, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) })))
  }, [sprout])
  const growth = useAnimatedStyle(() => ({ transform: [{ scaleY: sprout.get() }] }))

  const countdown = harvestCountdown(planting, today)
  const ground = HEIGHT - 5
  return (
    <View>
      <View style={styles.drawing} aria-hidden accessible={false}>
        <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
          {flags.map((x) => (
            <Path
              key={x}
              d={`M${x} ${ground}V${HEIGHT - 40}l12 5.500l-12 5.500`}
              fill={theme.ink}
              stroke={theme.ink}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ))}
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, styles.plants, growth]}>
          <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            {plants.map(({ x, height }) => (
              <Path
                key={x}
                d={`M${x} ${ground}V${ground - height}`}
                stroke={theme.leaf}
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            ))}
            <Path d={plants.map((m) => leaves(m.x, m.height)).join('')} fill={theme.leaf} />
          </Svg>
        </Animated.View>
        <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
          {[...plants.map((m) => m.x), ...seeds].map((x) => (
            <Ellipse key={x} cx={x} cy={HEIGHT} rx={11.5} ry={7} fill={theme.soil} />
          ))}
          {seeds.map((x) => (
            <Circle key={x} cx={x} cy={HEIGHT - 2.5} r={2} fill={theme.seed} />
          ))}
        </Svg>
      </View>
      <View style={[styles.ground, { backgroundColor: theme.soil }]}>
        <AppText v="caption" style={{ color: theme.onSoil }}>
          {planting.ended_on
            ? `Del ${plainDate(planting.planted_on)} al ${plainDate(planting.ended_on)}`
            : `Día ${days}`}
        </AppText>
        {countdown ? (
          <AppText v="caption" style={{ color: theme.onSoil }}>
            {countdown}
          </AppText>
        ) : null}
      </View>
    </View>
  )
}

/** Freshly tilled soil, for when nothing is planted yet. */
export function TilledSoil() {
  const theme = useTheme()
  const points = Array.from({ length: 16 }, (_, i) => 22 + (i * (WIDTH - 44)) / 15)
  return (
    <View
      style={{ width: '100%', aspectRatio: WIDTH / 14, marginTop: -8 }}
      aria-hidden
      accessible={false}>
      <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${WIDTH} 14`}>
        {points.map((x) => (
          <Ellipse key={x} cx={x} cy={9} rx={11.5} ry={7} fill={theme.soil} />
        ))}
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  // The drawing leaves air on top, so the tallest plant stays close to the name.
  drawing: { width: '100%', aspectRatio: WIDTH / HEIGHT, marginTop: -10 },
  plants: { transformOrigin: 'bottom' },
  ground: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 16,
    paddingHorizontal: 20,
    paddingTop: 8,
    marginTop: -1,
  },
})
