import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import * as repo from '../src/db/repository.ts'
import { MIGRATIONS, prepareDatabase } from '../src/db/schema.ts'
import { compareHarvests, summarizeAccounts } from '../src/lib/accounts.ts'
import { waitNotice, waitReason } from '../src/lib/planting.ts'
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
const planting = {
  id: 's1',
  plot_id: 'l1',
  crop: 'Maíz',
  variety: null,
  planted_on: '2026-11-01',
  ended_on: null,
  days_to_harvest: null,
  planned: 0 as const,
  notes: null,
}
const activity = {
  id: 'a1',
  planting_id: 's1',
  type: 'fertilizer',
  date: '2026-12-01',
  detail: 'Urea',
  quantity: 2,
  unit: 'bultos',
  cost: 180000,
  waiting_days: null, supply_id: null, supply_cost: null, owed: null, due_on: null,
  notes: null,
}

async function seededDb() {
  const db = openTestDb()
  await prepareDatabase(db)
  await repo.savePlot(db, plot)
  await repo.savePlanting(db, planting)
  await repo.saveActivity(db, activity, [{ id: 'f1', file: 'f1.jpg' }])
  return db
}

test('data is still there after closing and reopening the app', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'campo-'))
  try {
    const path = join(dir, 'campo.db')
    const first = openTestDb(path)
    await prepareDatabase(first)
    await repo.savePlot(first, plot)
    first.close()

    const second = openTestDb(path)
    await prepareDatabase(second) // must not repeat migrations or delete anything
    assert.equal((await repo.listPlots(second))[0].name, 'La loma')
    assert.equal((await second.getFirstAsync('PRAGMA user_version')).user_version, MIGRATIONS.length)
    second.close()
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('saving twice does not duplicate', async () => {
  const db = await seededDb()
  await repo.saveActivity(db, { ...activity, cost: 200000 }, [{ id: 'f1', file: 'f1.jpg' }])
  const list = await repo.listActivities(db)
  assert.equal(list.length, 1)
  assert.equal(list[0].cost, 200000)
  assert.equal(list[0].photo_count, 1)
})

test('the planting cost adds up its activities without deleted ones', async () => {
  const db = await seededDb()
  await repo.saveActivity(db, { ...activity, id: 'a2', cost: 50000 }, [])
  await repo.saveActivity(db, { ...activity, id: 'a3', cost: null }, [])
  assert.equal((await repo.getPlanting(db, 's1'))!.total_cost, 230000)
  await repo.deleteActivity(db, 'a2')
  const planting = (await repo.getPlanting(db, 's1'))!
  assert.equal(planting.total_cost, 180000)
  assert.equal(planting.activity_count, 2)
})

test('removing a photo while editing keeps only the others', async () => {
  const db = await seededDb()
  await repo.saveActivity(db, activity, [{ id: 'f2', file: 'f2.jpg' }])
  assert.deepEqual(
    (await repo.getActivity(db, 'a1'))!.photos.map((photo) => photo.id),
    ['f2']
  )
})

test('a failure midway does not leave half an activity', async () => {
  const db = await seededDb()
  await assert.rejects(repo.saveActivity(db, { ...activity, id: 'a9' }, [{ id: 'f9', file: null as any }]))
  assert.equal(await repo.getActivity(db, 'a9'), null)
})

test('a plot with plantings cannot be deleted, an empty one can', async () => {
  const db = await seededDb()
  assert.equal(await repo.deletePlot(db, 'l1'), false)
  await repo.deletePlanting(db, 's1')
  assert.equal((await repo.listActivities(db)).length, 0)
  assert.equal(await repo.deletePlot(db, 'l1'), true)
  assert.equal((await repo.listPlots(db)).length, 0)
})

test('an ended planting no longer counts as active and can be reactivated', async () => {
  const db = await seededDb()
  await repo.savePlanting(db, { ...planting, id: 's2', planted_on: '2026-01-01' })
  await repo.setPlantingEnd(db, 's1', '2026-12-10')
  assert.equal((await repo.listPlots(db))[0].active_plantings, 1)
  assert.deepEqual(
    (await repo.listPlantings(db)).map((planting) => planting.id),
    ['s2', 's1']
  )
  await repo.setPlantingEnd(db, 's1', null)
  assert.equal((await repo.listPlots(db))[0].active_plantings, 2)
})

test('filters by planting and limits', async () => {
  const db = await seededDb()
  await repo.savePlanting(db, { ...planting, id: 's2' })
  await repo.saveActivity(db, { ...activity, id: 'b1', planting_id: 's2' }, [])
  assert.deepEqual(
    (await repo.listActivities(db, { plantingId: 's2' })).map((activity) => activity.id),
    ['b1']
  )
  assert.equal((await repo.listActivities(db, { limit: 1 })).length, 1)
})

const task = (id: string, extra = {}) => ({
  id,
  planting_id: 's1',
  title: 'Abonar',
  type: 'fertilizer',
  date: '2026-11-21',
  day: 20,
  every_days: null,
  ...extra,
})
const pending = async (db: any) => (await repo.listTasks(db)).map((task) => [task.id, task.date])

test('changing the planting date only moves the reminders that depend on it', async () => {
  const db = await seededDb()
  await repo.savePlanting(db, planting, [
    task('t1'),
    task('t2', { day: null, date: '2026-11-25' }),
    task('t3', { type: 'harvest', day: 120, date: '2027-03-01' }),
  ])
  await repo.savePlanting(db, { ...planting, planted_on: '2026-11-11', days_to_harvest: 100 })
  assert.deepEqual(await pending(db), [
    ['t2', '2026-11-25'],
    ['t1', '2026-12-01'],
    ['t3', '2027-02-19'],
  ])
})

test('a repeating reminder creates the next one only once', async () => {
  const db = await seededDb()
  await repo.saveTask(db, task('t1', { every_days: 3 }))
  await repo.completeTask(db, { id: 't1', nextId: 't2' }, '2026-11-23')
  await repo.completeTask(db, { id: 't1', nextId: 't9' }, '2026-11-24')
  assert.deepEqual(await pending(db), [['t2', '2026-11-26']])
  assert.equal((await repo.getTask(db, 't2'))!.every_days, 3)
})

test('logging the activity marks its reminder as done', async () => {
  const db = await seededDb()
  await repo.saveTask(db, task('t1'))
  await repo.saveActivity(db, { ...activity, id: 'a5' }, [], { id: 't1', nextId: 't2' })
  assert.deepEqual(await pending(db), [])
})

test('an ended planting leaves no pending reminders', async () => {
  const db = await seededDb()
  await repo.saveTask(db, task('t1'))
  await repo.setPlantingEnd(db, 's1', '2026-12-10')
  assert.deepEqual(await pending(db), [])
  await repo.setPlantingEnd(db, 's1', null)
  assert.equal((await pending(db)).length, 1)
})

test('adds up sales and harvest by planting', async () => {
  const db = await seededDb()
  const sale = { id: 'v1', planting_id: 's1', date: '2026-12-01', quantity: 100, unit: 'kg', value: 300000, buyer: null, owed: null, due_on: null, notes: null }
  await repo.saveSale(db, sale)
  await repo.saveSale(db, { ...sale, id: 'v2', value: 50000 })
  assert.equal((await repo.getPlanting(db, 's1'))!.total_sales, 350000)
  await repo.deleteSale(db, 'v2')
  const planting = (await repo.getPlanting(db, 's1'))!
  assert.deepEqual([planting.total_sales, planting.total_cost], [300000, 180000]) // one sum does not inflate the other
  for (const [id, quantity, unit] of [
    ['c1', 40, 'kg'],
    ['c2', 60, 'kg'],
    ['c3', 2, 'bultos'],
  ] as const)
    await repo.saveActivity(db, { ...activity, id, type: 'harvest', quantity, unit }, [])
  assert.deepEqual(
    (await repo.listHarvested(db, 's1')).map((harvest) => [harvest.unit, harvest.quantity]),
    [
      ['bultos', 2],
      ['kg', 100],
    ]
  )
})

test('after spraying, tells when it can be harvested', async () => {
  const db = await seededDb()
  const spray = { ...activity, type: 'spraying', detail: 'Caldo', waiting_days: 14, date: '2026-12-10' }
  await repo.saveActivity(db, { ...spray, id: 'f1' }, [])
  await repo.saveActivity(db, { ...spray, id: 'f2', detail: 'Azufre', waiting_days: 3, date: '2026-12-15' }, [])
  await repo.saveActivity(db, { ...spray, id: 'f3', waiting_days: 0, date: '2026-12-20' }, [])
  // The longest wait wins, even if it is not the latest one.
  assert.deepEqual(
    { ...(await repo.harvestWait(db, 's1', '2026-12-16')) },
    { date: '2026-12-10', days: 14, detail: 'Caldo', start: '2026-12-24' }
  )
  assert.equal(await repo.harvestWait(db, 's1', '2026-12-24'), null) // that day it can already be harvested
  assert.equal(await repo.harvestWait(db, 's1', '2026-12-09'), null) // harvest before spraying
  assert.equal(await repo.harvestWait(db, 'other', '2026-12-16'), null)
  const planting = (await repo.getPlanting(db, 's1'))!
  assert.equal(planting.harvest_from, '2026-12-24')
  assert.equal(waitNotice(planting, '2026-12-23'), 'No coseches antes del 24 dic')
  assert.equal(waitNotice(planting, '2026-12-24'), null)
  assert.equal(waitNotice({ ...planting, ended_on: '2026-12-12' }, '2026-12-13'), null)
  assert.equal(
    waitReason((await repo.harvestWait(db, 's1', '2026-12-16'))!, '2026-12-16'),
    'Fumigaste con Caldo el 10 dic y hay que esperar 14 días.'
  )
  await repo.deleteActivity(db, 'f1')
  assert.equal((await repo.getPlanting(db, 's1'))!.harvest_from, '2026-12-18')
})

test('accounts add up by year and type, without deleted records', async () => {
  const db = await seededDb() // fertilizer for 180,000 in 2026
  await repo.saveActivity(db, { ...activity, id: 'a2', date: '2025-06-01', cost: 20000 }, [])
  await repo.saveActivity(db, { ...activity, id: 'a3', type: 'irrigation', cost: 300000 }, [])
  await repo.saveActivity(db, { ...activity, id: 'a4', cost: 999 }, [])
  await repo.deleteActivity(db, 'a4')
  const sale = { id: 'v1', planting_id: 's1', date: '2026-12-02', quantity: null, unit: null, value: 700000, buyer: null, owed: null, due_on: null, notes: null }
  await repo.saveSale(db, sale)
  const transactions = await repo.listTransactions(db)
  assert.deepEqual(summarizeAccounts(transactions, '2026'), {
    sold: 700000,
    farm: 0,
    spent: 480000,
    expenses: [
      { type: 'irrigation', value: 300000 },
      { type: 'fertilizer', value: 180000 },
    ],
  })
  assert.deepEqual(summarizeAccounts(transactions, null).expenses[1], { type: 'fertilizer', value: 200000 })
  assert.deepEqual(summarizeAccounts(transactions, '2025'), { sold: 0, farm: 0, spent: 20000, expenses: [{ type: 'fertilizer', value: 20000 }] })
})

test('compares the yield per hectare only when it is known', async () => {
  const db = openTestDb()
  await prepareDatabase(db)
  await repo.savePlot(db, plot) // 1.5 ha
  await repo.savePlot(db, { ...plot, id: 'l2', name: 'El bajo', area: 5000, area_unit: 'm²' as const })
  await repo.savePlot(db, { ...plot, id: 'l3', name: 'Sin medir', area: null })
  const addPlanting = (id: string, plot_id: string, start: string, end: string | null, crop = 'Maíz') =>
    repo.savePlanting(db, { ...planting, id, plot_id, crop, planted_on: start, ended_on: end })
  const addHarvest = (planting_id: string, quantity: number, unit = 'kg') =>
    repo.saveActivity(db, { ...activity, id: `${planting_id}${unit}`, planting_id, type: 'harvest', quantity, unit, cost: null }, [])
  await addPlanting('a', 'l1', '2026-01-01', '2026-05-01')
  await addHarvest('a', 3000) // 2000 kg/ha
  await addPlanting('b', 'l2', '2026-01-01', '2026-05-01', 'maíz amarillo')
  await addHarvest('b', 1500) // 3000 kg/ha
  await addPlanting('c', 'l3', '2026-01-01', null)
  await addHarvest('c', 900) // no area
  await addPlanting('d', 'l1', '2026-05-01', '2026-09-01', 'Ahuyama')
  await addHarvest('d', 750) // started when the other one ended
  await addPlanting('e', 'l2', '2026-06-01', null, 'Yuca')
  await addHarvest('e', 100) // shares the plot with the next one
  await addPlanting('f', 'l2', '2026-07-01', null, 'Fríjol')
  await addHarvest('f', 100)
  await addHarvest('f', 2, 'bultos')
  await addPlanting('g', 'l1', '2026-10-01', null, 'Café') // no harvest or sales: not listed
  const groups = compareHarvests(await repo.listPlantings(db), await repo.listPlots(db), await repo.listHarvested(db))
  assert.deepEqual(
    groups.map((g) => [g.crop, g.results.map((result) => [result.planting.id, result.perHectare?.quantity ?? null])]),
    [
      ['Ahuyama', [['d', 500]]],
      ['Fríjol', [['f', null]]],
      [
        'Maíz',
        [
          ['b', 3000],
          ['a', 2000],
          ['c', null],
        ],
      ],
      ['Yuca', [['e', null]]],
    ]
  )
})

test('saves the measured rain and deletes it with the plot', async () => {
  const db = openTestDb()
  await prepareDatabase(db)
  await repo.savePlot(db, plot)
  await repo.savePlot(db, { ...plot, id: 'l2', name: 'El bajo' })
  const measured = { id: 'm1', plot_id: 'l1', date: '2026-12-10', mm: 12.5 }
  await repo.saveRainReading(db, measured)
  await repo.saveRainReading(db, { ...measured, mm: 15 }) // editing it does not duplicate it
  await repo.saveRainReading(db, { ...measured, id: 'm2', date: '2026-12-12', mm: 0 })
  await repo.saveRainReading(db, { ...measured, id: 'm3', plot_id: 'l2', date: '2026-12-11' })
  assert.deepEqual(
    (await repo.listRainReadings(db, { plotId: 'l1' })).map((reading) => [reading.id, reading.mm, reading.plot_name]),
    [
      ['m2', 0, 'La loma'],
      ['m1', 15, 'La loma'],
    ]
  )
  assert.deepEqual(
    (await repo.listRainReadings(db, { limit: 1 })).map((reading) => reading.id),
    ['m2']
  )
  await repo.deleteRainReading(db, 'm2')
  assert.equal(await repo.getRainReading(db, 'm2'), null)
  assert.equal(await repo.deletePlot(db, 'l1'), true)
  assert.deepEqual(
    (await repo.listRainReadings(db)).map((reading) => reading.id),
    ['m3']
  )
})

test('a plot with plantings is not deleted, and neither is its rain', async () => {
  const db = await seededDb()
  await repo.saveRainReading(db, { id: 'm1', plot_id: 'l1', date: '2026-12-10', mm: 3 })
  assert.equal(await repo.deletePlot(db, 'l1'), false)
  assert.equal((await repo.listRainReadings(db)).length, 1)
})

test('saves the forecast of each zone and remembers the last one', async () => {
  const db = await seededDb()
  assert.equal(await repo.readForecast(db), null)
  const day = { date: '2026-12-18', mm: 3, probability: 80, when: null }
  await repo.saveForecast(db, '5.0,-75.6', { saved: '2026-12-18T10:00:00.000Z', days: [day] })
  await repo.saveForecast(db, '4.7,-74.1', { saved: '2026-12-17T10:00:00.000Z', days: [] })
  assert.equal((await repo.readForecast(db, '4.7,-74.1'))!.saved, '2026-12-17T10:00:00.000Z')
  assert.deepEqual((await repo.readForecast(db))!.days, [day])
  assert.equal(await repo.readForecast(db, '1.0,-70.0'), null)
})

test('knows how long each planting took until its first harvest', async () => {
  const db = await seededDb() // s1 was planted on 2026-11-01 and has not been harvested
  assert.deepEqual(await repo.listOwnHarvests(db), [])
  await repo.savePlanting(db, { ...planting, id: 's2', variety: 'ICA V-305', planted_on: '2026-01-10', ended_on: '2026-10-20' })
  const harvest = { ...activity, planting_id: 's2', type: 'harvest', quantity: null }
  await repo.saveActivity(db, { ...harvest, id: 'c2', date: '2026-10-17' }, [])
  await repo.saveActivity(db, { ...harvest, id: 'c1', date: '2026-10-10' }, [])
  await repo.saveActivity(db, { ...harvest, id: 'c0', date: '2026-03-01' }, [])
  await repo.deleteActivity(db, 'c0')
  assert.deepEqual(
    (await repo.listOwnHarvests(db)).map((harvest) => ({ ...harvest })),
    [{ planting_id: 's2', plot_id: 'l1', crop: 'Maíz', variety: 'ICA V-305', days: 273 }]
  )
  await repo.deletePlanting(db, 's2')
  assert.deepEqual(await repo.listOwnHarvests(db), [])
})
