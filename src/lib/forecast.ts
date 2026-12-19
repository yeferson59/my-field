/*
 * Rain for the next 7 days, from Open-Meteo.com (CC BY 4.0 data, free for non-commercial use).
 * Its temperature is not used: in several Colombian cities it was up to 4 °C above normal, which could
 * hide a frost.
 */
const DAY_PARTS = ['la madrugada', 'la mañana', 'la tarde', 'la noche'] as const

export type ForecastDay = {
  date: string
  mm: number
  /** 0 to 100. In the mountains it is usually high even when it barely rains. */
  probability: number | null
  /** Part of the day when most of it falls, if there is a clear one. */
  when: (typeof DAY_PARTS)[number] | null
}

export type Forecast = { saved: string, days: ForecastDay[] }

/** The zone, about 10 km wide, and not the exact point: nothing else leaves the phone. */
export function zoneOf(lat: number, lon: number): string {
  return `${lat.toFixed(1)},${lon.toFixed(1)}`
}

export function parseResponse(raw: unknown): ForecastDay[] {
  const r = raw as {
    daily?: { time?: string[], precipitation_probability_max?: (number | null)[] }
    hourly?: { time?: string[], precipitation?: (number | null)[] }
  } | null
  const dates = r?.daily?.time
  const hours = r?.hourly?.time
  const rain = r?.hourly?.precipitation
  if (!Array.isArray(dates) || !Array.isArray(hours) || !Array.isArray(rain)) {
    throw new Error('El pronóstico llegó incompleto.')
  }
  return dates.map((date, i) => {
    const byDayPart = [0, 0, 0, 0]
    hours.forEach((hour, h) => {
      // Hours already come in local time: "2026-12-18T13:00".
      if (hour.startsWith(date))
        byDayPart[Math.floor(Number(hour.slice(11, 13)) / 6)] += rain[h] ?? 0
    })
    const total = byDayPart.reduce((s, mm) => s + mm, 0)
    const main = byDayPart.indexOf(Math.max(...byDayPart))
    return {
      date,
      mm: Math.round(total * 10) / 10,
      probability: r?.daily?.precipitation_probability_max?.[i] ?? null,
      when: total >= 1 && byDayPart[main] >= total * 0.6 ? DAY_PARTS[main] : null,
    }
  })
}

/** `no-signal`: no internet, or too weak. `service-error`: it replied, but with an error. */
export async function downloadForecast(
  lat: number,
  lon: number
): Promise<ForecastDay[] | 'no-signal' | 'service-error'> {
  const [zoneLat, zoneLon] = zoneOf(lat, lon).split(',')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)
  try {
    const response = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${zoneLat}&longitude=${zoneLon}` +
        '&daily=precipitation_probability_max&hourly=precipitation&timezone=auto&forecast_days=7',
      { signal: controller.signal }
    )
    if (!response.ok) return 'service-error'
    const text = await response.text()
    try {
      return parseResponse(JSON.parse(text))
    } catch {
      return 'service-error' // for example, the login page of a public wifi
    }
  } catch {
    return 'no-signal'
  } finally {
    clearTimeout(timeout)
  }
}

/** "Lluvia, unos 12 mm, sobre todo en la tarde" */
export function describeRain({ mm, probability, when }: ForecastDay): string {
  if (mm < 1) return (probability ?? 0) >= 60 ? 'Puede lloviznar' : 'Casi sin lluvia'
  const intensity = mm >= 20 ? 'Lluvia fuerte' : mm >= 5 ? 'Lluvia' : 'Lluvia ligera'
  return `${intensity}, unos ${Math.round(mm)}\u00a0mm${when ? `, sobre todo en ${when}` : ''}`
}
