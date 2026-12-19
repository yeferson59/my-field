import type { SQLiteDatabase } from 'expo-sqlite'

import type { Forecast } from '../lib/forecast.ts'
import { formatNumber } from '../lib/format.ts'
import { allocateCosts, NOTHING } from '../lib/stock.ts'

export type AreaUnit = 'ha' | 'm²'

export type Plot = {
  id: string
  name: string
  area: number | null
  area_unit: AreaUnit
  lat: number | null
  lon: number | null
  /** Meters above sea level. */
  elevation: number | null
  /** Measured corners, as JSON. Read it with `parseOutline`. */
  outline: string | null
  /** Region of Colombia used to estimate the temperature. See `REGIONS`. */
  region: string | null
  notes: string | null
}
export type PlotSummary = Plot & { active_plantings: number }

export type Planting = {
  id: string
  plot_id: string
  crop: string
  variety: string | null
  planted_on: string
  /** `null` while the planting is active. */
  ended_on: string | null
  days_to_harvest: number | null
  /** 1 while it is only a plan. Then `planted_on` is the day the person has in mind. */
  planned: 0 | 1
  notes: string | null
}
export type ExpectedHarvest = {
  expected_quantity: number | null
  expected_unit: string | null
  /** For each unit. */
  expected_price: number | null
}
export type PlantingSummary = Planting & ExpectedHarvest & {
  plot_name: string
  total_cost: number
  /** Sum of the budget. */
  planned_cost: number
  /** The budget plus what was already spent beyond it, type by type. */
  projected_cost: number
  total_sales: number
  activity_count: number
  last_date: string | null
  /** First day it can be harvested after spraying. It may already be in the past. */
  harvest_from: string | null
}

/** A spraying that does not allow harvesting yet. */
export type Wait = { date: string, days: number, detail: string | null, start: string }

export type Activity = {
  id: string
  planting_id: string
  type: string
  date: string
  detail: string | null
  quantity: number | null
  unit: string | null
  /** Everything it cost, including `supply_cost`. */
  cost: number | null
  /** The part of `cost` that has not been paid yet, or `null`. */
  owed: number | null
  /** When that should be paid, or `null`. */
  due_on: string | null
  /** What was taken from the store, or `null`. Then `quantity` is in its unit. */
  supply_id: string | null
  /** What that was worth. `saveActivity` works it out: the rest of `cost` is what the person wrote. */
  supply_cost: number | null
  /** Days to wait before harvesting, after spraying. */
  waiting_days: number | null
  notes: string | null
}
export type ActivitySummary = Activity & {
  crop: string
  plot_name: string
  photo: string | null
  photo_count: number
}
export type Photo = { id: string, file: string }

export type Task = {
  id: string
  planting_id: string
  title: string
  type: string
  date: string
  /** Days since planting when the date depends on it, or `null` if the person chose the date. */
  day: number | null
  /** When set, completing the task creates the next one. */
  every_days: number | null
}
export type TaskSummary = Task & { crop: string, plot_name: string }

export type Sale = {
  id: string
  planting_id: string
  date: string
  quantity: number | null
  unit: string | null
  value: number
  /** The part of `value` the buyer has not paid yet, or `null`. */
  owed: number | null
  /** When that should be paid, or `null`. */
  due_on: string | null
  buyer: string | null
  notes: string | null
}

const now = () => new Date().toISOString()

/*
 * The `save*` functions receive the id created by the form, and insert or update.
 * This way, tapping "Guardar" twice does not duplicate the record.
 */

export async function listPlots(db: SQLiteDatabase): Promise<PlotSummary[]> {
  return db.getAllAsync<PlotSummary>(
    `SELECT plot.*, (
       SELECT COUNT(*) FROM plantings planting
       WHERE planting.plot_id = plot.id AND planting.deleted_at IS NULL
         AND planting.ended_on IS NULL AND planting.planned = 0
     ) AS active_plantings
     FROM plots plot WHERE plot.deleted_at IS NULL
     ORDER BY plot.name COLLATE NOCASE`
  )
}

export async function getPlot(db: SQLiteDatabase, id: string): Promise<Plot | null> {
  return db.getFirstAsync<Plot>('SELECT * FROM plots WHERE id = ? AND deleted_at IS NULL', id)
}

export async function savePlot(db: SQLiteDatabase, plot: Plot): Promise<void> {
  const t = now()
  await db.runAsync(
    `INSERT INTO plots
       (id, name, area, area_unit, lat, lon, elevation, outline, region, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, area = excluded.area, area_unit = excluded.area_unit,
       lat = excluded.lat, lon = excluded.lon, elevation = excluded.elevation,
       outline = excluded.outline, region = excluded.region, notes = excluded.notes,
       updated_at = excluded.updated_at`,
    [
      plot.id,
      plot.name,
      plot.area,
      plot.area_unit,
      plot.lat,
      plot.lon,
      plot.elevation,
      plot.outline,
      plot.region,
      plot.notes,
      t,
      t,
    ]
  )
}

/** Returns `false` without deleting anything if the plot still has plantings. */
export async function deletePlot(db: SQLiteDatabase, id: string): Promise<boolean> {
  const t = now()
  let deleted = false
  await db.withTransactionAsync(async () => {
    const r = await db.runAsync(
      `UPDATE plots SET deleted_at = ?, updated_at = ?
       WHERE id = ? AND NOT EXISTS (
         SELECT 1 FROM plantings planting WHERE planting.plot_id = plots.id AND planting.deleted_at IS NULL
       )`,
      [t, t, id]
    )
    deleted = r.changes > 0
    if (!deleted) return
    await db.runAsync(
      `UPDATE rain_readings SET deleted_at = ?, updated_at = ?
       WHERE plot_id = ? AND deleted_at IS NULL`,
      [t, t, id]
    )
  })
  return deleted
}

