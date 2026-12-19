import type { OwnHarvest } from '../db/repository.ts'
import { cropKey, templateFor, varietyKey } from './templates.ts'

type Point = readonly [temperature: number, min: number, max: number]

/**
 * Days to harvest at different mean temperatures, from coldest to warmest. The elevations of each
 * source were converted to temperature with the Andean line in `climate.ts`. Adding a crop requires a
 * technical source with at least two climates.
 */
const DURATIONS: Record<string, { points: readonly Point[], source: string }> = {
  // "Aspectos técnicos de la producción de maíz en Colombia": 120 days at sea level and 300 at 2600 m,
  // which would be 225 at 17 °C. In Nariño, at that temperature, the earliest site took 191 (Lagos et
  // al., Revista de Ciencias Agrícolas 32(1), 2015).
  maize: {
    points: [
      [14, 300, 300],
      [17, 190, 225],
      [28, 120, 120],
    ],
    source: 'Fenalce, Agrosavia y Universidad de Nariño',
  },
  // Variety catalog. Bush beans, up to 1800 m: 80 to 95 days. Cold climate ones, from 1700 to 2700 m,
  // almost all climbing: 130 to 180.
  bean: {
    points: [
      [16, 130, 180],
      [19, 80, 95],
    ],
    source: 'Corpoica',
  },
  // Variety sheets. Diacol Capiro: 4.5 to 6 months, between 2000 and 3200 m.
  potato: {
    points: [
      [10, 180, 180],
      [17, 135, 135],
    ],
    source: 'Finagro',
  },
  // Ardila, Fischer and Balaguera, Rev. Colomb. Cienc. Hortic. 5(1), 2011: 1100 degree days above 10 °C
  // from transplanting. Below 20 °C it is grown in greenhouses, which do not follow the outside climate.
  tomato: {
    points: [
      [18, 110, 110],
      [20, 110, 110],
      [24, 80, 80],
    ],
    source: 'UPTC',
  },
  // UPRA, citing Fedecafé: 90 days in warm climates and 120 to 150 in cold ones. In Tunja, at 13 °C, it
  // was harvested 130 days after transplanting (Rev. Colomb. Cienc. Hortic. 11(2), 2017).
  onion: {
    points: [
      [13, 120, 150],
      [24, 90, 90],
    ],
    source: 'UPRA',
  },
  // FAO, "La yuca": 7 to 12 months in warm areas and 12 or more between 1300 and 1800 m.
  cassava: {
    points: [
      [18, 360, 720],
      [22, 360, 720],
      [27, 210, 360],
    ],
    source: 'FAO',
  },
  // Cenicafé, "Manejo agronómico del sistema café-musáceas", 2025: 9 to 10 months below 800 m and 12 to
  // 18 between 800 and 1700 m.
  plantain: {
    points: [
      [19, 540, 540],
      [24.5, 360, 360],
      [27, 270, 300],
    ],
    source: 'Cenicafé',
  },
  // Cenicafé, "Manual del cafetero colombiano", volume 1, table 6 of the agroecological aspects.
  coffee: {
    points: [
      [14, 1438, 1438],
      [23, 442, 442],
    ],
    source: 'Cenicafé',
  },
}

const toNearestFive = (days: number) => Math.round(days / 5) * 5

/**
 * How long a crop takes at that mean temperature, or `null` without a source.
 * Between two points, the daily progress of the crop (1 / days) changes linearly, which is how thermal
 * time works: with only two points it reproduces the Cenicafé coffee table.
 */
export function durationInClimate(
  crop: string,
  temperature: number
): { days: readonly [number, number], orMore: boolean, source: string } | null {
  const id = templateFor(crop)?.id
  const d = id ? DURATIONS[id] : undefined
  if (!d) return null
  const { points, source } = d
  const t = Math.min(Math.max(temperature, points[0][0]), points[points.length - 1][0])
  const i = Math.max(
    1,
    points.findIndex((p) => p[0] >= t)
  )
  const [cold, warm] = [points[i - 1], points[i]]
  const fraction = (t - cold[0]) / (warm[0] - cold[0])
  const at = (k: 1 | 2) => toNearestFive(1 / ((1 - fraction) / cold[k] + fraction / warm[k]))
  // Colder than studied: it takes longer, but nobody knows how much.
  return { days: [at(1), at(2)], orMore: temperature < points[0][0], source }
}

/**
 * How long that crop took in our own plantings on those plots, from fastest to slowest, or `null`.
 * If some are of the same variety, uses only those. Never uses the ones known to be another variety.
 */
export function ownDuration(
  harvests: OwnHarvest[],
  planting: { id: string, crop: string, variety: string },
  plotIds: string[]
): { days: readonly [number, number], plots: string[], times: number } | null {
  const crop = cropKey(planting.crop)
  if (!crop) return null
  const variety = varietyKey(planting.crop, planting.variety)
  // Outside of this it is not the first harvest: usually an old crop recorded with another date.
  const [min, max] = templateFor(planting.crop)?.harvest ?? [2, Infinity]
  const candidates = harvests
    .filter(
      (harvest) =>
        harvest.planting_id !== planting.id &&
        plotIds.includes(harvest.plot_id) &&
        cropKey(harvest.crop) === crop &&
        harvest.days >= min / 2 &&
        harvest.days <= max * 3
    )
    .map((harvest) => ({ ...harvest, variety: varietyKey(harvest.crop, harvest.variety) }))
  const sameVariety = candidates.filter((c) => c.variety === variety)
  const used = sameVariety.length
    ? sameVariety
    : candidates.filter((c) => c.variety === '' || variety === '')
  if (used.length === 0) return null
  const days = used.map((c) => c.days)
  return {
    days: [Math.min(...days), Math.max(...days)],
    plots: [...new Set(used.map((c) => c.plot_id))],
    times: used.length,
  }
}
