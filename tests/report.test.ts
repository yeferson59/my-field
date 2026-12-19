import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as repo from '../src/db/repository.ts'
import { prepareDatabase } from '../src/db/schema.ts'
import { readReport, reportHtml } from '../src/lib/report.ts'
import { openTestDb } from './db.ts'

const today = '2026-12-18'
const plot = (id: string, name: string, area: number | null = 1) => ({
  id, name, area, area_unit: 'ha' as const, lat: null, lon: null, elevation: null, outline: null, region: null, notes: null,
})
const planting = (id: string, crop: string, extra = {}) => ({
  id, plot_id: 'l1', crop, variety: null as string | null, planted_on: '2026-01-10', ended_on: null, days_to_harvest: 120, planned: 0 as 0 | 1, notes: null, ...extra,
})
const activity = (id: string, planting_id: string, cost: number | null, extra = {}) => ({
  id, planting_id, type: 'fertilizer', date: '2026-02-01', detail: null as string | null, quantity: null as number | null, unit: null as string | null, cost, owed: null, due_on: null, supply_id: null, supply_cost: null, waiting_days: null, notes: null, ...extra,
})
const sale = (id: string, planting_id: string, value: number, extra = {}) => ({
  id, planting_id, date: '2026-06-01', quantity: null, unit: null, value, owed: null as number | null, due_on: null as string | null, buyer: null as string | null, notes: null, ...extra,
})

