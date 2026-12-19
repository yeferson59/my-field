import assert from 'node:assert/strict'
import { test } from 'node:test'

import { mergeBackup, readBackup } from '../src/db/backup.ts'
import * as repo from '../src/db/repository.ts'
import { migrate, MIGRATIONS, prepareDatabase } from '../src/db/schema.ts'
import { compareHarvests, summarizeAccounts } from '../src/lib/accounts.ts'
import {
  describeBreakEven,
  estimate,
  estimateSummary,
  groupBudget,
  lastPrice,
  ownYield,
} from '../src/lib/budget.ts'
import { ACTIVITY_TYPES, budgetUnits, singularUnit } from '../src/lib/catalog.ts'
import { NBSP } from '../src/lib/format.ts'
import { isGrowing, planDate, plansOf } from '../src/lib/planting.ts'
import { openTestDb } from './db.ts'

const plot = {
  id: 'l1',
  name: 'La loma',
  area: 1.5,
  area_unit: 'ha' as const,
  lat: null,
  lon: null,
  elevation: null,
  outline: null,
  region: null,
  notes: null,
}
const plan = {
  id: 'p1',
  plot_id: 'l1',
  crop: 'Maíz',
  variety: null,
  planted_on: '2027-03-01',
  ended_on: null,
  days_to_harvest: 120,
  planned: 1 as const,
  notes: null,
}
const item = {
  id: 'i1',
  planting_id: 'p1',
  type: 'fertilizer',
  detail: 'Urea',
  quantity: 5,
  unit: 'bultos',
  price: 100000,
}
const activity = {
  id: 'a1',
  planting_id: 'p1',
  type: 'fertilizer',
  date: '2026-12-01',
  detail: null,
  quantity: null,
  unit: null,
  cost: 120000,
  waiting_days: null, supply_id: null, supply_cost: null, owed: null, due_on: null,
  notes: null,
}
const expected = { expected_quantity: 30, expected_unit: 'bultos', expected_price: 40000 }

async function dbWithPlan() {
  const db = openTestDb()
  await prepareDatabase(db)
  await repo.savePlot(db, plot)
  await repo.savePlanting(db, plan)
  return db
}
const get = async (db: any, id = 'p1') => (await repo.getPlanting(db, id))!
/** Amounts are written with a space that does not break the line. */
const plain = (text: string | null) => text?.replaceAll(NBSP, ' ')

test('a plan does not count as planted', async () => {
  const db = await dbWithPlan()
  await repo.savePlanting(db, { ...plan, id: 'p2', planted_on: '2027-01-15' })
  await repo.savePlanting(db, { ...plan, id: 's1', planted_on: '2026-11-01', planned: 0 })
  await repo.savePlanting(db, { ...plan, id: 's2', planted_on: '2026-01-01', ended_on: '2026-06-01', planned: 0 })
  assert.equal((await repo.listPlots(db))[0].active_plantings, 1)
  const all = await repo.listPlantings(db)
  assert.deepEqual(all.filter(isGrowing).map((planting) => planting.id), ['s1'])
  assert.deepEqual(plansOf(all).map((planting) => planting.id), ['p2', 'p1']) // soonest first
  assert.equal(all.at(-1)!.id, 's2')
})

test('what was spent and planned before planting stays after planting it', async () => {
  const db = await dbWithPlan()
  await repo.saveBudgetItem(db, item)
  await repo.saveExpectedHarvest(db, 'p1', expected)
  await repo.saveActivity(db, activity, [])
  const task = { planting_id: 'p1', type: 'land', every_days: null }
  await repo.saveTask(db, { ...task, id: 't1', title: 'Comprar semilla', date: '2027-02-20', day: null })
  assert.equal((await repo.listTasks(db)).length, 1) // reminders also work before planting

  await repo.savePlanting(db, { ...plan, planned: 0, planted_on: '2027-03-10' }, [
    { ...task, id: 't2', title: 'Abonar', date: '2027-03-30', day: 20 },
  ])
  const planting = await get(db)
  assert.equal(planting.planned, 0)
  assert.equal(planting.planted_on, '2027-03-10')
  assert.deepEqual([planting.total_cost, planting.planned_cost], [120000, 500000])
  // Saving the form must not erase what another screen wrote.
  assert.deepEqual([planting.expected_quantity, planting.expected_price], [30, 40000])
  assert.deepEqual((await repo.listTasks(db)).map((t) => t.date), ['2027-02-20', '2027-03-30'])
  assert.equal(summarizeAccounts(await repo.listTransactions(db), '2026').spent, 120000)
})

