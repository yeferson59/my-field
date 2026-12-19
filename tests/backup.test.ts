import { strToU8, zipSync } from 'fflate'
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { countRecords, mergeBackup, readBackup, validateBackup } from '../src/db/backup.ts'
import * as repo from '../src/db/repository.ts'
import { migrate, MIGRATIONS, prepareDatabase } from '../src/db/schema.ts'
import { openBackupZip, packBackup } from '../src/lib/backup-zip.ts'
import { openTestDb } from './db.ts'

const PHOTO = '0b8f3c1e-5a52-4b1d-9c55-1f2e3d4c5b6a.jpg'
const PHOTO2 = '1b8f3c1e-5a52-4b1d-9c55-1f2e3d4c5b6a.jpg'
const OLD = '2026-01-01T00:00:00.000Z'

async function createDb(): Promise<any> {
  const db = openTestDb()
  await prepareDatabase(db)
  return db
}
/** Database as the first version of the app left it, with data. */
async function createV1Db(): Promise<any> {
  const db = openTestDb()
  await migrate(db, 1)
  await db.execAsync(`
    INSERT INTO lotes (id, nombre, creado_en, actualizado_en) VALUES ('l1', 'La loma', '${OLD}', '${OLD}');
    INSERT INTO siembras (id, lote_id, cultivo, fecha_siembra, creado_en, actualizado_en) VALUES ('s1', 'l1', 'Maíz', '2026-01-01', '${OLD}', '${OLD}');
    INSERT INTO actividades (id, siembra_id, tipo, fecha, costo, creado_en, actualizado_en) VALUES ('a1', 's1', 'abono', '2026-01-20', 5000, '${OLD}', '${OLD}');
    INSERT INTO fotos (id, actividad_id, archivo, creado_en) VALUES ('f1', 'a1', '${PHOTO}', '${OLD}');`)
  return db
}
async function updatedV1Db(): Promise<any> {
  const db = await createV1Db()
  await prepareDatabase(db)
  return db
}
/** What versions 1 to 5 of the app wrote to the file, with Spanish names. */
async function oldBackup(db: any, version: number): Promise<any> {
  const tablas: Record<string, unknown[]> = {}
  for (const table of ['lotes', 'siembras', 'actividades', 'fotos', 'tareas', 'ventas', 'lluvias']) {
    const exists = await db.getFirstAsync('SELECT 1 FROM sqlite_master WHERE name = ?', table)
    if (exists) tablas[table] = await db.getAllAsync(`SELECT * FROM ${table}`)
  }
  return JSON.parse(JSON.stringify({ app: 'mi-campo', version, creada_en: OLD, tablas }))
}
/** Database as version 5 left it, the last one with Spanish names, with something in every table. */
async function createV5Db(): Promise<any> {
  const db = await createV1Db()
  await migrate(db, 5)
  await db.execAsync(`
    UPDATE lotes SET altura = 1540, region = 'andina', contorno = '[[5,-73],[5,-73.1],[5.1,-73]]', notas = 'Con cerca', area = 1.5;
    UPDATE siembras SET variedad = 'ICA V-305', dias_cosecha = 120, notas = 'En el riego bajo';
    UPDATE actividades SET detalle = 'abono de riego', cantidad = 2, unidad = 'bultos', notas = 'fecha y valor';
    INSERT INTO actividades (id, siembra_id, tipo, fecha, dias_espera, creado_en, actualizado_en) VALUES
      ('a2', 's1', 'fumigacion', '2026-02-01', 14, '${OLD}', '${OLD}'), ('a3', 's1', 'riego', '2026-02-02', NULL, '${OLD}', '${OLD}'),
      ('a4', 's1', 'deshierbe', '2026-02-03', NULL, '${OLD}', '${OLD}'), ('a5', 's1', 'poda', '2026-02-04', NULL, '${OLD}', '${OLD}'),
      ('a6', 's1', 'observacion', '2026-02-05', NULL, '${OLD}', '${OLD}'), ('a7', 's1', 'cosecha', '2026-02-06', NULL, '${OLD}', '${OLD}'),
      ('a8', 's1', 'otra', '2026-02-07', NULL, '${OLD}', '${OLD}');
    INSERT INTO actividades (id, siembra_id, tipo, fecha, creado_en, actualizado_en, eliminado_en) VALUES ('a9', 's1', 'riego', '2026-02-08', '${OLD}', '${OLD}', '${OLD}');
    INSERT INTO tareas (id, siembra_id, titulo, tipo, fecha, dia, cada_dias, creado_en, actualizado_en) VALUES ('t1', 's1', 'Revisar', 'observacion', '2026-02-10', 40, 15, '${OLD}', '${OLD}');
    INSERT INTO ventas (id, siembra_id, fecha, cantidad, unidad, valor, comprador, creado_en, actualizado_en) VALUES ('v1', 's1', '2026-03-01', 3, 'kg', 9000, 'Ana', '${OLD}', '${OLD}');
    INSERT INTO lluvias (id, lote_id, fecha, mm, creado_en, actualizado_en) VALUES ('m1', 'l1', '2026-02-03', 12.5, '${OLD}', '${OLD}');
    INSERT INTO ajustes (clave, valor) VALUES ('ultima_copia', '2026-02-01'),
      ('pronostico:4.6,-74.1', '{"guardado":"${OLD}","dias":[{"fecha":"2026-01-01","mm":12,"probabilidad":80,"cuando":"la tarde"}]}');`)
  return db
}
const ACTIVITY_TYPES = ['fertilizer', 'spraying', 'irrigation', 'weeding', 'pruning', 'observation', 'harvest', 'other']

