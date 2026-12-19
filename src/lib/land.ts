/** A GPS reading. `precision`: meters it may be off, according to the phone itself. */
export type Reading = {
  lat: number
  lon: number
  precision: number
  elevation: number | null
  elevationPrecision: number | null
}

/** Corners in order, as `[lat, lon]`. This is how the database stores them. */
export type Outline = [number, number][]

type PlanePoint = { x: number, y: number }

const RAD = Math.PI / 180

export function toReading({
  coords: c,
}: {
  coords: {
    latitude: number
    longitude: number
    accuracy: number | null
    altitude: number | null
    altitudeAccuracy: number | null
  }
}): Reading {
  // Without vertical accuracy, Android reports altitude 0 even when it does not know it.
  const hasElevation = c.altitude !== null && c.altitudeAccuracy !== null && c.altitudeAccuracy > 0
  return {
    lat: c.latitude,
    lon: c.longitude,
    precision: c.accuracy !== null && c.accuracy > 0 ? c.accuracy : 20,
    elevation: hasElevation ? c.altitude : null,
    elevationPrecision: hasElevation ? c.altitudeAccuracy : null,
  }
}

/** Average where the most precise readings weigh more. */
export function average(readings: Reading[]): Reading | null {
  if (readings.length === 0) return null
  const best = Math.min(...readings.map((reading) => reading.precision))
  // The first readings are usually much worse than the rest.
  const goodReadings = readings.filter((reading) => reading.precision <= best * 2)
  const weightedMean = (
    value: (reading: Reading) => number,
    error: (reading: Reading) => number,
    de: Reading[]
  ) => {
    const weights = de.map((reading) => 1 / error(reading) ** 2)
    return (
      de.reduce((s, reading, i) => s + value(reading) * weights[i], 0) /
      weights.reduce((s, p) => s + p, 0)
    )
  }
  const precision = (reading: Reading) => reading.precision
  const withElevation = goodReadings.filter(
    (reading) => reading.elevation !== null && reading.elevationPrecision! <= 50
  )
  return {
    lat: weightedMean((reading) => reading.lat, precision, goodReadings),
    lon: weightedMean((reading) => reading.lon, precision, goodReadings),
    // Averaging does not reduce it: within a few seconds the GPS repeats the same error.
    precision: goodReadings.reduce((s, reading) => s + reading.precision, 0) / goodReadings.length,
    elevation: withElevation.length
      ? weightedMean(
          (reading) => reading.elevation!,
          (reading) => reading.elevationPrecision!,
          withElevation
        )
      : null,
    elevationPrecision: withElevation.length
      ? withElevation.reduce((s, reading) => s + reading.elevationPrecision!, 0) /
        withElevation.length
      : null,
  }
}

/** Meters east (x) and north (y) from the first point, on the WGS 84 ellipsoid. */
export function toPlane(outline: Outline): PlanePoint[] {
  if (outline.length === 0) return []
  const [lat0, lon0] = outline[0]
  const f = lat0 * RAD
  const perLat = 111_132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f)
  const perLon = 111_412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + 0.118 * Math.cos(5 * f)
  return outline.map(([lat, lon]) => ({ x: (lon - lon0) * perLon, y: (lat - lat0) * perLat }))
}

const planeDistance = (a: PlanePoint, b: PlanePoint) => Math.hypot(a.x - b.x, a.y - b.y)

export function distance(a: [number, number], b: [number, number]): number {
  const [p, q] = toPlane([a, b])
  return planeDistance(p, q)
}

/** Horizontal area in m², like the land registry: on a slope, the walked surface is larger. */
export function measure(outline: Outline): { area: number, perimeter: number } {
  const p = toPlane(outline)
  let doubled = 0
  let perimeter = 0
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]
    doubled += a.x * b.y - b.x * a.y
    perimeter += planeDistance(a, b)
  })
  return { area: Math.abs(doubled) / 2, perimeter }
}

/**
 * How much the area may be off (0.05 = 5%). The error of each corner moves the area in proportion to
 * the distance between its two neighbors. The phone reports the radius that holds 68% of the readings,
 * which equals 1.51 standard deviations per axis.
 */
export function areaMargin(outline: Outline, precisions: number[]): number {
  const p = toPlane(outline)
  const variance = p.reduce((s, _, i) => {
    const neighbors = planeDistance(p[(i + 1) % p.length], p[(i + p.length - 1) % p.length])
    return s + ((precisions[i] / 1.51) * neighbors) ** 2 / 4
  }, 0)
  return Math.sqrt(variance) / measure(outline).area
}

/** The edges cross when the corners were not marked in order, and the area would be wrong. */
export function crossesItself(outline: Outline): boolean {
  const p = toPlane(outline)
  const n = p.length
  const turn = (a: PlanePoint, b: PlanePoint, c: PlanePoint) =>
    Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
  for (const i of p.keys()) {
    for (const j of p.keys()) {
      if (j < i + 2 || (i === 0 && j === n - 1)) continue // same or neighboring edges
      const [a, b, c, d] = [p[i], p[i + 1], p[j], p[(j + 1) % n]]
      if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return true
    }
  }
  return false
}

export function center(outline: Outline): { lat: number, lon: number } {
  const sum = outline.reduce(([a, b], [lat, lon]) => [a + lat, b + lon], [0, 0])
  return { lat: sum[0] / outline.length, lon: sum[1] / outline.length }
}

/** Without more digits than the GPS can guarantee. */
export function readableArea(m2: number): { area: number, unit: 'ha' | 'm²' } {
  if (m2 >= 10_000) return { area: Math.round(m2 / 100) / 100, unit: 'ha' }
  return { area: m2 >= 1000 ? Math.round(m2 / 10) * 10 : Math.round(m2), unit: 'm²' }
}

/** The text may come from a tampered backup: if it is not a valid outline, ignore it. */
export function parseOutline(text: string | null): Outline | null {
  try {
    const c: unknown = JSON.parse(text ?? 'null')
    const valid =
      Array.isArray(c) &&
      c.length >= 3 &&
      c.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n)))
    return valid ? (c as Outline) : null
  } catch {
    return null
  }
}