test('the budget adds up quantities, totals and edits, without deleted items', async () => {
  const db = await dbWithPlan()
  await repo.saveBudgetItem(db, item)
  await repo.saveBudgetItem(db, { ...item, quantity: 4 }) // editing does not duplicate
  await repo.saveBudgetItem(db, { ...item, id: 'i2', type: 'rent', quantity: null, unit: null, price: 250000 })
  await repo.saveBudgetItem(db, { ...item, id: 'i3' })
  await repo.deleteBudgetItem(db, 'i3')
  assert.equal((await get(db)).planned_cost, 650000)
  assert.deepEqual((await repo.listBudget(db, 'p1')).map((i) => i.id), ['i1', 'i2'])
  assert.equal(await repo.getBudgetItem(db, 'i3'), null)
  await repo.deletePlanting(db, 'p1')
  assert.equal((await repo.listBudget(db, 'p1')).length, 0)
})

test('estimates the profit and what it takes not to lose', async () => {
  const db = await dbWithPlan()
  assert.equal(estimateSummary(await get(db)), 'Sin presupuesto')
  await repo.saveBudgetItem(db, item)
  assert.equal(plain(estimateSummary(await get(db))), 'Vas a gastar $ 500.000')
  assert.equal(estimate(await get(db)).profit, null)

  // With only the quantity it already says the lowest price.
  await repo.saveExpectedHarvest(db, 'p1', { ...expected, expected_price: null })
  assert.equal(plain(describeBreakEven(await get(db))), 'Para no perder, te tienen que pagar cada bulto a $ 16.667 o más.')
  await repo.saveExpectedHarvest(db, 'p1', { ...expected, expected_quantity: null })
  assert.equal(plain(describeBreakEven(await get(db))), 'A ese precio, para no perder tienes que cosechar 13 bultos o más.')

  await repo.saveExpectedHarvest(db, 'p1', expected)
  assert.deepEqual(estimate(await get(db)), {
    income: 1200000,
    planned: 500000,
    extra: 0,
    profit: 700000,
    minPrice: 16667,
    minQuantity: 13,
    perThousand: 1400,
  })
  assert.equal(plain(estimateSummary(await get(db))), 'Ganancia esperada $ 700.000')
  await repo.saveExpectedHarvest(db, 'p1', { ...expected, expected_price: 10000 })
  assert.equal(plain(estimateSummary(await get(db))), 'Pérdida esperada $ 200.000')
})

test('spending more than planned lowers the expected profit, spending less does not raise it', async () => {
  const db = await dbWithPlan()
  await repo.saveExpectedHarvest(db, 'p1', expected)
  await repo.saveActivity(db, activity, []) // without a budget nothing is estimated
  assert.equal(estimate(await get(db)).profit, null)
  await repo.saveBudgetItem(db, item)
  await repo.saveBudgetItem(db, { ...item, id: 'i2', type: 'seed', quantity: null, price: 80000 })
  assert.deepEqual([(await get(db)).planned_cost, (await get(db)).projected_cost], [580000, 580000])

  await repo.saveActivity(db, { ...activity, id: 'a2', cost: 430000 }, []) // fertilizer: 550,000 of 500,000
  await repo.saveActivity(db, { ...activity, id: 'a3', type: 'transport', cost: 30000 }, []) // nobody planned it
  await repo.saveActivity(db, { ...activity, id: 'a4', type: 'transport', cost: 999 }, [])
  await repo.deleteActivity(db, 'a4')
  const { extra, profit } = estimate(await get(db))
  assert.deepEqual([extra, profit], [80000, 1200000 - 660000])
  const groups = groupBudget(await repo.listBudget(db, 'p1'), await repo.listActivities(db, { plantingId: 'p1' }))
  assert.deepEqual(
    groups.map((g) => [g.type, g.planned, g.spent, g.items.length]),
    [
      ['fertilizer', 500000, 550000, 1],
      ['seed', 80000, 0, 1],
      ['transport', 0, 30000, 0],
    ]
  )
  // Each planting only sees its own money.
  await repo.savePlanting(db, { ...plan, id: 'p2' })
  assert.equal((await get(db, 'p2')).projected_cost, 0)
})

