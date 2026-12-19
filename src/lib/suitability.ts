import { NBSP } from './format.ts'
import { templateFor } from './templates.ts'

export type Suitability = 'good' | 'fair' | 'poor'

type Range = readonly [min: number, max: number]

/**
 * Average yearly temperature that suits each crop, in °C. Adding one requires a technical source.
 * Without one, leave it out and the app gives no opinion.
 * `good`: high suitability. `fair`: medium or low suitability. Beyond that, it is not suitable.
 */
const REQUIREMENTS: Record<string, { good: Range, fair: Range, cold?: string }> = {
  // Agrosavia, "Aspectos técnicos de la producción de maíz en Colombia": 20 to 29 °C. Finagro and
  // Fenalce: up to 3000 m, about 11 °C in the Andean region.
  maize: {
    good: [20, 29],
    fair: [11, Infinity],
    cold: 'Necesita semilla de clima frío y se demora más.',
  },
  // FAO and Corpoica, "Fríjol voluble", and Agrosavia, "Modelo productivo de fríjol para el Caribe
  // seco": 15 to 27 °C. Corpoica variety catalog: up to 2700 m, about 13 °C. Heat lowers the yield,
  // without a clear limit.
  bean: {
    good: [15, 27],
    fair: [13, Infinity],
    cold: 'Necesita una variedad de clima frío.',
  },
  // UPRA, annex 10 of the UAF methodology, 2021. High suitability: potato, 8 to 12 °C. Diacol Capiro, 12 to 15 °C.
  potato: { good: [8, 15], fair: [8, 16] },
  // FAO and Corpoica, "Buenas prácticas en tomate bajo condiciones protegidas", tables 3 and 4.
  tomato: { good: [21, 27], fair: [18, 32], cold: 'En clima más frío se siembra en invernadero.' },
  // UPRA, "Cebolla de bulbo: identificación de zonas aptas".
  onion: { good: [20, 28], fair: [10, Infinity] },
  // Agrosavia, "Generalidades del cultivo de yuca": 20 to 30 °C and up to 1800 m, about 18 °C in the
  // Andean region.
  cassava: { good: [20, 30], fair: [18, 30] },
  // UPRA, "Cultivo comercial de plátano: identificación de zonas aptas".
  plantain: { good: [20, Infinity], fair: [17, Infinity] },
  // UPRA, annex 10 of the UAF methodology, 2021: intensive coffee in a temperate climate.
  coffee: { good: [18, 22], fair: [16, 24] },
}

export const SUITABILITY_SOURCES = 'la UPRA, Agrosavia, la FAO y Finagro'

const isBetween = (n: number, [min, max]: Range) => n >= min && n <= max

/** `null` if the needs of that crop are unknown. */
export function rateCrop(
  crop: string,
  temperature: number
): { suitability: Suitability, prefers: string, note: string | null } | null {
  const id = templateFor(crop)?.id
  const r = id ? REQUIREMENTS[id] : undefined
  if (!r) return null
  const [min, max] = r.good
  return {
    suitability: isBetween(temperature, r.good)
      ? 'good'
      : isBetween(temperature, r.fair)
        ? 'fair'
        : 'poor',
    prefers: max === Infinity ? `${min}${NBSP}°C o más` : `de ${min} a ${max}${NBSP}°C`,
    note: (temperature < min && r.cold) || null,
  }
}