async function assertV5Data(db: any) {
  const plot = (await repo.getPlot(db, 'l1'))!
  assert.deepEqual(
    [plot.name, plot.area, plot.area_unit, plot.elevation, plot.region, plot.outline, plot.notes],
    ['La loma', 1.5, 'ha', 1540, 'andean', '[[5,-73],[5,-73.1],[5.1,-73]]', 'Con cerca']
  )
  const planting = (await repo.getPlanting(db, 's1'))!
  assert.deepEqual(
    [planting.crop, planting.variety, planting.planted_on, planting.days_to_harvest, planting.notes, planting.plot_name],
    ['Maíz', 'ICA V-305', '2026-01-01', 120, 'En el riego bajo', 'La loma']
  )
  assert.deepEqual([planting.total_cost, planting.total_sales, planting.harvest_from], [5000, 9000, '2026-02-15'])
  const { activity, photos } = (await repo.getActivity(db, 'a1'))!
  assert.deepEqual(
    [activity.detail, activity.quantity, activity.unit, activity.notes, photos[0].file],
    ['abono de riego', 2, 'bultos', 'fecha y valor', PHOTO]
  )
  const activities = await repo.listActivities(db)
  assert.deepEqual(activities.map((a) => a.type).reverse(), ACTIVITY_TYPES)
  const { title, type, date, day, every_days } = (await repo.getTask(db, 't1'))!
  assert.deepEqual([title, type, date, day, every_days], ['Revisar', 'observation', '2026-02-10', 40, 15])
  const sale = (await repo.getSale(db, 'v1'))!
  assert.deepEqual([sale.quantity, sale.unit, sale.value, sale.buyer], [3, 'kg', 9000, 'Ana'])
  assert.deepEqual(
    (await repo.listRainReadings(db)).map((r) => [r.date, r.mm, r.plot_name]),
    [['2026-02-03', 12.5, 'La loma']]
  )
}
const sourceOf = (b: Uint8Array) => ({
  size: b.length,
  read: async (start: number, length: number) => b.slice(start, start + length),
})
async function pack(db: any, photos: Record<string, Uint8Array> = {}) {
  const chunks: Uint8Array[] = []
  const r = await packBackup(
    await readBackup(db),
    async (n) => photos[n] ?? null,
    async (t) => void chunks.push(t)
  )
  return { ...r, zip: new Uint8Array(Buffer.concat(chunks)) }
}

test('updating the app keeps the data of the previous version', async () => {
  const db = await createV1Db()
  await prepareDatabase(db)
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, MIGRATIONS.length)
  const planting = (await repo.getPlanting(db, 's1'))!
  assert.deepEqual([planting.crop, planting.total_cost, planting.days_to_harvest], ['Maíz', 5000, null])
  assert.equal((await repo.getActivity(db, 'a1'))!.photos.length, 1)
})

test('version 6 renames everything to English without losing data', async () => {
  const db = await createV5Db()
  await prepareDatabase(db)
  await assertV5Data(db)
  assert.equal(await repo.readSetting(db, 'last_backup'), '2026-02-01')
  assert.deepEqual(await repo.readForecast(db, '4.6,-74.1'), {
    saved: OLD,
    days: [{ date: '2026-01-01', mm: 12, probability: 80, when: 'la tarde' }],
  })
  const names = await db.getAllAsync(
    "SELECT m.name || ' ' || COALESCE(c.name, '') AS name FROM sqlite_master m LEFT JOIN pragma_table_info(m.name) c"
  )
  const spanish = /lote|siembra|actividad|foto|tarea|venta|lluvia|ajuste|nombre|fecha|tipo|_en\b|valor|clave/
  assert.deepEqual(
    names.filter((n: any) => spanish.test(n.name.replace('photo', ''))),
    []
  )
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), [])
})