export type RainReading = { id: string, plot_id: string, date: string, mm: number }
export type RainReadingSummary = RainReading & { plot_name: string }

/** Newest first. */
export async function listRainReadings(
  db: SQLiteDatabase,
  filter: { plotId?: string, limit?: number } = {}
): Promise<RainReadingSummary[]> {
  const { plotId = null, limit = -1 } = filter
  return db.getAllAsync<RainReadingSummary>(
    `SELECT reading.*, plot.name AS plot_name FROM rain_readings reading JOIN plots plot ON plot.id = reading.plot_id
     WHERE reading.deleted_at IS NULL AND (? IS NULL OR reading.plot_id = ?)
     ORDER BY reading.date DESC, reading.created_at DESC LIMIT ?`,
    [plotId, plotId, limit]
  )
}

export async function getRainReading(db: SQLiteDatabase, id: string): Promise<RainReading | null> {
  return db.getFirstAsync<RainReading>(
    'SELECT * FROM rain_readings WHERE id = ? AND deleted_at IS NULL',
    id
  )
}

export async function saveRainReading(db: SQLiteDatabase, reading: RainReading): Promise<void> {
  const t = now()
  await db.runAsync(
    `INSERT INTO rain_readings (id, plot_id, date, mm, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       plot_id = excluded.plot_id, date = excluded.date, mm = excluded.mm,
       updated_at = excluded.updated_at`,
    [reading.id, reading.plot_id, reading.date, reading.mm, t, t]
  )
}

export async function deleteRainReading(db: SQLiteDatabase, id: string): Promise<void> {
  const t = now()
  await db.runAsync('UPDATE rain_readings SET deleted_at = ?, updated_at = ? WHERE id = ?', [
    t,
    t,
    id,
  ])
}

const SELECT_PLANTING = `
  SELECT planting.*, plot.name AS plot_name,
    (SELECT COALESCE(SUM(activity.cost), 0) FROM activities activity
      WHERE activity.planting_id = planting.id AND activity.deleted_at IS NULL) AS total_cost,
    (SELECT COALESCE(SUM(item.price * COALESCE(item.quantity, 1)), 0) FROM budget_items item
      WHERE item.planting_id = planting.id AND item.deleted_at IS NULL) AS planned_cost,
    (SELECT COALESCE(SUM(MAX(planned, spent)), 0) FROM (
      SELECT SUM(planned) AS planned, SUM(spent) AS spent FROM (
        SELECT type, price * COALESCE(quantity, 1) AS planned, 0 AS spent FROM budget_items
          WHERE planting_id = planting.id AND deleted_at IS NULL
        UNION ALL
        SELECT type, 0, cost FROM activities
          WHERE planting_id = planting.id AND cost > 0 AND deleted_at IS NULL
      ) GROUP BY type)) AS projected_cost,
    (SELECT COALESCE(SUM(sale.value), 0) FROM sales sale
      WHERE sale.planting_id = planting.id AND sale.deleted_at IS NULL) AS total_sales,
    (SELECT COUNT(*) FROM activities activity
      WHERE activity.planting_id = planting.id AND activity.deleted_at IS NULL) AS activity_count,
    (SELECT MAX(activity.date) FROM activities activity
      WHERE activity.planting_id = planting.id AND activity.deleted_at IS NULL) AS last_date,
    (SELECT MAX(date(activity.date, '+' || activity.waiting_days || ' days')) FROM activities activity
      WHERE activity.planting_id = planting.id AND activity.waiting_days > 0 AND activity.deleted_at IS NULL) AS harvest_from
  FROM plantings planting JOIN plots plot ON plot.id = planting.plot_id
  WHERE planting.deleted_at IS NULL`

/** Active ones first, then plans and ended ones. Within each group, the newest first. */
export async function listPlantings(db: SQLiteDatabase): Promise<PlantingSummary[]> {
  return db.getAllAsync<PlantingSummary>(
    `${SELECT_PLANTING} ORDER BY planting.ended_on IS NOT NULL, planting.planned,
       planting.planted_on DESC, planting.created_at DESC`
  )
}

export async function getPlanting(db: SQLiteDatabase, id: string): Promise<PlantingSummary | null> {
  return db.getFirstAsync<PlantingSummary>(`${SELECT_PLANTING} AND planting.id = ?`, id)
}

/**
 * Saves the planting and its reminders, if any. When the planting date changes, the pending reminders
 * that are counted from it move too.
 */