async function createDb() {
  const db = openTestDb()
  await prepareDatabase(db)
  await repo.savePlot(db, plot('l1', 'La loma'))
  await repo.savePlot(db, plot('l2', 'El bajo', 0.5))
  await repo.savePlanting(db, planting('m1', 'Maíz', { variety: 'Pamplonita' }))
  await repo.savePlanting(db, planting('m2', 'maiz', { plot_id: 'l2', planted_on: '2025-03-01' }))
  await repo.savePlanting(db, planting('f1', 'Fríjol', { plot_id: 'l2', planned: 1 }))
  await repo.savePlanting(db, planting('n1', 'Yuca')) // nothing happened yet
  await repo.saveActivity(db, activity('a1', 'm1', 800000), [])
  await repo.saveActivity(db, activity('a2', 'm1', null, { type: 'harvest', quantity: 30, unit: 'bultos' }), [])
  await repo.saveActivity(db, activity('a3', 'm2', 300000, { date: '2025-04-01' }), [])
  await repo.saveActivity(db, activity('a4', 'm2', 100000), [])
  await repo.saveActivity(db, activity('a5', 'f1', 150000, { type: 'land' }), [])
  await repo.saveSale(db, sale('v1', 'm1', 2000000, { buyer: 'Don Luis', owed: 500000, due_on: '2026-12-01' }))
  await repo.saveSale(db, sale('v2', 'm2', 250000, { date: '2025-08-01' }))
  await repo.saveExpense(db, { id: 'g1', type: 'tools', date: '2026-03-01', detail: null, cost: 90000, owed: 40000, due_on: null, notes: null })
  return db
}
const read = (db: any, year: string | null, owner = '') => readReport(db, { year, owner, today })
/** The text of each cell, by row, as whoever receives the document reads it. */
const rowsOf = (html: string) =>
  [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map(([, cells]) =>
    [...cells.matchAll(/<t[dh]>(.*?)<\/t[dh]>/gs)].map(([, cell]) =>
      cell.replace(/<(small|br)>/g, ' | ').replace(/<[^>]+>/g, '').replaceAll('\u00a0', ' ')
    )
  )

test('each year only has its own, and the tables add up to the total', async () => {
  const db = await createDb()
  for (const year of ['2025', '2026', null]) {
    const { results, summary } = await read(db, year)
    const sum = (key: 'sold' | 'spent') => results.reduce((total, result) => total + result[key], 0)
    assert.equal(sum('sold'), summary.sold)
    assert.equal(sum('spent') + summary.farm, summary.spent)
    assert.equal(summary.expenses.reduce((total, { value }) => total + value, 0), summary.spent)
  }
  const ids = async (year: string | null) => (await read(db, year)).results.map((r) => [r.id, r.sold, r.spent])
  assert.deepEqual(await ids('2025'), [['m2', 250000, 300000]])
  assert.deepEqual(await ids('2026'), [['m2', 0, 100000], ['f1', 0, 150000], ['m1', 2000000, 800000]])
  assert.deepEqual((await read(db, '2025')).harvested, [])
  assert.equal((await read(db, '2026')).harvested.length, 1)
  assert.deepEqual([(await read(db, '2026')).period, (await read(db, null)).period], ['Año 2026', 'De 2025 a 2026'])
})

test('the document says what the app knows', async () => {
  const db = await createDb()
  const html = reportHtml(await read(db, '2026', '  Finca La Esperanza '))
  assert.deepEqual(rowsOf(html), [
    ['Vendido', '$ 2.000.000'],
    ['Gastado en siembras', '$ 1.050.000'],
    ['Gastos de la finca', '$ 90.000'],
    ['Ganancia', '$ 860.000'],
    ['Siembra', 'Cosecha', 'Vendido', 'Gastado', 'Ganancia'],
    ['Fríjol | El bajo, por sembrar', '', '$ 0', '$ 150.000', '−$ 150.000'],
    ['maiz | El bajo, 1 mar 2025', '', '$ 0', '$ 100.000', '−$ 100.000'],
    ['Maíz Pamplonita | La loma, 10 ene 2026', '30 bultos', '$ 2.000.000', '$ 800.000', '$ 1.200.000'],
    ['Total maíz', '', '$ 2.000.000', '$ 900.000', '$ 1.100.000'],
    ['Total', '', '$ 2.000.000', '$ 1.050.000', '$ 950.000'],
    ['Abono', '$ 900.000'],
    ['Preparar terreno', '$ 150.000'],
    ['Herramientas', '$ 90.000'],
    ['Total', '$ 1.140.000'],
    ['Detalle', 'Desde', 'Para cuándo', 'Falta'],
    ['Don Luis', '1 jun 2026', '1 dic 2026 | Vencido', '$ 500.000'],
    ['Total', '', '', '$ 500.000'],
    ['Detalle', 'Desde', 'Para cuándo', 'Falta'],
    ['Herramientas', '1 mar 2026', 'Sin fecha', '$ 40.000'],
    ['Total', '', '', '$ 40.000'],
  ])
  assert.match(html, /<h1>Finca La Esperanza<\/h1>/)
  assert.match(html, /Año 2026\. 2 lotes, 1,5 hectáreas\./)
  assert.match(html, /Por cobrar al 18 de diciembre de 2026/)
  assert.match(html, /No están certificadas\. Documento creado el 18 de diciembre de 2026\./)
  assert.doesNotMatch(html, /undefined|NaN|null|En la bodega/)

  const loss = reportHtml(await read(db, '2025'))
  assert.deepEqual(rowsOf(loss)[2], ['Pérdida', '−$ 50.000'])
  // Nothing was harvested that year, so there is no column for it.
  assert.deepEqual(rowsOf(loss)[3], ['Siembra', 'Vendido', 'Gastado', 'Ganancia'])
  assert.deepEqual(rowsOf(loss)[5], ['Total', '$ 250.000', '$ 300.000', '−$ 50.000'])
  assert.match(loss, /<h1>Cuentas de la finca<\/h1>/)
})

test('the store is shown apart, and an unmeasured plot hides the area', async () => {
  const db = await createDb()
  await repo.savePlot(db, plot('l3', 'La vega', null))
  await repo.saveStockEntry(
    db,
    { id: 'c1', supply_id: 'u', kind: 'purchase', date: '2026-07-01', quantity: 100, cost: 200000, owed: null, due_on: null, detail: null },
    { id: 'u', name: 'Urea', type: 'fertilizer', unit: 'kg' }
  )
  const report = await read(db, '2026')
  assert.deepEqual([report.stored, report.summary.spent, report.hectares], [200000, 1140000, null])
  const html = reportHtml(report)
  assert.match(html, /sin usar: <b>\$\u00a0200\.000<\/b>\. No están contados como gasto/)
  assert.match(html, /Año 2026\. 3 lotes\./)
})

test('what the person writes cannot break the document', async () => {
  const db = await createDb()
  const bad = '<script>alert("x")</script> & \'co\''
  await repo.savePlot(db, plot('l1', bad))
  await repo.savePlanting(db, planting('m1', bad, { variety: bad }))
  await repo.saveSale(db, sale('v1', 'm1', 1000, { buyer: bad, owed: 500 }))
  const html = reportHtml(await read(db, null, bad))
  assert.doesNotMatch(html, /<script|"x"/)
  assert.ok(html.split('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;co&#39;').length > 5)
})
