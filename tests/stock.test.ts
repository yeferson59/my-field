import assert from 'node:assert/strict'
import { test } from 'node:test'

import { mergeBackup, readBackup } from '../src/db/backup.ts'
import * as repo from '../src/db/repository.ts'
import { migrate, prepareDatabase } from '../src/db/schema.ts'
import { summarizeAccounts, sumDebts } from '../src/lib/accounts.ts'
import { SUPPLY_TYPES, supplyUnits } from '../src/lib/catalog.ts'
import { allocateCosts } from '../src/lib/stock.ts'
import { openTestDb } from './db.ts'

const urea = { id: 'u', name: 'Urea', type: 'fertilizer', unit: 'kg' }
const purchase = (id: string, extra = {}) => ({
  id, supply_id: 'u', kind: 'purchase' as 'purchase' | 'loss', date: '2026-01-10', quantity: 100, cost: 200000, owed: null as number | null, due_on: null as string | null, detail: null as string | null, ...extra,
})
const loss = (id: string, quantity: number, extra = {}) => purchase(id, { kind: 'loss', date: '2026-03-01', quantity, cost: 0, ...extra })
const use = (id: string, quantity: number | null, extra = {}) => ({
  id, planting_id: 's1', type: 'fertilizer', date: '2026-02-01', detail: 'Urea' as string | null, quantity, unit: 'kg', cost: null as number | null, owed: null, due_on: null, supply_id: 'u' as string | null, supply_cost: null, waiting_days: null, notes: null, ...extra,
})

async function createDb() {
  const db = openTestDb()
  await prepareDatabase(db)
  await repo.savePlot(db, {
    id: 'l1', name: 'La loma', area: 1, area_unit: 'ha', lat: null, lon: null, elevation: null, outline: null, region: null, notes: null,
  })
  for (const id of ['s1', 's2']) {
    await repo.savePlanting(db, {
      id, plot_id: 'l1', crop: 'Maíz', variety: null, planted_on: '2026-01-01', ended_on: null, days_to_harvest: 120, planned: 0, notes: null,
    })
  }
  await repo.saveStockEntry(db, purchase('c1'), urea)
  return db
}
const costOf = async (db: any, id: string) => (await repo.getActivity(db, id))?.activity.cost
const stockOf = async (db: any) => {
  const supply = (await repo.getSupply(db, 'u'))!
  return [supply.stock, supply.value]
}

test('takes from the oldest purchase first, without losing a peso', () => {
  const purchases = [{ quantity: 100, cost: 200000 }, { quantity: 100, cost: 300000 }]
  assert.deepEqual(allocateCosts(purchases, [60, 60, 80]), [120000, 140000, 240000])
  // Thirds do not divide evenly, but all of them together cost what was paid.
  const thirds = allocateCosts([{ quantity: 1, cost: 100 }], [1 / 3, 1 / 3, 1 / 3])
  assert.deepEqual(thirds, [33, 34, 33])
  assert.deepEqual(allocateCosts([{ quantity: 0.3, cost: 1000 }], [0.1, 0.2]), [333, 667])
  assert.deepEqual(allocateCosts([{ quantity: 10, cost: 0 }], [4]), [0])
  // More than was bought, for example after joining two backups: the last known price.
  assert.deepEqual(allocateCosts(purchases, [210]), [530000])
  assert.deepEqual(allocateCosts([], [5]), [0])
})