export async function savePlanting(
  db: SQLiteDatabase,
  planting: Planting,
  tasks: Task[] = []
): Promise<void> {
  const t = now()
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO plantings
         (id, plot_id, crop, variety, planted_on, ended_on, days_to_harvest, planned, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         plot_id = excluded.plot_id, crop = excluded.crop, variety = excluded.variety,
         planted_on = excluded.planted_on, ended_on = excluded.ended_on,
         days_to_harvest = excluded.days_to_harvest, planned = excluded.planned,
         notes = excluded.notes, updated_at = excluded.updated_at`,
      [
        planting.id,
        planting.plot_id,
        planting.crop,
        planting.variety,
        planting.planted_on,
        planting.ended_on,
        planting.days_to_harvest,
        planting.planned,
        planting.notes,
        t,
        t,
      ]
    )
    // The harvest reminder follows the days set on the planting.
    await db.runAsync(
      `UPDATE tasks SET day = ? WHERE planting_id = ? AND type = 'harvest' AND day IS NOT NULL
         AND ? IS NOT NULL AND done_on IS NULL AND deleted_at IS NULL`,
      [planting.days_to_harvest, planting.id, planting.days_to_harvest]
    )
    await db.runAsync(
      `UPDATE tasks SET date = date(?, '+' || day || ' days'), updated_at = ?
       WHERE planting_id = ? AND day IS NOT NULL AND done_on IS NULL AND deleted_at IS NULL
         AND date <> date(?, '+' || day || ' days')`,
      [planting.planted_on, t, planting.id, planting.planted_on]
    )
    for (const task of tasks) await writeTask(db, task, t)
  })
}

/** Ends the planting when given a date, or makes it active again with `null`. */
export async function setPlantingEnd(
  db: SQLiteDatabase,
  id: string,
  endedOn: string | null
): Promise<void> {
  await db.runAsync('UPDATE plantings SET ended_on = ?, updated_at = ? WHERE id = ?', [
    endedOn,
    now(),
    id,
  ])
}

export async function deletePlanting(db: SQLiteDatabase, id: string): Promise<void> {
  const t = now()
  await db.withTransactionAsync(async () => {
    const supplies = await db.getAllAsync<{ supply_id: string }>(
      `SELECT DISTINCT supply_id FROM activities
       WHERE planting_id = ? AND supply_id IS NOT NULL AND deleted_at IS NULL`,
      id
    )
    await db.runAsync(
      `UPDATE photos SET deleted_at = ? WHERE deleted_at IS NULL
         AND activity_id IN (SELECT id FROM activities WHERE planting_id = ?)`,
      [t, id]
    )
    await db.runAsync(
      `UPDATE activities SET deleted_at = ?, updated_at = ?
       WHERE planting_id = ? AND deleted_at IS NULL`,
      [t, t, id]
    )
    for (const table of ['tasks', 'sales', 'budget_items']) {
      await db.runAsync(
        `UPDATE ${table} SET deleted_at = ?, updated_at = ?
         WHERE planting_id = ? AND deleted_at IS NULL`,
        [t, t, id]
      )
    }
    await db.runAsync('UPDATE plantings SET deleted_at = ?, updated_at = ? WHERE id = ?', [
      t,
      t,
      id,
    ])
    for (const { supply_id } of supplies) await recost(db, supply_id, t)
  })
}

const SELECT_ACTIVITY = `
  SELECT activity.*, planting.crop, plot.name AS plot_name,
    (SELECT photo.file FROM photos photo WHERE photo.activity_id = activity.id AND photo.deleted_at IS NULL
      ORDER BY photo.created_at, photo.rowid LIMIT 1) AS photo,
    (SELECT COUNT(*) FROM photos photo
      WHERE photo.activity_id = activity.id AND photo.deleted_at IS NULL) AS photo_count
  FROM activities activity
  JOIN plantings planting ON planting.id = activity.planting_id
  JOIN plots plot ON plot.id = planting.plot_id
  WHERE activity.deleted_at IS NULL`

export async function listActivities(
  db: SQLiteDatabase,
  filter: { plantingId?: string, limit?: number } = {}
): Promise<ActivitySummary[]> {
  const { plantingId = null, limit = -1 } = filter
  return db.getAllAsync<ActivitySummary>(
    `${SELECT_ACTIVITY} AND (? IS NULL OR activity.planting_id = ?)
     ORDER BY activity.date DESC, activity.created_at DESC LIMIT ?`,
    [plantingId, plantingId, limit]
  )
}

export async function getActivity(
  db: SQLiteDatabase,
  id: string
): Promise<{ activity: Activity, photos: Photo[] } | null> {
  const activity = await db.getFirstAsync<Activity>(
    'SELECT * FROM activities WHERE id = ? AND deleted_at IS NULL',
    id
  )
  if (!activity) return null
  const photos = await db.getAllAsync<Photo>(
    `SELECT id, file FROM photos WHERE activity_id = ? AND deleted_at IS NULL
     ORDER BY created_at, rowid`,
    id
  )
  return { activity, photos }
}

export type DoneTask = { id: string, nextId: string }

/**
 * Saves the activity with exactly the given photos, all or nothing.
 * If it comes from a reminder, marks it as done in the same step.
 */
export async function saveActivity(
  db: SQLiteDatabase,
  activity: Activity,
  photos: Photo[],
  task?: DoneTask
): Promise<void> {
  const t = now()
  const write = async () => {
    await db.runAsync(
      `INSERT INTO activities
         (id, planting_id, type, date, detail, quantity, unit, cost, owed, due_on, supply_id, supply_cost, waiting_days, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         planting_id = excluded.planting_id, type = excluded.type, date = excluded.date,
         detail = excluded.detail, quantity = excluded.quantity, unit = excluded.unit,
         cost = excluded.cost, owed = excluded.owed, due_on = excluded.due_on,
         supply_id = excluded.supply_id, supply_cost = excluded.supply_cost, waiting_days = excluded.waiting_days,
         notes = excluded.notes, updated_at = excluded.updated_at`,
      [
        activity.id,
        activity.planting_id,
        activity.type,
        activity.date,
        activity.detail,
        activity.quantity,
        activity.unit,
        activity.cost,
        activity.owed,
        activity.due_on,
        activity.supply_id,
        activity.supply_cost,
        activity.waiting_days,
        activity.notes,
        t,
        t,
      ]
    )
    await db.runAsync(
      `UPDATE photos SET deleted_at = ? WHERE activity_id = ? AND deleted_at IS NULL
         AND id NOT IN (SELECT value FROM json_each(?))`,
      [t, activity.id, JSON.stringify(photos.map((photo) => photo.id))]
    )
    for (const photo of photos) {
      await db.runAsync(
        `INSERT INTO photos (id, activity_id, file, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [photo.id, activity.id, photo.file, t]
      )
    }
    if (task) await markDone(db, task, activity.date, t)
  }
  await db.withTransactionAsync(async () => {
    await changeStock(db, [await supplyOf(db, activity.id), activity.supply_id], t, write)
  })
}

