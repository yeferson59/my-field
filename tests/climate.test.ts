import assert from 'node:assert/strict'
import { test } from 'node:test'

import { temperatureAtElevation } from '../src/lib/climate.ts'
import { durationInClimate, ownDuration } from '../src/lib/duration.ts'
import { describeRain, downloadForecast, parseResponse, zoneOf } from '../src/lib/forecast.ts'
import { formatTime, joinList, weekdayDate } from '../src/lib/format.ts'
import { compareWithNormal, measuredByMonth, rainAt, readStations, summarizeRain } from '../src/lib/rain.ts'
import { rateCrop } from '../src/lib/suitability.ts'
import { TEMPLATES } from '../src/lib/templates.ts'

test('estimates the temperature from elevation and region', () => {
  assert.deepEqual(temperatureAtElevation(1500, 'andean'), { mean: 20, max: 25, min: 15 })
  assert.equal(temperatureAtElevation(1000, 'andean')!.mean, 23)
  assert.equal(temperatureAtElevation(2600, 'andean')!.mean, 14) // Bogotá
  assert.deepEqual(temperatureAtElevation(10, 'caribbean'), { mean: 28, max: 33, min: 23 })
  assert.deepEqual(temperatureAtElevation(50, 'pacific'), { mean: 27, max: null, min: null })
  assert.equal(temperatureAtElevation(1500, null), null)
  assert.equal(temperatureAtElevation(5000, 'andean'), null) // outside the study
})

test('reads every IDEAM station', () => {
  const all = readStations()
  assert.ok(all.length > 1500)
  for (const station of all) {
    assert.ok(station.name && station.months.length === 12 && station.months.every((mm) => mm >= 0 && mm < 2000), station.name)
    assert.ok(station.lat > -5 && station.lat < 14 && station.lon > -82 && station.lon < -66, station.name)
  }
})

test('rain comes from the three nearest stations', () => {
  const station = (name: string, lat: number, mm: number) => ({ name, lat, lon: -75, months: Array(12).fill(mm) })
  const list = [station('Lejos', 5.3, 900), station('B', 5.04, 200), station('A', 5.02, 100), station('C', 5.1, 300)]
  const r = rainAt(5, -75, list)!
  assert.deepEqual(
    r.stations.map((e) => e.name),
    ['A', 'B', 'C']
  )
  assert.ok(Math.abs(r.stations[0].km - 2.2) < 0.1)
  assert.ok(r.months[0] > 100 && r.months[0] < 150, `${r.months[0]}`) // the closest one weighs more
  assert.deepEqual(rainAt(5.02, -75, [list[2]])!.months, Array(12).fill(100))
  assert.equal(rainAt(40.4, -3.7), null) // no stations nearby
})

test('when a station is hidden, its neighbors predict it with a reasonable error', () => {
  const all = readStations()
  const errors: number[] = []
  let hits = 0
  for (const real of all.filter((_, i) => i % 5 === 0)) {
    const r = rainAt(
      real.lat,
      real.lon,
      all.filter((station) => station !== real)
    )
    if (!r) continue
    const a = summarizeRain(real.months)
    errors.push(Math.abs(summarizeRain(r.months).total - a.total) / a.total)
    const order = r.months.map((_, month) => month).sort((x, y) => r.months[x] - r.months[y])
    if (a.driest.includes(order[0]) && a.wettest.includes(order[11])) hits++
  }
  errors.sort((x, y) => x - y)
  assert.ok(errors.length > 300)
  assert.ok(errors[Math.floor(errors.length / 2)] < 0.13, 'typical error')
  assert.ok(errors[Math.floor(errors.length * 0.8)] < 0.27, '8 out of 10')
  assert.ok(hits / errors.length > 0.88, 'driest and wettest month')
})

test('summarizes the rain in calendar order', () => {
  const r = summarizeRain([50, 60, 120, 200, 210, 100, 70, 80, 130, 220, 190, 90])
  assert.deepEqual(r, { total: 1520, wettest: [3, 4, 9], driest: [0, 1, 6] })
  assert.equal(joinList(['abril', 'mayo', 'octubre']), 'abril, mayo y octubre')
  assert.equal(joinList(['Chía', 'Ibagué']), 'Chía e Ibagué')
  assert.equal(joinList(['Una']), 'Una')
})

test('rates crops by temperature', () => {
  const at = (crop: string, elevation: number) => rateCrop(crop, temperatureAtElevation(elevation, 'andean')!.mean)!.suitability
  assert.equal(at('Papa', 2600), 'good')
  assert.equal(at('Papa', 1000), 'poor')
  assert.equal(at('Café', 1500), 'good')
  assert.equal(at('Café', 2000), 'fair')
  assert.equal(at('Café', 300), 'poor')
  assert.equal(at('Plátano', 300), 'good')
  assert.equal(at('Plátano', 2600), 'poor')
  assert.equal(at('Yuca', 1200), 'good')
  assert.equal(at('Maíz amarillo', 2600), 'fair')
  assert.match(rateCrop('Maíz', 14)!.note!, /clima frío/)
  assert.equal(rateCrop('Maíz', 25)!.note, null)
  assert.equal(rateCrop('Café', 20)!.prefers, 'de 18 a 22\u00a0°C')
  assert.equal(rateCrop('Plátano', 20)!.prefers, '20\u00a0°C o más')
  assert.equal(rateCrop('Ahuyama', 20), null) // without a source, no opinion
  for (const template of TEMPLATES) assert.ok(rateCrop(template.name, 20), template.name)
})

