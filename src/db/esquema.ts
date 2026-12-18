import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Cada posición es una versión de la base. Nunca edites una migración ya publicada:
 * agrega otra al final, porque el teléfono puede tener datos de la versión anterior.
 */
export const MIGRACIONES: string[] = [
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
];

export async function prepararBase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrar(db, MIGRACIONES.length);
}

export async function migrar(db: SQLiteDatabase, hasta: number): Promise<void> {
  const fila = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const actual = fila?.user_version ?? 0;

  for (let version = actual; version < hasta; version++) {
    // La versión sube en la misma transacción: si el teléfono se apaga a mitad, no queda a medias.
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRACIONES[version]);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