test('buying is not spending until it is used or lost, and every peso counts once', async () => {
  const db = await createDb()
  const year = async () => summarizeAccounts(await repo.listTransactions(db), '2026')
  assert.equal((await year()).spent, 0)
  assert.deepEqual(await stockOf(db), [100, 200000])

  await repo.saveStockEntry(db, purchase('c2', { date: '2026-01-20', cost: 300000 }))
  await repo.saveActivity(db, use('a1', 60, { cost: 50000 }), []) // plus labor
  await repo.saveActivity(db, use('a2', 60, { planting_id: 's2', date: '2026-02-02' }), [])
  await repo.saveStockEntry(db, loss('p1', 10))
  assert.deepEqual([await costOf(db, 'a1'), await costOf(db, 'a2')], [170000, 140000])
  assert.equal((await repo.getStockEntry(db, 'p1'))!.cost, 30000)
  assert.deepEqual(await stockOf(db), [70, 210000])

  const { spent, farm, expenses } = await year()
  assert.deepEqual([spent, farm], [340000, 30000])
  assert.deepEqual(expenses, [{ type: 'fertilizer', value: 310000 }, { type: 'lost', value: 30000 }])
  // Bought = used + lost + what is left. The labor was not bought.
  assert.equal(spent - 50000 + 210000, 500000)
  assert.equal((await repo.getPlanting(db, 's1'))!.total_cost, 170000)
})

test('corrections recalculate what was used, and keep the other costs', async () => {
  const db = await createDb()
  await repo.saveActivity(db, use('a1', 50, { cost: 20000 }), [])
  await repo.saveStockEntry(db, purchase('c1', { cost: 400000 })) // it had cost twice as much
  assert.equal(await costOf(db, 'a1'), 220000)

  const { activity } = (await repo.getActivity(db, 'a1'))!
  const other = activity.cost! - activity.supply_cost!
  await repo.saveActivity(db, { ...activity, cost: other, supply_cost: null }, []) // saved as it was
  assert.equal(await costOf(db, 'a1'), 220000)
  await repo.saveActivity(db, { ...activity, cost: other, supply_cost: null, quantity: 25 }, [])
  assert.equal(await costOf(db, 'a1'), 120000)
  assert.deepEqual(await stockOf(db), [75, 300000])

  // It did not come from the store after all.
  await repo.saveActivity(db, use('a1', 25, { supply_id: null, cost: 70000 }), [])
  assert.equal(await costOf(db, 'a1'), 70000)
  assert.deepEqual(await stockOf(db), [100, 400000])

  await repo.saveActivity(db, use('a2', 10), [])
  await repo.deleteActivity(db, 'a2')
  assert.deepEqual(await stockOf(db), [100, 400000])
  await repo.saveActivity(db, use('a3', 40, { planting_id: 's2' }), [])
  await repo.deletePlanting(db, 's2')
  assert.deepEqual(await stockOf(db), [100, 400000])
})

test('nothing is saved when there is not enough', async () => {
  const db = await createDb()
  await repo.saveActivity(db, use('a1', 80), [])
  await assert.rejects(repo.saveActivity(db, use('a2', 30), []), /faltarían 10 kg de Urea/)
  assert.equal(await repo.getActivity(db, 'a2'), null)
  await assert.rejects(repo.saveActivity(db, use('a1', 101), []), /faltarían 1 kg/)
  await assert.rejects(repo.saveStockEntry(db, loss('p1', 21)), /faltarían 1 kg/)
  await assert.rejects(repo.saveStockEntry(db, purchase('c1', { quantity: 70 })), /faltarían 10 kg/)
  await assert.rejects(repo.deleteStockEntry(db, { id: 'c1', supply_id: 'u' }), /faltarían 80 kg/)
  assert.deepEqual([await costOf(db, 'a1'), ...(await stockOf(db))], [160000, 20, 40000])

  await repo.saveActivity(db, use('a2', 20), []) // exactly what was left
  assert.deepEqual(await stockOf(db), [0, 0])
  // Decimals that a computer cannot represent exactly do not block the last bit.
  await repo.saveStockEntry(db, purchase('c2', { quantity: 0.3, cost: 900 }))
  await repo.saveActivity(db, use('a3', 0.1), [])
  await repo.saveActivity(db, use('a4', 0.2), [])
  assert.deepEqual(await stockOf(db), [0, 0])
})

