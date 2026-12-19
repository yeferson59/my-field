import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'

import { mergeBackup, readBackup } from '../src/db/backup.ts'
import * as repo from '../src/db/repository.ts'
import { MIGRATIONS, prepareDatabase } from '../src/db/schema.ts'
import { summarizeAccounts } from '../src/lib/accounts.ts'
import { ACTIVITY_TYPES, EXPENSE_TYPES, spendingName } from '../src/lib/catalog.ts'
import { openTestDb } from './db.ts'

const expense = { id: 'g1', type: 'tools', date: '2026-12-01', detail: 'Machetes', cost: 80000, owed: null, due_on: null, notes: null }

async function createDb() {
  const db = openTestDb()
  await prepareDatabase(db)
  return db
}
async function addPlanting(db: any) {
  await repo.savePlot(db, {
    id: 'l1', name: 'La loma', area: 1, area_unit: 'ha', lat: null, lon: null, elevation: null, outline: null, region: null, notes: null,
  })
  await repo.savePlanting(db, {
    id: 's1', plot_id: 'l1', crop: 'Maíz', variety: null, planted_on: '2026-11-01', ended_on: null, days_to_harvest: null, planned: 0, notes: null,
  })
  await repo.saveActivity(db, {
    id: 'a1', planting_id: 's1', type: 'transport', date: '2026-12-02', detail: null, quantity: null, unit: null, cost: 30000, waiting_days: null, supply_id: null, supply_cost: null, owed: null, due_on: null, notes: null,
  }, [])
  await repo.saveSale(db, { id: 'v1', planting_id: 's1', date: '2026-12-03', quantity: null, unit: null, value: 500000, buyer: null, owed: null, due_on: null, notes: null })
}

test('farm expenses lower the total profit, but not that of a planting', async () => {
  const db = await createDb()
  await addPlanting(db)
  await repo.saveExpense(db, expense)
  await repo.saveExpense(db, { ...expense, cost: 100000 }) // editing does not duplicate
  await repo.saveExpense(db, { ...expense, id: 'g2', type: 'transport', cost: 20000 })
  await repo.saveExpense(db, { ...expense, id: 'g3', date: '2025-05-01', cost: 7000 })
  await repo.saveExpense(db, { ...expense, id: 'g4', cost: 999 })
  await repo.deleteExpense(db, 'g4')

  const transactions = await repo.listTransactions(db)
  assert.deepEqual(summarizeAccounts(transactions, '2026'), {
    sold: 500000,
    farm: 120000,
    spent: 150000,
    expenses: [
      { type: 'tools', value: 100000 },
      { type: 'transport', value: 50000 }, // 30,000 of the planting and 20,000 of the farm
    ],
  })
  assert.equal(summarizeAccounts(transactions, null).farm, 127000)
  assert.equal((await repo.getPlanting(db, 's1'))!.total_cost, 30000)
  assert.deepEqual((await repo.listExpenses(db)).map((e) => e.id), ['g2', 'g1', 'g3'])
  assert.equal(await repo.getExpense(db, 'g4'), null)
})

test('farm expenses work without any plot or planting', async () => {
  const db = await createDb()
  await repo.saveExpense(db, expense)
  assert.deepEqual(summarizeAccounts(await repo.listTransactions(db), null), {
    sold: 0, farm: 80000, spent: 80000, expenses: [{ type: 'tools', value: 80000 }],
  })
})

test('farm expenses travel in the backup, and one without them can still be restored', async () => {
  const db = await createDb()
  await repo.saveExpense(db, expense)
  const backup = JSON.parse(JSON.stringify(await readBackup(db)))
  const other = await createDb()
  await mergeBackup(other, openTestDb(), backup)
  assert.deepEqual(await repo.getExpense(other, 'g1'), await repo.getExpense(db, 'g1'))

  const { expenses: _, ...tables } = backup.tables
  await mergeBackup(other, openTestDb(), { ...backup, version: 7, tables })
  assert.equal((await repo.listExpenses(other)).length, 1) // what the phone had is still there
  assert.equal((await other.getFirstAsync('PRAGMA user_version')).user_version, MIGRATIONS.length)
})

test('every type has a name and a drawing', () => {
  for (const { id, name } of [...ACTIVITY_TYPES, ...EXPENSE_TYPES]) {
    assert.ok(existsSync(new URL(`../assets/icons/actions/${id}.png`, import.meta.url)), id)
    if (id !== 'other') assert.equal(spendingName(id), name)
  }
  assert.equal(spendingName('other'), 'Otro gasto')
  assert.equal(spendingName('from-a-newer-version'), 'Otra')
})