test('adds up the readings by month over the last twelve', () => {
  const r = measuredByMonth(
    [
      { date: '2026-12-18', mm: 10 },
      { date: '2026-12-01', mm: 2.5 },
      { date: '2026-03-31', mm: 0 },
      { date: '2026-01-01', mm: 7 },
      { date: '2025-12-31', mm: 99 },
      { date: '2026-12-25', mm: 50 },
    ],
    '2026-12-18'
  )
  assert.deepEqual(r, [7, null, 0, null, null, null, null, null, null, null, null, 12.5])
  assert.equal(measuredByMonth([{ date: '2025-12-31', mm: 4 }], '2026-11-30')[11], 4) // from last year
  assert.equal(measuredByMonth([{ date: '2026-03-01', mm: 4 }], '2027-01-31')[2], 4)
  assert.deepEqual(
    [130, 100, 70].map((mm) => compareWithNormal(mm, 100)),
    ['más de lo normal', 'cerca de lo normal', 'menos de lo normal']
  )
})

const hoursOf = (dates: string[]) => dates.flatMap((f) => Array.from({ length: 24 }, (_, h) => `${f}T${String(h).padStart(2, '0')}:00`))
const response = (rain: Record<number, number>) => ({
  daily: { time: ['2026-12-18', '2026-12-19'], precipitation_probability_max: [90, null] },
  hourly: {
    time: hoursOf(['2026-12-18', '2026-12-19']),
    precipitation: Array.from({ length: 48 }, (_, h) => rain[h] ?? (h === 3 ? null : 0)),
  },
})

test('parses the forecast and says how much it rains and when', () => {
  const [today, tomorrow] = parseResponse(response({ 13: 8, 15: 4.04, 20: 1, 30: 0.2 }))
  assert.deepEqual(today, { date: '2026-12-18', mm: 13, probability: 90, when: 'la tarde' })
  assert.deepEqual(tomorrow, { date: '2026-12-19', mm: 0.2, probability: null, when: null })
  assert.equal(describeRain(today), 'Lluvia, unos 13\u00a0mm, sobre todo en la tarde')
  assert.equal(describeRain(tomorrow), 'Casi sin lluvia')
  assert.equal(describeRain({ ...tomorrow, probability: 80 }), 'Puede lloviznar')
  assert.equal(describeRain({ ...today, mm: 2, when: null }), 'Lluvia ligera, unos 2\u00a0mm')
  assert.equal(describeRain({ ...today, mm: 35, when: null }), 'Lluvia fuerte, unos 35\u00a0mm')
  for (const bad of [null, {}, { error: true }, { daily: { time: [] } }]) assert.throws(() => parseResponse(bad))
  assert.equal(weekdayDate('2026-12-19', '2026-12-18'), 'Mañana')
  assert.equal(weekdayDate('2026-12-20', '2026-12-18'), 'Domingo 20')
  assert.deepEqual(
    [
      [0, 5],
      [12, 0],
      [15, 5],
    ].map(([h, m]) => formatTime(new Date(2026, 0, 1, h, m))),
    ['12:05', '12:00', '3:05'].map((t, i) => `${t}\u00a0${i ? 'p.' : 'a.'}\u00a0m.`)
  )
})

test('asking for the forecast only sends the zone, and reports no signal', async () => {
  const original = globalThis.fetch
  const requested: string[] = []
  const respondWith = (f: () => Response | Promise<Response>) => {
    globalThis.fetch = (async (url: string) => {
      requested.push(url)
      return f()
    }) as any
  }
  try {
    respondWith(() => Response.json(response({})))
    assert.equal((await downloadForecast(4.60971, -74.08175)).length, 2)
    assert.match(requested[0], /latitude=4\.6&longitude=-74\.1&/)
    assert.doesNotMatch(requested[0], /4\.60|74\.08/)
    assert.equal(zoneOf(4.60971, -74.08175), '4.6,-74.1')
    respondWith(() => {
      throw new TypeError('Network request failed')
    })
    assert.equal(await downloadForecast(4.6, -74.1), 'no-signal')
    respondWith(() => new Response('<html>Ingresa al wifi</html>'))
    assert.equal(await downloadForecast(4.6, -74.1), 'service-error')
    respondWith(() => new Response('x', { status: 503 }))
    assert.equal(await downloadForecast(4.6, -74.1), 'service-error')
  } finally {
    globalThis.fetch = original
  }
})

