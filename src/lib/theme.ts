import { useColorScheme } from 'react-native'

import { dark, light, parcelColor, shared } from '@/lib/colors'
import { templateFor } from '@/lib/templates'

export type Theme = typeof light & typeof shared & { parcel: (crop: string) => string }

const create = (isNight: boolean): Theme => ({
  ...(isNight ? dark : light),
  ...shared,
  parcel: (crop) => parcelColor(templateFor(crop)?.id, isNight),
})
const DAY = create(false)
const NIGHT = create(true)

export const useTheme = (): Theme => (useColorScheme() === 'dark' ? NIGHT : DAY)

/** Each weight is a separate font. Do not combine with `fontWeight`: Android distorts it. */
export const fonts = {
  title: 'Sansita_800ExtraBold',
  text: 'Archivo_400Regular',
  strong: 'Archivo_600SemiBold',
} as const
