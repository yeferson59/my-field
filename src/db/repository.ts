import type { SQLiteDatabase } from 'expo-sqlite'

import type { Forecast } from '../lib/forecast.ts'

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
  notes: string | null
}
export type PlantingSummary = Planting & {
  plot_name: string
  total_cost: number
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
  cost: number | null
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
       WHERE planting.plot_id = plot.id AND planting.deleted_at IS NULL AND planting.ended_on IS NULL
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

/** Active ones first, and the newest first within each group. */
export async function listPlantings(db: SQLiteDatabase): Promise<PlantingSummary[]> {
  return db.getAllAsync<PlantingSummary>(
    `${SELECT_PLANTING} ORDER BY planting.ended_on IS NOT NULL, planting.planted_on DESC, planting.created_at DESC`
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
         (id, plot_id, crop, variety, planted_on, ended_on, days_to_harvest, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         plot_id = excluded.plot_id, crop = excluded.crop, variety = excluded.variety,
         planted_on = excluded.planted_on, ended_on = excluded.ended_on,
         days_to_harvest = excluded.days_to_harvest, notes = excluded.notes,
         updated_at = excluded.updated_at`,
      [
        planting.id,
        planting.plot_id,
        planting.crop,
        planting.variety,
        planting.planted_on,
        planting.ended_on,
        planting.days_to_harvest,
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
    for (const table of ['tasks', 'sales']) {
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
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO activities
         (id, planting_id, type, date, detail, quantity, unit, cost, waiting_days, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         planting_id = excluded.planting_id, type = excluded.type, date = excluded.date,
         detail = excluded.detail, quantity = excluded.quantity, unit = excluded.unit,
         cost = excluded.cost, waiting_days = excluded.waiting_days, notes = excluded.notes,
         updated_at = excluded.updated_at`,
      [
        activity.id,
        activity.planting_id,
        activity.type,
        activity.date,
        activity.detail,
        activity.quantity,
        activity.unit,
        activity.cost,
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
  })
}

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

/** Expenses by year and activity type, and sales by year (`type` is `null`). */
export type Transaction = { year: string, type: string | null, value: number }

export async function listTransactions(db: SQLiteDatabase): Promise<Transaction[]> {
  return db.getAllAsync<Transaction>(
    `SELECT substr(date, 1, 4) AS year, type, SUM(cost) AS value FROM activities
       WHERE cost > 0 AND deleted_at IS NULL GROUP BY 1, 2
     UNION ALL
     SELECT substr(date, 1, 4), NULL, SUM(value) FROM sales WHERE deleted_at IS NULL GROUP BY 1`
  )
}

export type Harvested = { planting_id: string, unit: string | null, quantity: number }

/** Kilos, sacks, etc. harvested per planting, added up by unit. */
export async function listHarvested(
  db: SQLiteDatabase,
  plantingId: string | null = null
): Promise<Harvested[]> {
  return db.getAllAsync<Harvested>(
    `SELECT planting_id, unit, SUM(quantity) AS quantity FROM activities
     WHERE type = 'harvest' AND quantity > 0 AND deleted_at IS NULL
       AND (? IS NULL OR planting_id = ?)
     GROUP BY planting_id, unit ORDER BY unit`,
    [plantingId, plantingId]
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
       (id, planting_id, date, quantity, unit, value, buyer, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       date = excluded.date, quantity = excluded.quantity, unit = excluded.unit,
       value = excluded.value, buyer = excluded.buyer, notes = excluded.notes,
       updated_at = excluded.updated_at`,
    [
      sale.id,
      sale.planting_id,
      sale.date,
      sale.quantity,
      sale.unit,
      sale.value,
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