test('days to harvest match the Cenicafé coffee table', () => {
  const table = [1438, 1150, 958, 821, 719, 639, 575, 523, 479, 442] // from 14 to 23 °C
  table.forEach((days, i) => {
    const [min, max] = durationInClimate('Café', 14 + i)!.days
    assert.ok(min === max && Math.abs(min - days) <= 3, `${14 + i} °C: ${min} y no ${days}`)
  })
})

test('days to harvest are close to trials not used to compute them', () => {
  const cases: [crop: string, temperature: number, shortest: number, longest: number, trial: string][] = [
    ['Plátano', 21, 470, 480, 'Cayón y otros, 2004, Montenegro (Quindío), 1.310 m'],
    ['Plátano', 25, 330, 360, 'Finagro, 2025, Casanare, 430 m'],
    ['Papa', 11, 150, 165, 'Finagro, ICA Morita, de 2.500 a 3.400 m'],
    ['Maíz', 24, 120, 150, 'HarvestPlus, zonas cálidas y medias'],
    ['Cebolla de bulbo', 13, 130, 130, 'UPTC, 2017, Tunja'],
    ['Tomate', 21, 90, 90, 'FAO y Corpoica, Antioquia'],
  ]
  for (const [crop, temperature, shortest, longest, trial] of cases) {
    const [min, max] = durationInClimate(crop, temperature)!.days
    assert.ok(max >= shortest * 0.85 && min <= longest * 1.15, `${trial}: ${min} to ${max}`)
  }
})

test('no crop is faster when colder, and says when it is outside the studied range', () => {
  for (const { name } of TEMPLATES) {
    for (const t of Array.from({ length: 27 }, (_, i) => i + 5)) {
      const [a, b] = [durationInClimate(name, t)!, durationInClimate(name, t + 1)!]
      assert.ok(a.days[0] >= b.days[0] && a.days[1] >= b.days[1] && a.days[0] <= a.days[1], `${name} at ${t} °C`)
    }
  }
  assert.deepEqual(durationInClimate('Maíz amarillo', 14), {
    days: [300, 300],
    orMore: false,
    source: 'Fenalce, Agrosavia y Universidad de Nariño',
  })
  assert.equal(durationInClimate('Maíz', 12)!.orMore, true)
  assert.deepEqual(durationInClimate('Maíz', 35)!.days, [120, 120])
  assert.equal(durationInClimate('Arracacha', 18), null)
})

test('learns from own harvests of the same crop, variety and plot', () => {
  const c = (planting_id: string, crop: string, days: number, variety: string | null = null, plot_id = 'l1') => ({
    planting_id,
    plot_id,
    crop,
    variety,
    days,
  })
  const lookUp = (harvests: any[], crop: string, variety = '', plots = ['l1']) =>
    ownDuration(harvests, { id: 'nueva', crop, variety }, plots)
  const maizeHarvests = [
    c('a', 'Maíz', 280),
    c('b', 'maiz amarillo', 265),
    c('d', 'Maíz', 230, 'ICA V-305'),
    c('e', 'Maíz', 240, 'Ica v 305'),
  ]

  assert.deepEqual(lookUp(maizeHarvests, 'Maíz'), { days: [280, 280], plots: ['l1'], times: 1 }) // the other one has no variety
  assert.deepEqual(lookUp(maizeHarvests, 'Maíz', 'ICA V-305'), { days: [230, 240], plots: ['l1'], times: 2 })
  assert.deepEqual(lookUp(maizeHarvests, 'Maíz', 'Amarillo')!.days, [265, 265]) // in the name or in its field
  assert.deepEqual(lookUp(maizeHarvests, 'Maíz', 'ICA V-508')!.days, [280, 280]) // another variety does not count
  assert.equal(lookUp([c('d', 'Maíz', 230, 'ICA V-305')], 'Maíz', 'ICA V-508'), null)
  assert.deepEqual(lookUp([c('d', 'Papa criolla', 120)], 'Papa')!.days, [120, 120])
  assert.equal(lookUp([c('d', 'Papa criolla', 120)], 'Papa pastusa'), null)

  assert.equal(lookUp(maizeHarvests, 'Maíz', '', ['l2']), null)
  assert.equal(lookUp(maizeHarvests, 'Papa'), null)
  assert.equal(ownDuration([c('a', 'Maíz', 280)], { id: 'a', crop: 'Maíz', variety: '' }, ['l1']), null) // itself
  assert.deepEqual(lookUp([c('a', 'Arracacha', 330)], 'arracacha ')!.days, [330, 330]) // crops without a template
  assert.equal(lookUp([c('a', 'Arracacha', 330)], ''), null)
  // An old coffee field recorded with today's date teaches nothing.
  assert.equal(lookUp([c('a', 'Café', 30), c('b', 'Café', 4000), c('d', 'Maíz', 0)], 'Café'), null)
})
