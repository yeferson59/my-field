/*
 * The screen is the field: sky on top, soil at the bottom and each planting in the color of its crop.
 * Yellow is only for the primary action. Contrast is checked in tests/colors.test.ts, because the app
 * is read in full sunlight.
 */
export const light = {
  sky: '#BCE3F5',
  background: '#FFFFFF',
  /** Forest green: text and selected controls. */
  ink: '#0F3D2E',
  muted: '#36584A',
  fill: '#E6F3F9',
  line: '#C3D7DF',
  /** Secondary button over the sky or a parcel. */
  veil: 'rgba(255, 255, 255, 0.6)',
  leaf: '#1C7038',
  danger: '#A8201A',
  /** Rain bars: the selected one and the rest. */
  rain: '#3A8BC4',
  rainSelected: '#0F4E7D',
}

export const dark: typeof light = {
  sky: '#12345A',
  background: '#0B2430',
  ink: '#F2F8EE',
  muted: '#B9CFCB',
  fill: '#183B4B',
  line: '#2C5162',
  veil: 'rgba(255, 255, 255, 0.16)',
  leaf: '#8ADB86',
  danger: '#FFA79E',
  rain: '#4A93C4',
  rainSelected: '#B5E3FA',
}

/** Same by day and by night. */
export const shared = {
  action: '#FFC928',
  actionBorder: '#CF9300',
  onAction: '#0F3D2E',
  soil: '#74401F',
  deepSoil: '#5C3015',
  onSoil: '#FFF3DF',
  seed: '#EBCB9F',
}

/** Parcel color of each crop: by day and by night. */
const PARCELS: Record<string, readonly [string, string]> = {
  maize: ['#FFD65A', '#6B5000'],
  bean: ['#F2AC95', '#7A3729'],
  potato: ['#E5C48F', '#69491F'],
  tomato: ['#FF9F88', '#8C2B1E'],
  onion: ['#EFC3DA', '#6E3C5B'],
  cassava: ['#DDCDB2', '#5A4836'],
  plantain: ['#DCE66C', '#535E0D'],
  coffee: ['#9FD6B8', '#1E5B43'],
}
const OTHER_PARCEL = ['#B9E18C', '#3D6117'] as const

export const parcelIds = [...Object.keys(PARCELS), 'other']

export const parcelColor = (id: string | undefined, isNight: boolean): string =>
  ((id && PARCELS[id]) || OTHER_PARCEL)[isNight ? 1 : 0]