const supplyOf = async (db: SQLiteDatabase, activityId: string): Promise<string | null> =>
  (
    await db.getFirstAsync<{ supply_id: string | null }>(
      'SELECT supply_id FROM activities WHERE id = ?',
      activityId
    )
  )?.supply_id ?? null

export async function deleteActivity(db: SQLiteDatabase, id: string): Promise<void> {
  const t = now()
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE photos SET deleted_at = ? WHERE activity_id = ? AND deleted_at IS NULL',
      [t, id]
    )
    await db.runAsync('UPDATE activities SET deleted_at = ?, updated_at = ? WHERE id = ?', [
      t,
      t,
      id,
    ])
    const supply = await supplyOf(db, id)
    if (supply) await recost(db, supply, t)
  })
}

/** If it cannot be harvested on that date yet, the spraying that requires the longest wait. */
export async function harvestWait(
  db: SQLiteDatabase,
  plantingId: string,
  date: string
): Promise<Wait | null> {
  return db.getFirstAsync<Wait>(
    `SELECT * FROM (
       SELECT date, waiting_days AS days, detail,
         date(date, '+' || waiting_days || ' days') AS start
       FROM activities WHERE planting_id = ? AND waiting_days > 0 AND deleted_at IS NULL
     ) WHERE date <= ? AND start > ? ORDER BY start DESC LIMIT 1`,
    [plantingId, date, date]
  )
}

/* Accounts */

/**
 * Expenses by year and type, and sales by year (`type` is `null`). `farm` is 1 for what belongs to the
 * whole farm and not to a planting. What is bought for the store is not here until it is used (then it
 * is in the cost of the activity) or lost (type `lost`).
 */
export type Transaction = { year: string, type: string | null, value: number, farm: 0 | 1 }

export async function listTransactions(db: SQLiteDatabase): Promise<Transaction[]> {
  return db.getAllAsync<Transaction>(
    `SELECT substr(date, 1, 4) AS year, type, SUM(cost) AS value, 0 AS farm FROM activities
       WHERE cost > 0 AND deleted_at IS NULL GROUP BY 1, 2
     UNION ALL
     SELECT substr(date, 1, 4), type, SUM(cost), 1 FROM expenses
       WHERE deleted_at IS NULL GROUP BY 1, 2
     UNION ALL
     SELECT substr(date, 1, 4), 'lost', SUM(cost), 1 FROM stock_entries
       WHERE kind = 'loss' AND cost > 0 AND deleted_at IS NULL GROUP BY 1
     UNION ALL
     SELECT substr(date, 1, 4), NULL, SUM(value), 0 FROM sales WHERE deleted_at IS NULL GROUP BY 1`
  )
}

/** Money spent on the whole farm, not on one planting. */
export type Expense = {
  id: string
  type: string
  date: string
  detail: string | null
  cost: number
  /** The part of `cost` that has not been paid yet, or `null`. */
  owed: number | null
  /** When that should be paid, or `null`. */
  due_on: string | null
  notes: string | null
}

/** Newest first. */
export async function listExpenses(db: SQLiteDatabase): Promise<Expense[]> {
  return db.getAllAsync<Expense>(
    'SELECT * FROM expenses WHERE deleted_at IS NULL ORDER BY date DESC, created_at DESC'
  )
}

export async function getExpense(db: SQLiteDatabase, id: string): Promise<Expense | null> {
  return db.getFirstAsync<Expense>('SELECT * FROM expenses WHERE id = ? AND deleted_at IS NULL', id)
}

export async function saveExpense(db: SQLiteDatabase, expense: Expense): Promise<void> {
  const t = now()
  await db.runAsync(
    `INSERT INTO expenses (id, type, date, detail, cost, owed, due_on, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       type = excluded.type, date = excluded.date, detail = excluded.detail,
       cost = excluded.cost, owed = excluded.owed, due_on = excluded.due_on, notes = excluded.notes,
       updated_at = excluded.updated_at`,
    [
      expense.id,
      expense.type,
      expense.date,
      expense.detail,
      expense.cost,
      expense.owed,
      expense.due_on,
      expense.notes,
      t,
      t,
    ]
  )
}

export async function deleteExpense(db: SQLiteDatabase, id: string): Promise<void> {
  const t = now()
  await db.runAsync('UPDATE expenses SET deleted_at = ?, updated_at = ? WHERE id = ?', [t, t, id])
}

const DEBT_TABLES = {
  sale: 'sales',
  activity: 'activities',
  expense: 'expenses',
  purchase: 'stock_entries',
} as const

/** Money that has not changed hands yet. A sale is owed to the person. The rest, the person owes. */
export type Debt = {
  kind: keyof typeof DEBT_TABLES
  id: string
  date: string
  owed: number
  due_on: string | null
  /** Type of the activity, the expense or the supply. `null` for a sale. */
  type: string | null
  /** The buyer, or what was bought. */
  detail: string | null
  crop: string | null
  plot_name: string | null
}