test('proposes the own yield and the last price, and a plan does not hide them', async () => {
  const db = await dbWithPlan() // the plan overlaps with the planting that is still in the plot
  await repo.savePlot(db, { ...plot, id: 'l2', name: 'El bajo', area: 5000, area_unit: 'm²' as const })
  const grown = { ...plan, planned: 0 as const }
  const harvest = { ...activity, type: 'harvest', cost: null, unit: 'kg' }
  await repo.savePlanting(db, { ...grown, id: 's1', planted_on: '2026-01-01' })
  await repo.saveActivity(db, { ...harvest, id: 'c1', planting_id: 's1', quantity: 3000 }, []) // 2,000 kg/ha
  await repo.savePlanting(db, { ...grown, id: 's2', plot_id: 'l2', crop: 'maíz amarillo', variety: 'ICA V-305', planted_on: '2026-06-01' })
  await repo.saveActivity(db, { ...harvest, id: 'c2', planting_id: 's2', quantity: 1250 }, []) // 2,500 kg/ha
  const harvests = compareHarvests(await repo.listPlantings(db), await repo.listPlots(db), await repo.listHarvested(db))
  assert.equal(harvests.length, 1)

  // The newest one, scaled to the area of the plot.
  assert.deepEqual(ownYield(harvests, plan, plot), { quantity: 2500, unit: 'kg', plot_name: 'El bajo', here: 3750 })
  // Known to be another variety: it uses the previous one.
  assert.equal(ownYield(harvests, { ...plan, variety: 'Cariaco' }, plot)!.quantity, 2000)
  assert.equal(ownYield(harvests, plan, { ...plot, area: null })!.here, null)
  assert.equal(ownYield(harvests, { ...plan, crop: 'Yuca' }, plot), null)

  const sale = { planting_id: 's1', quantity: 10, unit: 'bultos', buyer: null, owed: null, due_on: null, notes: null }
  await repo.saveSale(db, { ...sale, id: 'v1', date: '2026-05-01', value: 800000 })
  await repo.saveSale(db, { ...sale, id: 'v2', date: '2026-07-01', value: 950000 })
  await repo.saveSale(db, { ...sale, id: 'v3', date: '2026-08-01', value: 1, quantity: null, unit: null })
  const prices = await repo.listPrices(db)
  assert.equal(lastPrice(prices, 'maiz', 'bultos')!.price, 95000)
  assert.equal(lastPrice(prices, 'Maíz', 'kg'), null) // a price per sack says nothing about a kilo
  assert.equal(lastPrice(prices, 'Papa', 'bultos'), null)
})

test('the plan and its budget travel in the backup', async () => {
  const db = await dbWithPlan()
  await repo.saveBudgetItem(db, item)
  await repo.saveExpectedHarvest(db, 'p1', expected)
  const other = openTestDb()
  await prepareDatabase(other)
  await mergeBackup(other, openTestDb(), JSON.parse(JSON.stringify(await readBackup(db))))
  assert.deepEqual((await readBackup(other)).tables, (await readBackup(db)).tables)
  assert.equal(estimate(await get(other)).profit, 700000)
})

test('what was planted before this version is not a plan', async () => {
  const db = openTestDb()
  await migrate(db, 6)
  const t = '2026-01-01T00:00:00.000Z'
  await db.execAsync(`
    INSERT INTO plots (id, name, created_at, updated_at) VALUES ('l1', 'La loma', '${t}', '${t}');
    INSERT INTO plantings (id, plot_id, crop, planted_on, created_at, updated_at) VALUES ('s1', 'l1', 'Maíz', '2026-01-01', '${t}', '${t}');`)
  const backup = { app: 'mi-campo' as const, version: 6, created_at: t, tables: {} as any }
  for (const table of ['plots', 'plantings']) backup.tables[table] = await db.getAllAsync(`SELECT * FROM ${table}`)
  await migrate(db, MIGRATIONS.length)
  assert.ok(isGrowing(await get(db, 's1')))

  const other = openTestDb()
  await prepareDatabase(other)
  await mergeBackup(other, openTestDb(), backup)
  assert.ok(isGrowing(await get(other, 's1')))
})

test('tells when it is time to plant, and names the units', () => {
  const at = (today: string) => planDate(plan, today)
  assert.equal(at('2027-02-27'), 'Para el 1 mar, en 2 días')
  assert.equal(at('2027-03-01'), 'Para hoy')
  assert.equal(at('2027-03-05'), 'Era para el 1 mar')
  assert.deepEqual(
    ['bultos', 'kg', 'L', 'jornales', 'meses', 'viajes'].map(singularUnit),
    ['bulto', 'kg', 'L', 'jornal', 'mes', 'viaje']
  )
  for (const type of ACTIVITY_TYPES) {
    const units = budgetUnits(type)
    assert.equal(new Set(units).size, units.length)
    assert.ok(units.length > 0)
  }
})
