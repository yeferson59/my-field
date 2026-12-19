import assert from 'node:assert/strict'
import { test } from 'node:test'

import { mergeBackup, readBackup } from '../src/db/backup.ts'
import * as repo from '../src/db/repository.ts'
import { migrate, prepareDatabase } from '../src/db/schema.ts'
import { debtAction, dueText, parseOwed, summarizeAccounts, sumDebts } from '../src/lib/accounts.ts'
import { budgetFromSpending, comparePlans, previousCosts, type PlanMetric } from '../src/lib/budget.ts'
import { openTestDb } from './db.ts'

const plot = (id: string, name: string, area: number | null) => ({
  id, name, area, area_unit: 'ha' as const, lat: null, lon: null, elevation: null, outline: null, region: null, notes: null,
})
const planting = (id: string, extra = {}) => ({
  id, plot_id: 'l1', crop: 'Maíz', variety: null, planted_on: '2026-01-01', ended_on: null, days_to_harvest: 120, planned: 0 as 0 | 1, notes: null, ...extra,
})
const activity = (id: string, extra = {}) => ({
  id, planting_id: 's1', type: 'fertilizer', date: '2026-02-01', detail: null as string | null, quantity: null, unit: null, cost: 100000 as number | null, owed: null as number | null, due_on: null as string | null, waiting_days: null, supply_id: null, supply_cost: null, notes: null, ...extra,
})
const sale = { id: 'v1', planting_id: 's1', date: '2026-06-01', quantity: null, unit: null, value: 500000, owed: 200000 as number | null, due_on: null as string | null, buyer: 'Don Luis', notes: null }

async function createDb() {
  const db = openTestDb()
  await prepareDatabase(db)
  await repo.savePlot(db, plot('l1', 'La loma', 2))
  await repo.savePlot(db, plot('l2', 'El bajo', 0.5))
  await repo.savePlanting(db, planting('s1'))
  return db
}

test('lists what is owed, oldest first, and settling it changes nothing else', async () => {
  const db = await createDb()
  await repo.saveSale(db, sale)
  await repo.saveSale(db, { ...sale, id: 'v2', owed: null })
  await repo.saveActivity(db, activity('a1', { owed: 40000, detail: 'Urea' }), [])
  await repo.saveActivity(db, activity('a2'), [])
  const expense = { id: 'g1', type: 'tools', date: '2026-03-01', detail: null, cost: 90000, owed: 90000, due_on: null, notes: null }
  await repo.saveExpense(db, expense)
  await repo.saveExpense(db, { ...expense, id: 'g2' })
  await repo.deleteExpense(db, 'g2')

  const debts = await repo.listDebts(db)
  assert.deepEqual(debts.map((d) => [d.kind, d.id, d.owed, d.type, d.detail, d.crop]), [
    ['activity', 'a1', 40000, 'fertilizer', 'Urea', 'Maíz'],
    ['expense', 'g1', 90000, 'tools', null, null],
    ['sale', 'v1', 200000, null, 'Don Luis', 'Maíz'],
  ])
  assert.deepEqual(sumDebts(debts), { toCollect: 200000, toPay: 130000 })

  // The whole value counts from the first day, owed or not.
  const before = summarizeAccounts(await repo.listTransactions(db), null)
  assert.deepEqual([before.sold, before.spent], [1000000, 290000])
  for (const debt of debts) await repo.settleDebt(db, debt)
  assert.deepEqual(await repo.listDebts(db), [])
  assert.deepEqual(summarizeAccounts(await repo.listTransactions(db), null), before)
  assert.equal((await repo.getSale(db, 'v1'))!.value, 500000)
})

test('debts go away with their planting and travel in the backup', async () => {
  const db = await createDb()
  await repo.saveSale(db, sale)
  await repo.saveActivity(db, activity('a1', { owed: 5000 }), [])
  const old = JSON.parse(JSON.stringify(await readBackup(db)))
  const other = openTestDb()
  await prepareDatabase(other)
  await mergeBackup(other, openTestDb(), old)
  assert.deepEqual(await repo.listDebts(other), await repo.listDebts(db))

  // Paid here after the backup was made: restoring it must not bring the debt back.
  await new Promise((resolve) => setTimeout(resolve, 5))
  await repo.settleDebt(db, { kind: 'sale', id: 'v1' })
  await mergeBackup(db, openTestDb(), old)
  assert.deepEqual((await repo.listDebts(db)).map((d) => d.id), ['a1'])
  await repo.deletePlanting(db, 's1')
  assert.deepEqual(await repo.listDebts(db), [])
})