/** The ones with a payment date first, soonest first. Then the ones that have waited the longest. */
export async function listDebts(db: SQLiteDatabase): Promise<Debt[]> {
  return db.getAllAsync<Debt>(
    `SELECT * FROM (
       SELECT 'sale' AS kind, sale.id, sale.date, sale.owed, sale.due_on, NULL AS type, sale.buyer AS detail,
         planting.crop, plot.name AS plot_name
       FROM sales sale JOIN plantings planting ON planting.id = sale.planting_id
         JOIN plots plot ON plot.id = planting.plot_id
       WHERE sale.owed > 0 AND sale.deleted_at IS NULL
       UNION ALL
       SELECT 'activity', activity.id, activity.date, activity.owed, activity.due_on, activity.type, activity.detail,
         planting.crop, plot.name
       FROM activities activity JOIN plantings planting ON planting.id = activity.planting_id
         JOIN plots plot ON plot.id = planting.plot_id
       WHERE activity.owed > 0 AND activity.deleted_at IS NULL
       UNION ALL
       SELECT 'expense', id, date, owed, due_on, type, detail, NULL, NULL
       FROM expenses WHERE owed > 0 AND deleted_at IS NULL
       UNION ALL
       SELECT 'purchase', entry.id, entry.date, entry.owed, entry.due_on, supply.type,
         supply.name || COALESCE(', ' || entry.detail, ''), NULL, NULL
       FROM stock_entries entry JOIN supplies supply ON supply.id = entry.supply_id
       WHERE entry.kind = 'purchase' AND entry.owed > 0 AND entry.deleted_at IS NULL
     ) ORDER BY due_on IS NULL, due_on, date, id`
  )
}

/** Marks it as fully paid. What was sold or spent does not change. */
export async function settleDebt(
  db: SQLiteDatabase,
  { kind, id }: Pick<Debt, 'kind' | 'id'>
): Promise<void> {
  await db.runAsync(
    `UPDATE ${DEBT_TABLES[kind]} SET owed = NULL, due_on = NULL, updated_at = ? WHERE id = ?`,
    [now(), id]
  )
}

export type Harvested = { planting_id: string, unit: string | null, quantity: number }

/** Kilos, sacks, etc. harvested per planting, added up by unit. A `null` filter takes everything. */
export async function listHarvested(
  db: SQLiteDatabase,
  plantingId: string | null = null,
  year: string | null = null
): Promise<Harvested[]> {
  return db.getAllAsync<Harvested>(
    `SELECT planting_id, unit, SUM(quantity) AS quantity FROM activities
     WHERE type = 'harvest' AND quantity > 0 AND deleted_at IS NULL
       AND (? IS NULL OR planting_id = ?) AND (? IS NULL OR substr(date, 1, 4) = ?)
     GROUP BY planting_id, unit ORDER BY unit`,
    [plantingId, plantingId, year, year]
  )
}

export type PlantingResult = Pick<
  Planting,
  'id' | 'crop' | 'variety' | 'planted_on' | 'ended_on' | 'planned'
> & { plot_name: string, sold: number, spent: number }

/**
 * What each planting sold and spent in a year, or in all of them with `null`. Leaves out the ones
 * without sales, costs or harvests in that time.
 */
export async function listPlantingResults(
  db: SQLiteDatabase,
  year: string | null
): Promise<PlantingResult[]> {
  return db.getAllAsync<PlantingResult>(
    `SELECT id, crop, variety, planted_on, ended_on, planned, plot_name, sold, spent FROM (
       SELECT planting.*, plot.name AS plot_name,
         COALESCE((SELECT SUM(value) FROM sales WHERE planting_id = planting.id
           AND deleted_at IS NULL AND (?1 IS NULL OR substr(date, 1, 4) = ?1)), 0) AS sold,
         COALESCE((SELECT SUM(cost) FROM activities WHERE planting_id = planting.id
           AND deleted_at IS NULL AND (?1 IS NULL OR substr(date, 1, 4) = ?1)), 0) AS spent,
         EXISTS (SELECT 1 FROM activities WHERE planting_id = planting.id AND type = 'harvest'
           AND deleted_at IS NULL AND (?1 IS NULL OR substr(date, 1, 4) = ?1)) AS harvested
       FROM plantings planting JOIN plots plot ON plot.id = planting.plot_id
       WHERE planting.deleted_at IS NULL
     ) WHERE sold > 0 OR spent > 0 OR harvested
     ORDER BY planted_on, plot_name COLLATE NOCASE, id`,
    [year]
  )
}

export type OwnHarvest = {
  planting_id: string
  plot_id: string
  crop: string
  variety: string | null
  /** From planting to the first harvest. */
  days: number
}

/** How long each planting that has been harvested took. */
export async function listOwnHarvests(db: SQLiteDatabase): Promise<OwnHarvest[]> {
  return db.getAllAsync<OwnHarvest>(
    `SELECT planting.id AS planting_id, planting.plot_id, planting.crop, planting.variety,
       CAST(julianday(MIN(activity.date)) - julianday(planting.planted_on) AS INTEGER) AS days
     FROM plantings planting JOIN activities activity ON activity.planting_id = planting.id
     WHERE planting.deleted_at IS NULL AND activity.deleted_at IS NULL AND activity.type = 'harvest'
     GROUP BY planting.id ORDER BY planting.planted_on`
  )
}

/* Reminders */