test('a backup restored on another phone brings everything, photos included', async () => {
  const first = await createV1Db()
  await prepareDatabase(first)
  await repo.saveTask(first, {
    id: 't1',
    planting_id: 's1',
    title: 'Regar',
    type: 'irrigation',
    date: '2026-02-01',
    day: null,
    every_days: 3,
  })
  await repo.saveSale(first, {
    id: 'v1',
    planting_id: 's1',
    date: '2026-02-02',
    quantity: null,
    unit: null,
    value: 9000,
    buyer: 'Ñoño "el de la plaza"',
    notes: null,
  })
  await repo.saveRainReading(first, { id: 'm1', plot_id: 'l1', date: '2026-02-03', mm: 12.5 })
  // Bytes with zip signatures inside: they must not confuse the reader.
  const photo = new Uint8Array(200_000).map((_, i) => (i * 31) % 256)
  photo.set([0x50, 0x4b, 0x07, 0x08, 0x50, 0x4b, 0x01, 0x02, 0x50, 0x4b, 0x05, 0x06], 5000)
  const { zip, photos, missing } = await pack(first, { [PHOTO]: photo })
  assert.deepEqual([photos, missing], [1, 0])

  const second = await createDb()
  const opened = await openBackupZip(sourceOf(zip))
  assert.deepEqual(await opened.photos[0].read(), photo)
  await mergeBackup(second, openTestDb(), opened.backup)
  assert.deepEqual((await readBackup(second)).tables, (await readBackup(first)).tables)

  assert.equal((await repo.listRainReadings(second))[0].mm, 12.5)
  await mergeBackup(second, openTestDb(), opened.backup) // repeating it does not duplicate
  assert.equal((await repo.listActivities(second)).length, 1)
})

test('a backup from an older version can be restored', async () => {
  const v1 = validateBackup(await oldBackup(await createV1Db(), 1))
  const first = await createDb()
  await mergeBackup(first, openTestDb(), v1)
  assert.equal((await repo.getPlanting(first, 's1'))!.total_cost, 5000)

  const v5 = validateBackup(await oldBackup(await createV5Db(), 5))
  assert.equal(v5.created_at, OLD)
  assert.deepEqual([countRecords(v5, 'plantings'), countRecords(v5, 'activities')], [1, 8])
  const second = await createDb()
  await mergeBackup(second, openTestDb(), v5)
  await assertV5Data(second)
  assert.equal(countRecords(await readBackup(second), 'activities'), 8)
})

test('restoring an old backup does not overwrite newer data or bring back deleted data', async () => {
  const db = await createV1Db()
  await prepareDatabase(db)
  const backup = await readBackup(db)
  await repo.savePlot(db, {
    id: 'l1',
    name: 'La loma grande',
    area: 2,
    area_unit: 'ha',
    lat: null,
    lon: null,
    elevation: null,
    outline: null,
    region: null,
    notes: null,
  })
  await repo.savePlanting(db, {
    id: 's2',
    plot_id: 'l1',
    crop: 'Yuca',
    variety: null,
    planted_on: '2026-03-01',
    ended_on: null,
    days_to_harvest: null,
    planned: 0,
    notes: null,
  })
  await repo.deleteActivity(db, 'a1')
  await mergeBackup(db, openTestDb(), backup)
  assert.equal((await repo.getPlot(db, 'l1'))!.name, 'La loma grande')
  assert.equal((await repo.listPlantings(db)).length, 2)
  assert.equal((await repo.listActivities(db)).length, 0)
})

test('if the backup has invalid data, the phone stays as it was', async () => {
  const db = await createV1Db()
  await prepareDatabase(db)
  const before = (await readBackup(db)).tables
  const backup = await readBackup(db)
  backup.tables.plots = [
    { ...backup.tables.plots[0], id: 'l9', name: 'Nuevo' },
    { id: 'l8', name: null },
  ]
  await assert.rejects(mergeBackup(db, openTestDb(), backup))
  assert.deepEqual((await readBackup(db)).tables, before)
})

test('ignores made-up columns and dangerous photo paths', async () => {
  const backup = await oldBackup(await createV1Db(), 1)
  backup.tablas.lotes[0]['nombre) VALUES (1); DROP TABLE lotes; --'] = 'x'
  const zip = zipSync({
    'datos.json': strToU8(JSON.stringify(backup)),
    [`fotos/${PHOTO2}`]: new Uint8Array([1]),
    'fotos/../../campo.db': new Uint8Array([1]),
    '../fuera.jpg': new Uint8Array([1]),
  })
  const opened = await openBackupZip(sourceOf(zip))
  assert.deepEqual(
    opened.photos.map((f) => f.file),
    [PHOTO2]
  )
  const db = await createDb()
  await mergeBackup(db, openTestDb(), opened.backup)
  assert.equal((await repo.listPlots(db)).length, 1)
})

test('explains when the file is not usable', async () => {
  const { zip } = await pack(await updatedV1Db())
  await assert.rejects(openBackupZip(sourceOf(zip.slice(0, zip.length - 40))), /dañado o incompleto/)
  await assert.rejects(openBackupZip(sourceOf(strToU8('hola'))), /dañado o incompleto/)
  await assert.rejects(openBackupZip(sourceOf(zipSync({ 'otro.txt': strToU8('x') }))), /no es una copia/)
  assert.throws(() => validateBackup({ app: 'mi-campo', version: 99, tables: {} }), /versión más nueva/)
})

test('reports a missing photo and backs up the rest', async () => {
  const r = await pack(await updatedV1Db())
  assert.deepEqual([r.photos, r.missing], [0, 1])
  assert.equal((await openBackupZip(sourceOf(r.zip))).backup.tables.plots.length, 1)
})
