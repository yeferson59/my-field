import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as repo from '../src/db/repository.ts'
import { migrate, MIGRATIONS } from '../src/db/schema.ts'
import {
  areaMargin,
  average,
  center,
  crossesItself,
  distance,
  measure,
  parseOutline,
  readableArea,
  toReading,
  type Outline,
  type Reading,
} from '../src/lib/land.ts'
import { openTestDb } from './db.ts'

const LAT = 5
const LON = -75.6
/** Real distances on the ellipsoid: at 5° latitude, 1° is 110,576 m north and 110,900 m east. */
const fromMeters = (x: number, y: number): [number, number] => [LAT + y / 110_575.8, LON + x / 110_899.6]
const rectangle = (a: number, b: number): Outline => [fromMeters(0, 0), fromMeters(a, 0), fromMeters(a, b), fromMeters(0, b)]
const assertClose = (real: number, expected: number, error: number) =>
  assert.ok(Math.abs(real - expected) <= expected * error, `${real} no está cerca de ${expected}`)

test('measures area and perimeter in any direction and shape', () => {
  const r = measure(rectangle(120, 80))
  assertClose(r.area, 9600, 0.001)
  assertClose(r.perimeter, 400, 0.001)
  assertClose(measure(rectangle(120, 80).reverse()).area, 9600, 0.001)
  // L shape: 100 × 100 minus a quarter.
  const lShape: Outline = [
    [0, 0],
    [100, 0],
    [100, 50],
    [50, 50],
    [50, 100],
    [0, 100],
  ].map(([x, y]) => fromMeters(x, y))
  assertClose(measure(lShape).area, 7500, 0.001)
  assertClose(distance(fromMeters(0, 0), fromMeters(30, 40)), 50, 0.001)
  assertClose(center(rectangle(100, 100)).lat, fromMeters(50, 50)[0], 1e-9)
})

test('detects corners out of order', () => {
  const [a, b, c, d] = rectangle(100, 60)
  assert.equal(crossesItself([a, b, c, d]), false)
  assert.equal(crossesItself([a, c, b, d]), true)
  assert.equal(crossesItself([a, b, c]), false)
})

test('the margin shown matches the real GPS error', () => {
  // Fixed generator so the test always gives the same result.
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random())
  for (const [a, b] of [
    [100, 100],
    [50, 50],
    [40, 25],
  ]) {
    const margin = areaMargin(rectangle(a, b), [5, 5, 5, 5])
    const deviation = 5 / 1.51
    const errors = Array.from({ length: 4000 }, () => {
      const measured = [
        [0, 0],
        [a, 0],
        [a, b],
        [0, b],
      ].map(([x, y]) => fromMeters(x + normal() * deviation, y + normal() * deviation))
      return measure(measured).area / (a * b) - 1
    })
    assertClose(Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / errors.length), margin, 0.08)
  }
  assert.ok(areaMargin(rectangle(100, 100), [5, 5, 5, 5]) < 0.05)
})

const reading = (changes: Partial<Reading>): Reading => ({
  lat: LAT,
  lon: LON,
  precision: 5,
  elevation: null,
  elevationPrecision: null,
  ...changes,
})

test('averages the good readings and discards the bad ones', () => {
  const r = average([
    reading({ lat: 9, precision: 60 }), // the first one is very bad
    reading({ lat: 5.0001, elevation: 1500, elevationPrecision: 8 }),
    reading({ lat: 4.9999, elevation: 1510, elevationPrecision: 8 }),
  ])!
  assert.ok(Math.abs(r.lat - 5) < 1e-9)
  assert.equal(Math.round(r.elevation!), 1505)
  assert.equal(r.precision, 5)
  assert.equal(average([]), null)
  const c = { latitude: 5, longitude: -75, accuracy: 4, altitude: 0, altitudeAccuracy: null }
  assert.equal(toReading({ coords: c }).elevation, null) // Android without an altitude is not sea level
  assert.equal(toReading({ coords: { ...c, altitude: 1800, altitudeAccuracy: 6 } }).elevation, 1800)
})

test('shows the area without digits the GPS cannot guarantee', () => {
  assert.deepEqual(readableArea(15_432), { area: 1.54, unit: 'ha' })
  assert.deepEqual(readableArea(2534), { area: 2530, unit: 'm²' })
  assert.deepEqual(readableArea(312.4), { area: 312, unit: 'm²' })
})

test('a phone with an older version keeps its plots and saves the measurement', async () => {
  const db = openTestDb()
  await migrate(db, 2)
  await db.runAsync("INSERT INTO lotes (id, nombre, area, creado_en, actualizado_en) VALUES ('v', 'Viejo', 2, 'a', 'a')")
  await migrate(db, MIGRATIONS.length)
  const old = (await repo.getPlot(db, 'v'))!
  assert.deepEqual([old.name, old.area, old.elevation, old.outline], ['Viejo', 2, null, null])
  const outline = rectangle(100, 50)
  await repo.savePlot(db, { ...old, elevation: 1540, region: 'andean', outline: JSON.stringify(outline) })
  const updated = (await repo.getPlot(db, 'v'))!
  assert.deepEqual(parseOutline(updated.outline), outline)
  assert.deepEqual([updated.elevation, updated.region], [1540, 'andean'])
  for (const bad of [null, '', '{"a":1}', '[[1,2]]', '[[1,2],[3,null],[5,6]]', '[[1,2],["x",4],[5,6]]']) {
    assert.equal(parseOutline(bad), null)
  }
})