/** Only the pending ones of active plantings, soonest first. */
export async function listTasks(
  db: SQLiteDatabase,
  filter: { plantingId?: string } = {}
): Promise<TaskSummary[]> {
  const { plantingId = null } = filter
  return db.getAllAsync<TaskSummary>(
    `SELECT task.*, planting.crop, plot.name AS plot_name
     FROM tasks task JOIN plantings planting ON planting.id = task.planting_id JOIN plots plot ON plot.id = planting.plot_id
     WHERE task.deleted_at IS NULL AND task.done_on IS NULL
       AND planting.deleted_at IS NULL AND planting.ended_on IS NULL
       AND (? IS NULL OR task.planting_id = ?)
     ORDER BY task.date, task.created_at, task.rowid`,
    [plantingId, plantingId]
  )
}

export async function getTask(db: SQLiteDatabase, id: string): Promise<Task | null> {
  return db.getFirstAsync<Task>(
    'SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL AND done_on IS NULL',
    id
  )
}

async function writeTask(db: SQLiteDatabase, task: Task, t: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO tasks
       (id, planting_id, title, type, date, day, every_days, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title, type = excluded.type, date = excluded.date, day = excluded.day,
       every_days = excluded.every_days, updated_at = excluded.updated_at`,
    [task.id, task.planting_id, task.title, task.type, task.date, task.day, task.every_days, t, t]
  )
}

export async function saveTask(db: SQLiteDatabase, task: Task): Promise<void> {
  await writeTask(db, task, now())
}

async function markDone(
  db: SQLiteDatabase,
  { id, nextId }: DoneTask,
  date: string,
  t: string
): Promise<void> {
  const r = await db.runAsync(
    `UPDATE tasks SET done_on = ?, updated_at = ?
     WHERE id = ? AND done_on IS NULL AND deleted_at IS NULL`,
    [date, t, id]
  )
  if (r.changes === 0) return // it was already done: do not create another repetition
  await db.runAsync(
    `INSERT INTO tasks (id, planting_id, title, type, date, every_days, created_at, updated_at)
     SELECT ?, planting_id, title, type, date(?, '+' || every_days || ' days'), every_days, ?, ?
     FROM tasks WHERE id = ? AND every_days IS NOT NULL`,
    [nextId, date, t, t, id]
  )
}

export async function completeTask(
  db: SQLiteDatabase,
  task: DoneTask,
  date: string
): Promise<void> {
  await db.withTransactionAsync(() => markDone(db, task, date, now()))
}

export async function deleteTask(db: SQLiteDatabase, id: string): Promise<void> {
  const t = now()
  await db.runAsync('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?', [t, t, id])
}

/* Sales */

export async function listSales(db: SQLiteDatabase, plantingId: string): Promise<Sale[]> {
  return db.getAllAsync<Sale>(
    `SELECT * FROM sales WHERE planting_id = ? AND deleted_at IS NULL
     ORDER BY date DESC, created_at DESC`,
    plantingId
  )
}

export async function getSale(db: SQLiteDatabase, id: string): Promise<Sale | null> {
  return db.getFirstAsync<Sale>('SELECT * FROM sales WHERE id = ? AND deleted_at IS NULL', id)
}

export async function saveSale(db: SQLiteDatabase, sale: Sale): Promise<void> {
  const t = now()
  await db.runAsync(
    `INSERT INTO sales
       (id, planting_id, date, quantity, unit, value, owed, due_on, buyer, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       date = excluded.date, quantity = excluded.quantity, unit = excluded.unit,
       value = excluded.value, owed = excluded.owed, due_on = excluded.due_on, buyer = excluded.buyer,
       notes = excluded.notes, updated_at = excluded.updated_at`,
    [
      sale.id,
      sale.planting_id,
      sale.date,
      sale.quantity,
      sale.unit,
      sale.value,
      sale.owed,
      sale.due_on,
      sale.buyer,
      sale.notes,
      t,
      t,
    ]
  )
}

export async function deleteSale(db: SQLiteDatabase, id: string): Promise<void> {
  const t = now()
  await db.runAsync('UPDATE sales SET deleted_at = ?, updated_at = ? WHERE id = ?', [t, t, id])
}

export type Price = { crop: string, date: string, unit: string, price: number }

/** What was paid for each unit in every sale that says how much was sold, newest first. */
export async function listPrices(db: SQLiteDatabase): Promise<Price[]> {
  return db.getAllAsync<Price>(
    `SELECT planting.crop, sale.date, sale.unit, sale.value / sale.quantity AS price
     FROM sales sale JOIN plantings planting ON planting.id = sale.planting_id
     WHERE sale.quantity > 0 AND sale.unit IS NOT NULL
       AND sale.deleted_at IS NULL AND planting.deleted_at IS NULL
     ORDER BY sale.date DESC, sale.created_at DESC`
  )
}

/* Budget */

/** Something the person expects to spend money on. */
export type BudgetItem = {
  id: string
  planting_id: string
  /** Same types as the activities, to compare it with what was spent. */
  type: string
  detail: string | null
  quantity: number | null
  unit: string | null
  /** Of each unit, or the total when there is no quantity. */
  price: number
}

export async function listBudget(db: SQLiteDatabase, plantingId: string): Promise<BudgetItem[]> {
  return db.getAllAsync<BudgetItem>(
    `SELECT * FROM budget_items WHERE planting_id = ? AND deleted_at IS NULL
     ORDER BY created_at, rowid`,
    plantingId
  )
}

export async function getBudgetItem(db: SQLiteDatabase, id: string): Promise<BudgetItem | null> {
  return db.getFirstAsync<BudgetItem>(
    'SELECT * FROM budget_items WHERE id = ? AND deleted_at IS NULL',
    id
  )
}

export async function saveBudgetItem(db: SQLiteDatabase, item: BudgetItem): Promise<void> {
  const t = now()
  await db.runAsync(
    `INSERT INTO budget_items
       (id, planting_id, type, detail, quantity, unit, price, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       type = excluded.type, detail = excluded.detail, quantity = excluded.quantity,
       unit = excluded.unit, price = excluded.price, updated_at = excluded.updated_at`,
    [item.id, item.planting_id, item.type, item.detail, item.quantity, item.unit, item.price, t, t]
  )
}

/** Writes the first items of a budget. If it already has some it does nothing: tapping twice is safe. */
export async function startBudget(
  db: SQLiteDatabase,
  plantingId: string,
  items: BudgetItem[]
): Promise<void> {
  await db.withTransactionAsync(async () => {
    if ((await listBudget(db, plantingId)).length > 0) return
    for (const item of items) await saveBudgetItem(db, item)
  })
}

export async function deleteBudgetItem(db: SQLiteDatabase, id: string): Promise<void> {
  const t = now()
  await db.runAsync('UPDATE budget_items SET deleted_at = ?, updated_at = ? WHERE id = ?', [
    t,
    t,
    id,
  ])
}

export async function saveExpectedHarvest(
  db: SQLiteDatabase,
  plantingId: string,
  expected: ExpectedHarvest
): Promise<void> {
  await db.runAsync(
    `UPDATE plantings SET expected_quantity = ?, expected_unit = ?, expected_price = ?, updated_at = ?
     WHERE id = ?`,
    [
      expected.expected_quantity,
      expected.expected_unit,
      expected.expected_price,
      now(),
      plantingId,
    ]
  )
}

/* Store */

export type Supply = {
  id: string
  name: string
  /** The activity type it is used in. See `SUPPLY_TYPES`. */
  type: string
  unit: string
}
export type SupplySummary = Supply & {
  /** How much is left. */
  stock: number
  /** What was paid for what is left. */
  value: number
}

export type StockEntry = {
  id: string
  supply_id: string
  kind: 'purchase' | 'loss'
  date: string
  quantity: number
  /** What was paid. For a loss, `saveStockEntry` works it out. */
  cost: number
  /** The part of a purchase that has not been paid yet, or `null`. */
  owed: number | null
  /** When that should be paid, or `null`. */
  due_on: string | null
  /** Where it was bought, or why it was lost. */
  detail: string | null
}

const SELECT_SUPPLY = `
  SELECT * FROM (
    SELECT supply.*,
      ROUND(
        COALESCE((SELECT SUM(CASE kind WHEN 'purchase' THEN quantity ELSE -quantity END)
          FROM stock_entries WHERE supply_id = supply.id AND deleted_at IS NULL), 0)
        - COALESCE((SELECT SUM(quantity) FROM activities
          WHERE supply_id = supply.id AND deleted_at IS NULL), 0), 6) AS stock,
      COALESCE((SELECT SUM(CASE kind WHEN 'purchase' THEN cost ELSE -cost END)
        FROM stock_entries WHERE supply_id = supply.id AND deleted_at IS NULL), 0)
      - COALESCE((SELECT SUM(supply_cost) FROM activities
        WHERE supply_id = supply.id AND deleted_at IS NULL), 0) AS value
    FROM supplies supply WHERE supply.deleted_at IS NULL
  )`

/** What is left first, then what ran out. */
export async function listSupplies(db: SQLiteDatabase): Promise<SupplySummary[]> {
  return db.getAllAsync<SupplySummary>(
    `${SELECT_SUPPLY} ORDER BY stock <= 0, name COLLATE NOCASE, created_at`
  )
}

export async function getSupply(db: SQLiteDatabase, id: string): Promise<SupplySummary | null> {
  return db.getFirstAsync<SupplySummary>(`${SELECT_SUPPLY} WHERE id = ?`, id)
}

/** Works out again what each use of a supply cost. Runs inside a transaction. */
async function recost(db: SQLiteDatabase, supplyId: string, t: string): Promise<void> {
  const purchases = await db.getAllAsync<{ quantity: number, cost: number }>(
    `SELECT quantity, cost FROM stock_entries
     WHERE supply_id = ? AND kind = 'purchase' AND deleted_at IS NULL
     ORDER BY date, created_at, id`,
    supplyId
  )
  const uses = await db.getAllAsync<{
    kind: 'activity' | 'loss'
    id: string
    quantity: number
    cost: number | null
  }>(
    `SELECT 'activity' AS kind, id, quantity, supply_cost AS cost, date, created_at FROM activities
       WHERE supply_id = ? AND deleted_at IS NULL
     UNION ALL
     SELECT 'loss', id, quantity, cost, date, created_at FROM stock_entries
       WHERE supply_id = ? AND kind = 'loss' AND deleted_at IS NULL
     ORDER BY date, created_at, id`,
    [supplyId, supplyId]
  )
  const costs = allocateCosts(
    purchases,
    uses.map((use) => use.quantity)
  )
  for (const [i, use] of uses.entries()) {
    if (use.cost === costs[i]) continue
    if (use.kind === 'activity') {
      await db.runAsync(
        `UPDATE activities SET cost = COALESCE(cost, 0) - COALESCE(supply_cost, 0) + ?, supply_cost = ?,
           updated_at = ? WHERE id = ?`,
        [costs[i], costs[i], t, use.id]
      )
    } else {
      await db.runAsync('UPDATE stock_entries SET cost = ?, updated_at = ? WHERE id = ?', [
        costs[i],
        t,
        use.id,
      ])
    }
  }
}

export async function recostSupplies(db: SQLiteDatabase): Promise<void> {
  const t = now()
  for (const { id } of await listSupplies(db)) await recost(db, id, t)
}

/**
 * Runs a write that may move the stock of those supplies and updates their costs. Throws, so that the
 * transaction is undone, if more would be used than was bought. Runs inside a transaction.
 */
async function changeStock(
  db: SQLiteDatabase,
  supplies: (string | null)[],
  t: string,
  write: () => Promise<void>
): Promise<void> {
  const ids = [...new Set(supplies)].filter((id) => id !== null)
  const before = new Map<string, number>()
  for (const id of ids) before.set(id, (await getSupply(db, id))?.stock ?? 0)
  await write()
  for (const id of ids) {
    await recost(db, id, t)
    const supply = await getSupply(db, id)
    // If it was already short, for example after joining two backups, improving it is allowed.
    if (supply && supply.stock < -NOTHING && supply.stock < (before.get(id) ?? 0)) {
      throw new Error(
        `En la bodega faltarían ${formatNumber(-supply.stock)} ${supply.unit} de ${supply.name}.`
      )
    }
  }
}

export async function saveSupply(db: SQLiteDatabase, supply: Supply): Promise<void> {
  const t = now()
  await db.runAsync(
    `INSERT INTO supplies (id, name, type, unit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, type = excluded.type, unit = excluded.unit,
       updated_at = excluded.updated_at`,
    [supply.id, supply.name, supply.type, supply.unit, t, t]
  )
}

/** What was already used keeps its cost in each planting. What was left is gone. */
export async function deleteSupply(db: SQLiteDatabase, id: string): Promise<void> {
  const t = now()
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE activities SET supply_id = NULL, supply_cost = NULL, updated_at = ? WHERE supply_id = ?',
      [t, id]
    )
    await db.runAsync(
      `UPDATE stock_entries SET deleted_at = ?, updated_at = ?
       WHERE supply_id = ? AND deleted_at IS NULL`,
      [t, t, id]
    )
    await db.runAsync('UPDATE supplies SET deleted_at = ?, updated_at = ? WHERE id = ?', [t, t, id])
  })
}

export async function getStockEntry(db: SQLiteDatabase, id: string): Promise<StockEntry | null> {
  return db.getFirstAsync<StockEntry>(
    'SELECT * FROM stock_entries WHERE id = ? AND deleted_at IS NULL',
    id
  )
}

/** Saves a purchase or a loss, and with it the supply when it is new. */
export async function saveStockEntry(
  db: SQLiteDatabase,
  entry: StockEntry,
  newSupply?: Supply
): Promise<void> {
  const t = now()
  await db.withTransactionAsync(async () => {
    if (newSupply) await saveSupply(db, newSupply)
    await changeStock(db, [entry.supply_id], t, async () => {
      await db.runAsync(
        `INSERT INTO stock_entries
           (id, supply_id, kind, date, quantity, cost, owed, due_on, detail, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           date = excluded.date, quantity = excluded.quantity, cost = excluded.cost,
           owed = excluded.owed, due_on = excluded.due_on, detail = excluded.detail,
           updated_at = excluded.updated_at`,
        [
          entry.id,
          entry.supply_id,
          entry.kind,
          entry.date,
          entry.quantity,
          entry.cost,
          entry.owed,
          entry.due_on,
          entry.detail,
          t,
          t,
        ]
      )
    })
  })
}

export async function deleteStockEntry(
  db: SQLiteDatabase,
  { id, supply_id }: Pick<StockEntry, 'id' | 'supply_id'>
): Promise<void> {
  const t = now()
  await db.withTransactionAsync(() =>
    changeStock(db, [supply_id], t, async () => {
      await db.runAsync('UPDATE stock_entries SET deleted_at = ?, updated_at = ? WHERE id = ?', [
        t,
        t,
        id,
      ])
    })
  )
}

export type Movement = {
  kind: StockEntry['kind'] | 'use'
  id: string
  date: string
  quantity: number
  cost: number
  detail: string | null
  crop: string | null
  plot_name: string | null
}

/** Everything that came in and out of a supply, newest first. */
export async function listMovements(db: SQLiteDatabase, supplyId: string): Promise<Movement[]> {
  return db.getAllAsync<Movement>(
    `SELECT kind, id, date, quantity, cost, detail, NULL AS crop, NULL AS plot_name, created_at
       FROM stock_entries WHERE supply_id = ? AND deleted_at IS NULL
     UNION ALL
     SELECT 'use', activity.id, activity.date, activity.quantity, activity.supply_cost, NULL,
       planting.crop, plot.name, activity.created_at
     FROM activities activity JOIN plantings planting ON planting.id = activity.planting_id
       JOIN plots plot ON plot.id = planting.plot_id
     WHERE activity.supply_id = ? AND activity.deleted_at IS NULL
     ORDER BY date DESC, created_at DESC`,
    [supplyId, supplyId]
  )
}

/* Settings of this phone */

export async function readSetting(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    key
  )
  return row?.value ?? null
}

export async function saveSetting(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value]
  )
}

/* Forecast: saved by zone to read it offline. Stored in the settings because it expires in days. */

export async function saveForecast(db: SQLiteDatabase, zone: string, p: Forecast): Promise<void> {
  await saveSetting(db, `forecast:${zone}`, JSON.stringify(p))
}

/** Without a zone, the last one downloaded. */
export async function readForecast(
  db: SQLiteDatabase,
  zone: string | null = null
): Promise<Forecast | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM settings WHERE key LIKE 'forecast:%' AND (? IS NULL OR key = 'forecast:' || ?)
     ORDER BY json_extract(value, '$.saved') DESC LIMIT 1`,
    [zone, zone]
  )
  return row ? (JSON.parse(row.value) as Forecast) : null
}
