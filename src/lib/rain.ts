import { parseISODate, toISODate } from './format.ts'
import { distance } from './land.ts'
import { STATIONS } from './stations.ts'

type Station = { name: string, lat: number, lon: number, months: number[] }

export type Rain = {
  /** Millimeters from January to December. */
  months: number[]
  /** Where they come from, closest first. */
  stations: { name: string, km: number }[]
}

const NEAREST_COUNT = 3
/** Farther than this, the rain at the station says nothing about the plot. */
const MAX_KM = 40

let cachedStations: Station[] | undefined
export const readStations = (): Station[] =>
  (cachedStations ??= STATIONS.trim()
    .split('\n')
    .map((line) => {
      const [name, ...rest] = line.split('|')
      const [lat, lon, ...months] = rest.map(Number)
      return { name, lat, lon, months }
    }))

/**
 * Average rain of each month from the nearest stations, where the closer ones weigh more.
 * `null` if there are none nearby. tests/climate.test.ts measures the error.
 */
export function rainAt(lat: number, lon: number, stations = readStations()): Rain | null {
  const nearest = stations
    .map((station) => ({ ...station, km: distance([lat, lon], [station.lat, station.lon]) / 1000 }))
    .filter((e) => e.km <= MAX_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, NEAREST_COUNT)
  if (nearest.length === 0) return null
  // Under 1 km they count the same: the station coordinates are not more accurate than that.
  const weights = nearest.map((e) => 1 / Math.max(e.km, 1) ** 2)
  const sum = weights.reduce((s, p) => s + p, 0)
  return {
    months: nearest[0].months.map((_, month) =>
      Math.round(nearest.reduce((s, e, i) => s + e.months[month] * weights[i], 0) / sum)
    ),
    stations: nearest.map(({ name, km }) => ({ name, km })),
  }
}

/** The three wettest and the three driest months, in calendar order (January is 0). */
export function summarizeRain(months: number[]): {
  total: number
  wettest: number[]
  driest: number[]
} {
  const order = months.map((_, month) => month).sort((a, b) => months[b] - months[a])
  const inCalendarOrder = (monthIndexes: number[]) => monthIndexes.sort((a, b) => a - b)
  return {
    total: months.reduce((s, mm) => s + mm, 0),
    wettest: inCalendarOrder(order.slice(0, 3)),
    driest: inCalendarOrder(order.slice(-3)),
  }
}

/**
 * What was measured in the last 12 months, including the current one, with January at index 0. `null`
 * for months without readings: no rain is not the same as nothing written down.
 */
export function measuredByMonth(
  readings: { date: string, mm: number }[],
  today: string
): (number | null)[] {
  const firstMonth = parseISODate(today)
  firstMonth.setDate(1)
  firstMonth.setMonth(firstMonth.getMonth() - 11)
  const start = toISODate(firstMonth)
  const months: (number | null)[] = Array(12).fill(null)
  for (const { date, mm } of readings) {
    if (date < start || date > today) continue
    const month = Number(date.slice(5, 7)) - 1
    months[month] = (months[month] ?? 0) + mm
  }
  return months
}

export function compareWithNormal(measured: number, normal: number): string {
  if (measured > normal * 1.2) return 'más de lo normal'
  if (measured < normal * 0.8) return 'menos de lo normal'
  return 'cerca de lo normal'
}