test('a purchase on credit is a debt, without counting as spent', async () => {
  const db = await createDb()
  await repo.saveStockEntry(db, purchase('c2', { owed: 80000, detail: 'Almacén El Surco' }))
  const debts = await repo.listDebts(db)
  assert.deepEqual(debts.map((d) => [d.kind, d.id, d.owed, d.type, d.detail]), [
    ['purchase', 'c2', 80000, 'fertilizer', 'Urea, Almacén El Surco'],
  ])
  assert.deepEqual(sumDebts(debts), { toCollect: 0, toPay: 80000 })
  await repo.settleDebt(db, debts[0])
  assert.deepEqual(await repo.listDebts(db), [])
  assert.deepEqual(await stockOf(db), [200, 400000])
})

test('deleting a supply keeps what each planting cost', async () => {
  const db = await createDb()
  await repo.saveActivity(db, use('a1', 50, { cost: 20000 }), [])
  await repo.deleteSupply(db, 'u')
  assert.deepEqual(await repo.listSupplies(db), [])
  const { activity } = (await repo.getActivity(db, 'a1'))!
  assert.deepEqual([activity.cost, activity.supply_id, activity.supply_cost], [120000, null, null])
})

test('movements, newest first, and what ran out goes last', async () => {
  const db = await createDb()
  await repo.saveActivity(db, use('a1', 100), [])
  await repo.saveStockEntry(db, purchase('m1', { supply_id: 'm' }), { ...urea, id: 'm', name: 'Zinc' })
  assert.deepEqual((await repo.listSupplies(db)).map((s) => [s.name, s.stock]), [['Zinc', 100], ['Urea', 0]])
  assert.deepEqual(
    (await repo.listMovements(db, 'u')).map((m) => [m.kind, m.id, m.quantity, m.cost, m.plot_name]),
    [['use', 'a1', 100, 200000, 'La loma'], ['purchase', 'c1', 100, 200000, null]]
  )
})

test('the store travels in the backup, and older data has none', async () => {
  const db = await createDb()
  const old = JSON.parse(JSON.stringify(await readBackup(db)))
  await repo.saveActivity(db, use('a1', 50), [])
  const full = JSON.parse(JSON.stringify(await readBackup(db)))
  const other = openTestDb()
  await prepareDatabase(other)
  await mergeBackup(other, openTestDb(), full)
  assert.deepEqual([await costOf(other, 'a1'), ...(await stockOf(other))], [100000, 50, 100000])

  // The price was corrected on this phone after the use was recorded on the other one.
  const third = openTestDb()
  await prepareDatabase(third)
  await mergeBackup(third, openTestDb(), old)
  await new Promise((resolve) => setTimeout(resolve, 5))
  await repo.saveStockEntry(third, purchase('c1', { cost: 400000 }))
  await mergeBackup(third, openTestDb(), full)
  assert.deepEqual([await costOf(third, 'a1'), ...(await stockOf(third))], [200000, 50, 200000])

  const before = openTestDb()
  await migrate(before, 9)
  const t = '2026-01-01T00:00:00.000Z'
  await before.execAsync(`
    INSERT INTO plots (id, name, created_at, updated_at) VALUES ('l1', 'La loma', '${t}', '${t}');
    INSERT INTO plantings (id, plot_id, crop, planted_on, created_at, updated_at) VALUES ('s1', 'l1', 'Maíz', '2026-01-01', '${t}', '${t}');
    INSERT INTO activities (id, planting_id, type, date, cost, created_at, updated_at) VALUES ('a1', 's1', 'fertilizer', '2026-01-02', 5000, '${t}', '${t}');`)
  await prepareDatabase(before)
  const { activity } = (await repo.getActivity(before, 'a1'))!
  assert.deepEqual([activity.cost, activity.supply_id, activity.supply_cost], [5000, null, null])
})

test('every kind of supply can be measured', () => {
  for (const { id } of SUPPLY_TYPES) {
    const units = supplyUnits(id)
    assert.ok(units.length > 0)
    assert.ok(!units.includes('jornales') && !units.includes('horas'))
  }
})
