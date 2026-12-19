import { Image } from 'expo-image'
import { View } from 'react-native'

import type { ActivityType, ExpenseType } from '@/lib/catalog'
import { templateFor } from '@/lib/templates'
import { useTheme } from '@/lib/theme'

/*
 * Images bundled with the app instead of emojis: they look the same on iPhone and Android, offline.
 * Crops: Fluent Emoji (Microsoft, MIT license). The cassava is our own drawing.
 * Actions: Material Design Icons (Pictogrammers, Apache 2.0 license).
 */
const CROPS: Record<string, number> = {
  maize: require('@/assets/icons/crops/maize.png'),
  bean: require('@/assets/icons/crops/bean.png'),
  potato: require('@/assets/icons/crops/potato.png'),
  tomato: require('@/assets/icons/crops/tomato.png'),
  onion: require('@/assets/icons/crops/onion.png'),
  cassava: require('@/assets/icons/crops/cassava.png'),
  plantain: require('@/assets/icons/crops/plantain.png'),
  coffee: require('@/assets/icons/crops/coffee.png'),
}
const OTHER_CROP: number = require('@/assets/icons/crops/other.png')

/** White symbol on its own color, to recognize the activity or the expense without reading. */
const ACTIVITIES: Record<
  ActivityType['id'] | ExpenseType['id'] | 'lost',
  { image: number, color: string }
> = {
  land: { image: require('@/assets/icons/actions/land.png'), color: '#6B5410' },
  seed: { image: require('@/assets/icons/actions/seed.png'), color: '#567300' },
  irrigation: { image: require('@/assets/icons/actions/irrigation.png'), color: '#1769AA' },
  fertilizer: { image: require('@/assets/icons/actions/fertilizer.png'), color: '#7A4B1E' },
  spraying: { image: require('@/assets/icons/actions/spraying.png'), color: '#7B3FA0' },
  weeding: { image: require('@/assets/icons/actions/weeding.png'), color: '#3F7D20' },
  pruning: { image: require('@/assets/icons/actions/pruning.png'), color: '#0F766E' },
  observation: { image: require('@/assets/icons/actions/observation.png'), color: '#A15C00' },
  harvest: { image: require('@/assets/icons/actions/harvest.png'), color: '#B4430F' },
  transport: { image: require('@/assets/icons/actions/transport.png'), color: '#3A4FA3' },
  rent: { image: require('@/assets/icons/actions/rent.png'), color: '#9B2C4A' },
  tools: { image: require('@/assets/icons/actions/tools.png'), color: '#37616B' },
  fences: { image: require('@/assets/icons/actions/fences.png'), color: '#8A4A2B' },
  labor: { image: require('@/assets/icons/actions/labor.png'), color: '#1F6F5C' },
  utilities: { image: require('@/assets/icons/actions/utilities.png'), color: '#8A6100' },
  taxes: { image: require('@/assets/icons/actions/taxes.png'), color: '#5B4A8A' },
  lost: { image: require('@/assets/icons/actions/remove.png'), color: '#8B2E2E' },
  other: { image: require('@/assets/icons/actions/other.png'), color: '#4B5563' },
}

const GLYPHS = {
  done: require('@/assets/icons/actions/done.png') as number,
  remove: require('@/assets/icons/actions/remove.png') as number,
}

// They all sit next to text that says the same, so screen readers skip them.
const HIDDEN = { accessible: false, 'aria-hidden': true } as const

/** Finds the drawing by the crop name, or shows a generic plant. */
export function CropIcon({ crop, size = 44 }: { crop: string, size?: number }) {
  const id = templateFor(crop)?.id
  return (
    <Image
      {...HIDDEN}
      source={(id && CROPS[id]) || OTHER_CROP}
      style={{ width: size, height: size }}
      contentFit="contain"
    />
  )
}

/** The crop over the color of its parcel, for lists. */
export function CropSwatch({ crop, size }: { crop: string, size: number }) {
  const theme = useTheme()
  return (
    <View
      {...HIDDEN}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        backgroundColor: theme.parcel(crop),
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <CropIcon crop={crop} size={size * 0.72} />
    </View>
  )
}

export function ActivityIcon({ type, size = 44 }: { type: string, size?: number }) {
  // An unknown type, for example from a newer version, looks like "Otra".
  const { image, color } = ACTIVITIES[type as keyof typeof ACTIVITIES] ?? ACTIVITIES.other
  return (
    <View
      {...HIDDEN}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Image source={image} style={{ width: size * 0.62, height: size * 0.62 }} />
    </View>
  )
}

export function Glyph({
  name,
  color,
  size,
}: {
  name: keyof typeof GLYPHS
  color: string
  size: number
}) {
  return (
    <Image
      {...HIDDEN}
      source={GLYPHS[name]}
      tintColor={color}
      style={{ width: size, height: size }}
    />
  )
}