test('what was saved before this version is not owed', async () => {
  const db = openTestDb()
  await migrate(db, 8)
  const t = '2026-01-01T00:00:00.000Z'
  await db.execAsync(`
    INSERT INTO plots (id, name, created_at, updated_at) VALUES ('l1', 'La loma', '${t}', '${t}');
    INSERT INTO plantings (id, plot_id, crop, planted_on, created_at, updated_at) VALUES ('s1', 'l1', 'Maíz', '2026-01-01', '${t}', '${t}');
    INSERT INTO sales (id, planting_id, date, value, created_at, updated_at) VALUES ('v1', 's1', '2026-01-01', 1000, '${t}', '${t}');`)
  await prepareDatabase(db)
  assert.equal((await repo.getSale(db, 'v1'))!.owed, null)
  assert.deepEqual(await repo.listDebts(db), [])
})

test('what has a payment date goes first, and paying it clears the date', async () => {
  const db = await createDb()
  await repo.saveSale(db, sale) // no date, sold in June
  await repo.saveSale(db, { ...sale, id: 'v2', due_on: '2027-01-20' })
  await repo.saveActivity(db, activity('a1', { owed: 5000, due_on: '2027-01-05' }), [])
  await repo.saveExpense(db, { id: 'g1', type: 'tools', date: '2026-07-01', detail: null, cost: 9000, owed: 9000, due_on: '2026-12-01', notes: null })
  await repo.saveStockEntry(
    db,
    { id: 'c1', supply_id: 'u', kind: 'purchase', date: '2026-07-01', quantity: 1, cost: 7000, owed: 7000, due_on: '2027-01-10', detail: null },
    { id: 'u', name: 'Urea', type: 'fertilizer', unit: 'kg' }
  )
  const debts = await repo.listDebts(db)
  assert.deepEqual(debts.map((d) => [d.id, d.due_on]), [
    ['g1', '2026-12-01'], ['a1', '2027-01-05'], ['c1', '2027-01-10'], ['v2', '2027-01-20'], ['v1', null],
  ])
  assert.deepEqual(debts.map(debtAction), [
    'Pagar: Herramientas', 'Pagar: Abono', 'Pagar: Urea', 'Cobrar a Don Luis', 'Cobrar a Don Luis',
  ])
  const other = openTestDb()
  await prepareDatabase(other)
  await mergeBackup(other, openTestDb(), JSON.parse(JSON.stringify(await readBackup(db))))
  assert.deepEqual(await repo.listDebts(other), debts)

  for (const debt of debts) await repo.settleDebt(db, debt)
  assert.equal((await repo.getSale(db, 'v2'))!.due_on, null)
  assert.equal((await repo.getExpense(db, 'g1'))!.due_on, null)
  assert.equal((await repo.getStockEntry(db, 'c1'))!.due_on, null)
  assert.equal((await repo.getActivity(db, 'a1'))!.activity.due_on, null)
})

