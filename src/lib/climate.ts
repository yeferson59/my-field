/*
 * Air temperature by elevation, in °C: `a - b × meters`.
 * Chaves and Jaramillo (Cenicafé), "Regionalización de la temperatura del aire en Colombia", table 3.
 * Avances en Recursos Hidráulicos no. 6, 1999. Against 360 IDEAM stations (1991-2020), the mean is off
 * by about 0.6 °C, and by less than 1.7 °C in 9 out of 10.
 */
type Line = readonly [a: number, b: number]

export const REGIONS = [
  {
    id: 'andean',
    name: 'Andina',
    elevations: [100, 4482],
    mean: [29.42, 0.0061],
    max: [33.97, 0.0058],
    min: [23.97, 0.0059],
  },
  {
    id: 'caribbean',
    name: 'Caribe',
    elevations: [0, 4000],
    mean: [27.72, 0.0055],
    max: [33.06, 0.0062],
    min: [23.1, 0.0061],
  },
  {
    // The study gives no maximum or minimum for this region.
    id: 'pacific',
    name: 'Pacífica',
    elevations: [0, 1850],
    mean: [27.05, 0.0057],
    max: null,
    min: null,
  },
  {
    id: 'eastern',
    name: 'Llanos y Amazonia',
    elevations: [120, 4000],
    mean: [27.37, 0.0057],
    max: [32.13, 0.0054],
    min: [22.63, 0.0059],
  },
] as const satisfies readonly {
  id: string
  name: string
  /** Elevations covered by the study. Outside of them nothing is estimated. */
  elevations: readonly [number, number]
  mean: Line
  max: Line | null
  min: Line | null
}[]

export type Region = (typeof REGIONS)[number]['id']

export type Temperature = { mean: number, max: number | null, min: number | null }

export function temperatureAtElevation(
  elevation: number | null,
  region: string | null
): Temperature | null {
  const r = REGIONS.find((x) => x.id === region)
  if (!r || elevation === null || elevation < r.elevations[0] || elevation > r.elevations[1])
    return null
  const at = (line: Line | null) => line && Math.round(line[0] - line[1] * elevation)
  return { mean: at(r.mean)!, max: at(r.max), min: at(r.min) }
}
