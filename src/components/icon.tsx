import { Image } from 'expo-image'
import { View } from 'react-native'

import { activityTypeFor, type ActivityType } from '@/lib/catalog'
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

/** White symbol on its own color, to recognize the activity without reading. */
const ACTIVITIES: Record<ActivityType['id'], { image: number, color: string }> = {
  irrigation: { image: require('@/assets/icons/actions/irrigation.png'), color: '#1769AA' },
  fertilizer: { image: require('@/assets/icons/actions/fertilizer.png'), color: '#7A4B1E' },
  spraying: { image: require('@/assets/icons/actions/spraying.png'), color: '#7B3FA0' },
  weeding: { image: require('@/assets/icons/actions/weeding.png'), color: '#3F7D20' },
  pruning: { image: require('@/assets/icons/actions/pruning.png'), color: '#0F766E' },
  observation: { image: require('@/assets/icons/actions/observation.png'), color: '#A15C00' },
  harvest: { image: require('@/assets/icons/actions/harvest.png'), color: '#B4430F' },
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
  const { image, color } = ACTIVITIES[activityTypeFor(type).id]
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