test('says when it should be paid', () => {
  const say = (due: string | null) => dueText(due, '2026-12-30')
  assert.deepEqual(
    [null, '2026-12-20', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-03'].map(say),
    [null, 'Venció hace 10 días', 'Venció hace 1 día', 'Para hoy', 'Para mañana', 'Para el 3 ene 2027']
  )
})

test('reads what is owed', () => {
  assert.deepEqual(parseOwed('', 100), { owed: null, error: null })
  assert.deepEqual(parseOwed('0', 100), { owed: null, error: null })
  assert.deepEqual(parseOwed('50.000', 50000), { owed: 50000, error: null })
  assert.match(parseOwed('50.001', 50000).error!, /más que el total/)
  assert.match(parseOwed('mitad', 50000).error!, /solo el valor/)
  assert.match(parseOwed('100', null).error!, /más que el total/)
})

test('a budget can start from the last finished planting of that crop', async () => {
  const db = await createDb()
  await repo.saveActivity(db, activity('a1'), [])
  await repo.saveActivity(db, activity('a2', { cost: 50000 }), [])
  await repo.saveActivity(db, activity('a3', { type: 'seed', cost: 30050 }), [])
  await repo.savePlanting(db, planting('p1', { plot_id: 'l2', planned: 1, planted_on: '2027-01-01' }))
  const find = async (id = 'p1') =>
    previousCosts(
      (await repo.getPlanting(db, id))!,
      await repo.listPlantings(db),
      await repo.listPlots(db),
      (await repo.listOwnHarvests(db)).map((harvest) => harvest.planting_id)
    )
  assert.equal(await find(), null) // still growing: its costs are incomplete
  await repo.saveActivity(db, activity('c1', { type: 'harvest', cost: null }), [])
  const found = (await find())!
  assert.deepEqual([found.source.id, found.scale], ['s1', 0.25]) // from 2 ha to 0.5 ha

  const spending = await repo.listActivities(db, { plantingId: 's1' })
  assert.deepEqual(budgetFromSpending(spending, 1), [
    { type: 'fertilizer', price: 150000 },
    { type: 'seed', price: 30050 }, // exact when it is not scaled
  ])
  const scaled = budgetFromSpending(spending, 0.25)
  assert.deepEqual(scaled.map((i) => i.price), [37500, 7500])

  const items = (prefix: string) =>
    scaled.map((item, i) => ({ ...item, id: `${prefix}${i}`, planting_id: 'p1', detail: null, quantity: null, unit: null }))
  await repo.startBudget(db, 'p1', items('x'))
  await repo.startBudget(db, 'p1', items('y')) // a second tap does not double it
  assert.equal((await repo.getPlanting(db, 'p1'))!.planned_cost, 45000)

  // With the plot shared, nobody knows how much land those costs were for.
  await repo.savePlanting(db, planting('s2', { crop: 'Fríjol' }))
  assert.equal((await find())!.scale, 1)
  // Another crop has nothing to start from.
  await repo.savePlanting(db, planting('p2', { crop: 'Yuca', planned: 1 }))
  assert.equal(await find('p2'), null)
})

test('compares plans by what matters, and says what is missing', async () => {
  const db = await createDb()
  const addPlan = async (id: string, cost: number, income: number | null, extra = {}) => {
    await repo.savePlanting(db, planting(id, { planned: 1, ...extra }))
    if (cost) {
      await repo.saveBudgetItem(db, { id: `i${id}`, planting_id: id, type: 'seed', detail: null, quantity: null, unit: null, price: cost })
    }
    if (income) await repo.saveExpectedHarvest(db, id, { expected_quantity: 1, expected_unit: 'kg', expected_price: income })
  }
  await addPlan('big', 1000000, 1600000, { days_to_harvest: 360 }) // earns 600,000
  await addPlan('small', 100000, 300000, { plot_id: 'l2', days_to_harvest: 90 }) // earns 200,000
  await addPlan('loss', 100000, 40000, { days_to_harvest: null })
  await addPlan('noCosts', 0, 500000)
  await addPlan('noSale', 100000, null)
  const plans = (await repo.listPlantings(db)).filter((p) => p.planned)
  const plots = await repo.listPlots(db)
  const compare = (metric: PlanMetric) =>
    comparePlans(plans, plots, metric).filter((r) => r.value !== null).map((r) => [r.planting.id, r.value])
  assert.deepEqual(compare('total'), [['big', 600000], ['small', 200000], ['loss', -60000]])
  assert.deepEqual(compare('perThousand'), [['small', 2000], ['big', 600], ['loss', -600]])
  assert.deepEqual(compare('perMonth'), [['small', 66667], ['big', 50000]])
  assert.deepEqual(compare('perHectare'), [['small', 400000], ['big', 300000], ['loss', -30000]])
  const missing = Object.fromEntries(comparePlans(plans, plots, 'perMonth').map((r) => [r.planting.id, r.missing]))
  assert.deepEqual(missing, {
    small: null,
    big: null,
    loss: 'Faltan los días hasta la cosecha',
    noCosts: 'Faltan los gastos',
    noSale: 'Falta la cosecha o el precio',
  })
  const noArea = plots.map((p) => ({ ...p, area: null }))
  assert.equal(comparePlans(plans, noArea, 'perHectare')[0].value, null)
})
