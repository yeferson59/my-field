import type { SQLiteDatabase } from 'expo-sqlite'

/**
 * Each item is a version of the database. Never edit a published migration: add another one at the
 * end, because the phone may hold data from an older version. That is why versions 1 to 5 are still
 * in Spanish: version 6 renames everything to English.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE lotes (
    id TEXT PRIMARY KEY NOT NULL,
    nombre TEXT NOT NULL,
    area REAL,
    unidad_area TEXT NOT NULL DEFAULT 'ha',
    lat REAL,
    lon REAL,
    notas TEXT,
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL,
    eliminado_en TEXT
  );

  CREATE TABLE siembras (
    id TEXT PRIMARY KEY NOT NULL,
    lote_id TEXT NOT NULL REFERENCES lotes(id),
    cultivo TEXT NOT NULL,
    variedad TEXT,
    fecha_siembra TEXT NOT NULL,
    fecha_fin TEXT,
    notas TEXT,
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL,
    eliminado_en TEXT
  );
  CREATE INDEX idx_siembras_lote ON siembras(lote_id);

  CREATE TABLE actividades (
    id TEXT PRIMARY KEY NOT NULL,
    siembra_id TEXT NOT NULL REFERENCES siembras(id),
    tipo TEXT NOT NULL,
    fecha TEXT NOT NULL,
    detalle TEXT,
    cantidad REAL,
    unidad TEXT,
    costo REAL,
    notas TEXT,
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL,
    eliminado_en TEXT
  );
  CREATE INDEX idx_actividades_siembra ON actividades(siembra_id, fecha);

  CREATE TABLE fotos (
    id TEXT PRIMARY KEY NOT NULL,
    actividad_id TEXT NOT NULL REFERENCES actividades(id),
    archivo TEXT NOT NULL,
    creado_en TEXT NOT NULL,
    eliminado_en TEXT
  );
  CREATE INDEX idx_fotos_actividad ON fotos(actividad_id);
  `,
  `
  ALTER TABLE siembras ADD COLUMN dias_cosecha INTEGER;

  -- dia: días desde la siembra si la fecha sale de ahí; NULL si la eligió la persona.
  CREATE TABLE tareas (
    id TEXT PRIMARY KEY NOT NULL,
    siembra_id TEXT NOT NULL REFERENCES siembras(id),
    titulo TEXT NOT NULL,
    tipo TEXT NOT NULL,
    fecha TEXT NOT NULL,
    dia INTEGER,
    cada_dias INTEGER,
    hecha_en TEXT,
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL,
    eliminado_en TEXT
  );
  CREATE INDEX idx_tareas_siembra ON tareas(siembra_id, fecha);

  CREATE TABLE ventas (
    id TEXT PRIMARY KEY NOT NULL,
    siembra_id TEXT NOT NULL REFERENCES siembras(id),
    fecha TEXT NOT NULL,
    cantidad REAL,
    unidad TEXT,
    valor REAL NOT NULL,
    comprador TEXT,
    notas TEXT,
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL,
    eliminado_en TEXT
  );
  CREATE INDEX idx_ventas_siembra ON ventas(siembra_id, fecha);

  -- Datos de este teléfono (no van en la copia de seguridad).
  CREATE TABLE ajustes (clave TEXT PRIMARY KEY NOT NULL, valor TEXT NOT NULL);
  `,
  `
  -- altura: metros sobre el nivel del mar. contorno: esquinas medidas, JSON [[lat, lon], ...].
  ALTER TABLE lotes ADD COLUMN altura REAL;
  ALTER TABLE lotes ADD COLUMN contorno TEXT;
  ALTER TABLE lotes ADD COLUMN region TEXT;
  `,
  `
  -- Días que hay que esperar para cosechar después de fumigar (período de carencia de la etiqueta).
  ALTER TABLE actividades ADD COLUMN dias_espera INTEGER;
  `,
  `
  -- Lo que la persona mide en su pluviómetro. Puede haber varias medidas en un día: se suman.
  CREATE TABLE lluvias (
    id TEXT PRIMARY KEY NOT NULL,
    lote_id TEXT NOT NULL REFERENCES lotes(id),
    fecha TEXT NOT NULL,
    mm REAL NOT NULL,
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL,
    eliminado_en TEXT
  );
  CREATE INDEX idx_lluvias_lote ON lluvias(lote_id, fecha);
  `,
  `
  -- All names in English. Only names and internal codes change, never what the person wrote.
  ALTER TABLE lotes RENAME TO plots;
  ALTER TABLE plots RENAME COLUMN nombre TO name;
  ALTER TABLE plots RENAME COLUMN unidad_area TO area_unit;
  ALTER TABLE plots RENAME COLUMN notas TO notes;
  ALTER TABLE plots RENAME COLUMN altura TO elevation;
  ALTER TABLE plots RENAME COLUMN contorno TO outline;
  ALTER TABLE plots RENAME COLUMN creado_en TO created_at;
  ALTER TABLE plots RENAME COLUMN actualizado_en TO updated_at;
  ALTER TABLE plots RENAME COLUMN eliminado_en TO deleted_at;
  UPDATE plots SET region = CASE region
    WHEN 'andina' THEN 'andean' WHEN 'caribe' THEN 'caribbean'
    WHEN 'pacifica' THEN 'pacific' WHEN 'oriental' THEN 'eastern' ELSE region END;

  ALTER TABLE siembras RENAME TO plantings;
  ALTER TABLE plantings RENAME COLUMN lote_id TO plot_id;
  ALTER TABLE plantings RENAME COLUMN cultivo TO crop;
  ALTER TABLE plantings RENAME COLUMN variedad TO variety;
  ALTER TABLE plantings RENAME COLUMN fecha_siembra TO planted_on;
  ALTER TABLE plantings RENAME COLUMN fecha_fin TO ended_on;
  ALTER TABLE plantings RENAME COLUMN dias_cosecha TO days_to_harvest;
  ALTER TABLE plantings RENAME COLUMN notas TO notes;
  ALTER TABLE plantings RENAME COLUMN creado_en TO created_at;
  ALTER TABLE plantings RENAME COLUMN actualizado_en TO updated_at;
  ALTER TABLE plantings RENAME COLUMN eliminado_en TO deleted_at;

  ALTER TABLE actividades RENAME TO activities;
  ALTER TABLE activities RENAME COLUMN siembra_id TO planting_id;
  ALTER TABLE activities RENAME COLUMN tipo TO type;
  ALTER TABLE activities RENAME COLUMN fecha TO date;
  ALTER TABLE activities RENAME COLUMN detalle TO detail;
  ALTER TABLE activities RENAME COLUMN cantidad TO quantity;
  ALTER TABLE activities RENAME COLUMN unidad TO unit;
  ALTER TABLE activities RENAME COLUMN costo TO cost;
  ALTER TABLE activities RENAME COLUMN dias_espera TO waiting_days;
  ALTER TABLE activities RENAME COLUMN notas TO notes;
  ALTER TABLE activities RENAME COLUMN creado_en TO created_at;
  ALTER TABLE activities RENAME COLUMN actualizado_en TO updated_at;
  ALTER TABLE activities RENAME COLUMN eliminado_en TO deleted_at;

  ALTER TABLE fotos RENAME TO photos;
  ALTER TABLE photos RENAME COLUMN actividad_id TO activity_id;
  ALTER TABLE photos RENAME COLUMN archivo TO file;
  ALTER TABLE photos RENAME COLUMN creado_en TO created_at;
  ALTER TABLE photos RENAME COLUMN eliminado_en TO deleted_at;

  ALTER TABLE tareas RENAME TO tasks;
  ALTER TABLE tasks RENAME COLUMN siembra_id TO planting_id;
  ALTER TABLE tasks RENAME COLUMN titulo TO title;
  ALTER TABLE tasks RENAME COLUMN tipo TO type;
  ALTER TABLE tasks RENAME COLUMN fecha TO date;
  ALTER TABLE tasks RENAME COLUMN dia TO day;
  ALTER TABLE tasks RENAME COLUMN cada_dias TO every_days;
  ALTER TABLE tasks RENAME COLUMN hecha_en TO done_on;
  ALTER TABLE tasks RENAME COLUMN creado_en TO created_at;
  ALTER TABLE tasks RENAME COLUMN actualizado_en TO updated_at;
  ALTER TABLE tasks RENAME COLUMN eliminado_en TO deleted_at;

  ALTER TABLE ventas RENAME TO sales;
  ALTER TABLE sales RENAME COLUMN siembra_id TO planting_id;
  ALTER TABLE sales RENAME COLUMN fecha TO date;
  ALTER TABLE sales RENAME COLUMN cantidad TO quantity;
  ALTER TABLE sales RENAME COLUMN unidad TO unit;
  ALTER TABLE sales RENAME COLUMN valor TO value;
  ALTER TABLE sales RENAME COLUMN comprador TO buyer;
  ALTER TABLE sales RENAME COLUMN notas TO notes;
  ALTER TABLE sales RENAME COLUMN creado_en TO created_at;
  ALTER TABLE sales RENAME COLUMN actualizado_en TO updated_at;
  ALTER TABLE sales RENAME COLUMN eliminado_en TO deleted_at;

  ALTER TABLE lluvias RENAME TO rain_readings;
  ALTER TABLE rain_readings RENAME COLUMN lote_id TO plot_id;
  ALTER TABLE rain_readings RENAME COLUMN fecha TO date;
  ALTER TABLE rain_readings RENAME COLUMN creado_en TO created_at;
  ALTER TABLE rain_readings RENAME COLUMN actualizado_en TO updated_at;
  ALTER TABLE rain_readings RENAME COLUMN eliminado_en TO deleted_at;

  UPDATE activities SET type = CASE type
    WHEN 'riego' THEN 'irrigation' WHEN 'abono' THEN 'fertilizer'
    WHEN 'fumigacion' THEN 'spraying' WHEN 'deshierbe' THEN 'weeding'
    WHEN 'poda' THEN 'pruning' WHEN 'observacion' THEN 'observation'
    WHEN 'cosecha' THEN 'harvest' WHEN 'otra' THEN 'other' ELSE type END;
  UPDATE tasks SET type = CASE type
    WHEN 'riego' THEN 'irrigation' WHEN 'abono' THEN 'fertilizer'
    WHEN 'fumigacion' THEN 'spraying' WHEN 'deshierbe' THEN 'weeding'
    WHEN 'poda' THEN 'pruning' WHEN 'observacion' THEN 'observation'
    WHEN 'cosecha' THEN 'harvest' WHEN 'otra' THEN 'other' ELSE type END;

  ALTER TABLE ajustes RENAME TO settings;
  ALTER TABLE settings RENAME COLUMN clave TO key;
  ALTER TABLE settings RENAME COLUMN valor TO value;
  UPDATE settings SET key = 'last_backup' WHERE key = 'ultima_copia';
  UPDATE settings SET key = 'forecast:' || substr(key, 12),
    value = replace(replace(replace(replace(replace(value,
      '"guardado":', '"saved":'), '"dias":', '"days":'), '"fecha":', '"date":'),
      '"probabilidad":', '"probability":'), '"cuando":', '"when":')
    WHERE key LIKE 'pronostico:%';

  DROP INDEX idx_siembras_lote;
  DROP INDEX idx_actividades_siembra;
  DROP INDEX idx_fotos_actividad;
  DROP INDEX idx_tareas_siembra;
  DROP INDEX idx_ventas_siembra;
  DROP INDEX idx_lluvias_lote;
  CREATE INDEX idx_plantings_plot ON plantings(plot_id);
  CREATE INDEX idx_activities_planting ON activities(planting_id, date);
  CREATE INDEX idx_photos_activity ON photos(activity_id);
  CREATE INDEX idx_tasks_planting ON tasks(planting_id, date);
  CREATE INDEX idx_sales_planting ON sales(planting_id, date);
  CREATE INDEX idx_rain_readings_plot ON rain_readings(plot_id, date);
  `,
  `
  -- planned = 1: not planted yet, and planted_on is the day the person has in mind.
  -- expected_price: what they hope to be paid for each expected_unit.
  ALTER TABLE plantings ADD COLUMN planned INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE plantings ADD COLUMN expected_quantity REAL;
  ALTER TABLE plantings ADD COLUMN expected_unit TEXT;
  ALTER TABLE plantings ADD COLUMN expected_price REAL;

  -- What the person expects to spend. price: of each unit, or the total when there is no quantity.
  CREATE TABLE budget_items (
    id TEXT PRIMARY KEY NOT NULL,
    planting_id TEXT NOT NULL REFERENCES plantings(id),
    type TEXT NOT NULL,
    detail TEXT,
    quantity REAL,
    unit TEXT,
    price REAL NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX idx_budget_items_planting ON budget_items(planting_id);
  `,
  `
  -- What the whole farm costs, such as tools or fences. It belongs to no planting.
  CREATE TABLE expenses (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL,
    date TEXT NOT NULL,
    detail TEXT,
    cost REAL NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX idx_expenses_date ON expenses(date);
  `,
  `
  -- What is still unpaid of a sale or an expense. NULL when nothing is owed.
  ALTER TABLE sales ADD COLUMN owed REAL;
  ALTER TABLE activities ADD COLUMN owed REAL;
  ALTER TABLE expenses ADD COLUMN owed REAL;
  `,
  `
  -- The store: what is bought and kept to be used later. unit: the one it is used in.
  CREATE TABLE supplies (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    unit TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  -- kind: 'purchase' or 'loss' (spoiled, lost or given away). cost: what was paid, or what was lost.
  CREATE TABLE stock_entries (
    id TEXT PRIMARY KEY NOT NULL,
    supply_id TEXT NOT NULL REFERENCES supplies(id),
    kind TEXT NOT NULL,
    date TEXT NOT NULL,
    quantity REAL NOT NULL,
    cost REAL NOT NULL,
    owed REAL,
    detail TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX idx_stock_entries_supply ON stock_entries(supply_id, date);

  -- supply_cost: the part of cost that came out of the store.
  ALTER TABLE activities ADD COLUMN supply_id TEXT REFERENCES supplies(id);
  ALTER TABLE activities ADD COLUMN supply_cost REAL;
  CREATE INDEX idx_activities_supply ON activities(supply_id);
  `,
  `
  -- due_on: when what is owed should be paid. NULL if no date was agreed or nothing is owed.
  ALTER TABLE sales ADD COLUMN due_on TEXT;
  ALTER TABLE activities ADD COLUMN due_on TEXT;
  ALTER TABLE expenses ADD COLUMN due_on TEXT;
  ALTER TABLE stock_entries ADD COLUMN due_on TEXT;
  `,
]

export async function prepareDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL')
  await db.execAsync('PRAGMA foreign_keys = ON')
  await migrate(db, MIGRATIONS.length)
}

export async function migrate(db: SQLiteDatabase, target: number): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
  const current = row?.user_version ?? 0

  for (const [version, sql] of MIGRATIONS.slice(0, target).entries()) {
    if (version < current) continue
    // The version goes up in the same transaction: if the phone dies midway, nothing is left half done.
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql)
      await db.execAsync(`PRAGMA user_version = ${version + 1}`)
    })
  }
}
