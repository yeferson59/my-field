import type { SQLiteDatabase } from 'expo-sqlite';

import type { Pronostico } from '../lib/pronostico.ts';

export type UnidadArea = 'ha' | 'm²';

export type Lote = {
  id: string;
  nombre: string;
  area: number | null;
  unidad_area: UnidadArea;
  lat: number | null;
  lon: number | null;
  /** Metros sobre el nivel del mar. */
  altura: number | null;
  /** Esquinas medidas, en JSON: se lee con `leerContorno`. */
  contorno: string | null;
  /** Región de Colombia para calcular la temperatura: ver `REGIONES`. */
  region: string | null;
  notas: string | null;
};
export type LoteResumen = Lote & { siembras_activas: number };

export type Siembra = {
  id: string;
  lote_id: string;
  cultivo: string;
  variedad: string | null;
  fecha_siembra: string;
  /** `null` mientras la siembra sigue activa. */
  fecha_fin: string | null;
  dias_cosecha: number | null;
  notas: string | null;
};
export type SiembraResumen = Siembra & {
  lote_nombre: string;
  costo_total: number;
  venta_total: number;
  num_actividades: number;
  ultima_fecha: string | null;
  /** Primer día en que se puede cosechar, según lo fumigado. Puede haber pasado ya. */
  cosechar_desde: string | null;
};

/** Una fumigación que todavía no deja cosechar. */
export type Espera = { fecha: string; dias: number; detalle: string | null; desde: string };

export type Actividad = {
  id: string;
  siembra_id: string;
  tipo: string;
  fecha: string;
  detalle: string | null;
  cantidad: number | null;
  unidad: string | null;
  costo: number | null;
  /** Después de fumigar, días que hay que esperar para cosechar. */
  dias_espera: number | null;
  notas: string | null;
};
export type ActividadResumen = Actividad & {
  cultivo: string;
  lote_nombre: string;
  foto: string | null;
  num_fotos: number;
};
export type Foto = { id: string; archivo: string };

export type Tarea = {
  id: string;
  siembra_id: string;
  titulo: string;
  tipo: string;
  fecha: string;
  /** Días desde la siembra si la fecha sale de ahí; `null` si la eligió la persona. */
  dia: number | null;
  /** Si tiene valor, al hacerla se crea la siguiente. */
  cada_dias: number | null;
};
export type TareaResumen = Tarea & { cultivo: string; lote_nombre: string };

export type Venta = {
  id: string;
  siembra_id: string;
  fecha: string;
  cantidad: number | null;
  unidad: string | null;
  valor: number;
  comprador: string | null;
  notas: string | null;
};

const ahora = () => new Date().toISOString();

/*
 * Los `guardar*` reciben el id creado por el formulario e insertan o actualizan.
 * Así, tocar "Guardar" dos veces no duplica el registro.
 */

export async function listarLotes(db: SQLiteDatabase): Promise<LoteResumen[]> {
  return db.getAllAsync<LoteResumen>(
    `SELECT l.*, (
       SELECT COUNT(*) FROM siembras s
       WHERE s.lote_id = l.id AND s.eliminado_en IS NULL AND s.fecha_fin IS NULL
     ) AS siembras_activas
     FROM lotes l WHERE l.eliminado_en IS NULL
     ORDER BY l.nombre COLLATE NOCASE`
  );
}

export async function obtenerLote(db: SQLiteDatabase, id: string): Promise<Lote | null> {
  return db.getFirstAsync<Lote>('SELECT * FROM lotes WHERE id = ? AND eliminado_en IS NULL', id);
}

export async function guardarLote(db: SQLiteDatabase, l: Lote): Promise<void> {
  const t = ahora();
  await db.runAsync(
    `INSERT INTO lotes
       (id, nombre, area, unidad_area, lat, lon, altura, contorno, region, notas, creado_en, actualizado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       nombre = excluded.nombre, area = excluded.area, unidad_area = excluded.unidad_area,
       lat = excluded.lat, lon = excluded.lon, altura = excluded.altura,
       contorno = excluded.contorno, region = excluded.region, notas = excluded.notas,
       actualizado_en = excluded.actualizado_en`,
    [
      l.id,
      l.nombre,
      l.area,
      l.unidad_area,
      l.lat,
      l.lon,
      l.altura,
      l.contorno,
      l.region,
      l.notas,
      t,
      t,
    ]
  );
}

/** Devuelve `false` sin borrar nada si el lote todavía tiene siembras. */
export async function eliminarLote(db: SQLiteDatabase, id: string): Promise<boolean> {
  const t = ahora();
  let eliminado = false;
  await db.withTransactionAsync(async () => {
    const r = await db.runAsync(
      `UPDATE lotes SET eliminado_en = ?, actualizado_en = ?
       WHERE id = ? AND NOT EXISTS (
         SELECT 1 FROM siembras s WHERE s.lote_id = lotes.id AND s.eliminado_en IS NULL
       )`,
      [t, t, id]
    );
    eliminado = r.changes > 0;
    if (!eliminado) return;
    await db.runAsync(
      `UPDATE lluvias SET eliminado_en = ?, actualizado_en = ?
       WHERE lote_id = ? AND eliminado_en IS NULL`,
      [t, t, id]
    );
  });
  return eliminado;
}

export type LluviaMedida = { id: string; lote_id: string; fecha: string; mm: number };
export type LluviaResumen = LluviaMedida & { lote_nombre: string };

/** De la más reciente a la más vieja. */
export async function listarLluvias(
  db: SQLiteDatabase,
  filtro: { loteId?: string; limite?: number } = {}
): Promise<LluviaResumen[]> {
  const { loteId = null, limite = -1 } = filtro;
  return db.getAllAsync<LluviaResumen>(
    `SELECT m.*, l.nombre AS lote_nombre FROM lluvias m JOIN lotes l ON l.id = m.lote_id
     WHERE m.eliminado_en IS NULL AND (? IS NULL OR m.lote_id = ?)
     ORDER BY m.fecha DESC, m.creado_en DESC LIMIT ?`,
    [loteId, loteId, limite]
  );
}

export async function obtenerLluvia(db: SQLiteDatabase, id: string): Promise<LluviaMedida | null> {
  return db.getFirstAsync<LluviaMedida>(
    'SELECT * FROM lluvias WHERE id = ? AND eliminado_en IS NULL',
    id
  );
}

export async function guardarLluvia(db: SQLiteDatabase, m: LluviaMedida): Promise<void> {
  const t = ahora();
  await db.runAsync(
    `INSERT INTO lluvias (id, lote_id, fecha, mm, creado_en, actualizado_en)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       lote_id = excluded.lote_id, fecha = excluded.fecha, mm = excluded.mm,
       actualizado_en = excluded.actualizado_en`,
    [m.id, m.lote_id, m.fecha, m.mm, t, t]
  );
}

export async function eliminarLluvia(db: SQLiteDatabase, id: string): Promise<void> {
  const t = ahora();
  await db.runAsync('UPDATE lluvias SET eliminado_en = ?, actualizado_en = ? WHERE id = ?', [
    t,
    t,
    id,
  ]);
}

const SELECT_SIEMBRA = `
  SELECT s.*, l.nombre AS lote_nombre,
    (SELECT COALESCE(SUM(a.costo), 0) FROM actividades a
      WHERE a.siembra_id = s.id AND a.eliminado_en IS NULL) AS costo_total,
    (SELECT COALESCE(SUM(v.valor), 0) FROM ventas v
      WHERE v.siembra_id = s.id AND v.eliminado_en IS NULL) AS venta_total,
    (SELECT COUNT(*) FROM actividades a
      WHERE a.siembra_id = s.id AND a.eliminado_en IS NULL) AS num_actividades,
    (SELECT MAX(a.fecha) FROM actividades a
      WHERE a.siembra_id = s.id AND a.eliminado_en IS NULL) AS ultima_fecha,
    (SELECT MAX(date(a.fecha, '+' || a.dias_espera || ' days')) FROM actividades a
      WHERE a.siembra_id = s.id AND a.dias_espera > 0 AND a.eliminado_en IS NULL) AS cosechar_desde
  FROM siembras s JOIN lotes l ON l.id = s.lote_id
  WHERE s.eliminado_en IS NULL`;

/** Primero las activas, y dentro de cada grupo la más reciente. */
export async function listarSiembras(db: SQLiteDatabase): Promise<SiembraResumen[]> {
  return db.getAllAsync<SiembraResumen>(
    `${SELECT_SIEMBRA} ORDER BY s.fecha_fin IS NOT NULL, s.fecha_siembra DESC, s.creado_en DESC`
  );
}

export async function obtenerSiembra(
  db: SQLiteDatabase,
  id: string
): Promise<SiembraResumen | null> {
  return db.getFirstAsync<SiembraResumen>(`${SELECT_SIEMBRA} AND s.id = ?`, id);
}

/**
 * Guarda la siembra y, si vienen, sus recordatorios. Si cambió la fecha de siembra, los
 * recordatorios pendientes que se cuentan desde ella se mueven también.
 */
export async function guardarSiembra(
  db: SQLiteDatabase,
  s: Siembra,
  tareas: Tarea[] = []
): Promise<void> {
  const t = ahora();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO siembras
         (id, lote_id, cultivo, variedad, fecha_siembra, fecha_fin, dias_cosecha, notas, creado_en, actualizado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         lote_id = excluded.lote_id, cultivo = excluded.cultivo, variedad = excluded.variedad,
         fecha_siembra = excluded.fecha_siembra, fecha_fin = excluded.fecha_fin,
         dias_cosecha = excluded.dias_cosecha, notas = excluded.notas,
         actualizado_en = excluded.actualizado_en`,
      [
        s.id,
        s.lote_id,
        s.cultivo,
        s.variedad,
        s.fecha_siembra,
        s.fecha_fin,
        s.dias_cosecha,
        s.notas,
        t,
        t,
      ]
    );
    // El recordatorio de cosecha sigue a los días indicados en la siembra.
    await db.runAsync(
      `UPDATE tareas SET dia = ? WHERE siembra_id = ? AND tipo = 'cosecha' AND dia IS NOT NULL
         AND ? IS NOT NULL AND hecha_en IS NULL AND eliminado_en IS NULL`,
      [s.dias_cosecha, s.id, s.dias_cosecha]
    );
    await db.runAsync(
      `UPDATE tareas SET fecha = date(?, '+' || dia || ' days'), actualizado_en = ?
       WHERE siembra_id = ? AND dia IS NOT NULL AND hecha_en IS NULL AND eliminado_en IS NULL
         AND fecha <> date(?, '+' || dia || ' days')`,
      [s.fecha_siembra, t, s.id, s.fecha_siembra]
    );
    for (const tarea of tareas) await escribirTarea(db, tarea, t);
  });
}

/** Con una fecha la da por terminada; con `null` la vuelve a activar. */
export async function cambiarFinSiembra(
  db: SQLiteDatabase,
  id: string,
  fechaFin: string | null
): Promise<void> {
  await db.runAsync('UPDATE siembras SET fecha_fin = ?, actualizado_en = ? WHERE id = ?', [
    fechaFin,
    ahora(),
    id,
  ]);
}

export async function eliminarSiembra(db: SQLiteDatabase, id: string): Promise<void> {
  const t = ahora();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE fotos SET eliminado_en = ? WHERE eliminado_en IS NULL
         AND actividad_id IN (SELECT id FROM actividades WHERE siembra_id = ?)`,
      [t, id]
    );
    await db.runAsync(
      `UPDATE actividades SET eliminado_en = ?, actualizado_en = ?
       WHERE siembra_id = ? AND eliminado_en IS NULL`,
      [t, t, id]
    );
    for (const tabla of ['tareas', 'ventas']) {
      await db.runAsync(
        `UPDATE ${tabla} SET eliminado_en = ?, actualizado_en = ?
         WHERE siembra_id = ? AND eliminado_en IS NULL`,
        [t, t, id]
      );
    }
    await db.runAsync('UPDATE siembras SET eliminado_en = ?, actualizado_en = ? WHERE id = ?', [
      t,
      t,
      id,
    ]);
  });
}

const SELECT_ACTIVIDAD = `
  SELECT a.*, s.cultivo, l.nombre AS lote_nombre,
    (SELECT f.archivo FROM fotos f WHERE f.actividad_id = a.id AND f.eliminado_en IS NULL
      ORDER BY f.creado_en, f.rowid LIMIT 1) AS foto,
    (SELECT COUNT(*) FROM fotos f
      WHERE f.actividad_id = a.id AND f.eliminado_en IS NULL) AS num_fotos
  FROM actividades a
  JOIN siembras s ON s.id = a.siembra_id
  JOIN lotes l ON l.id = s.lote_id
  WHERE a.eliminado_en IS NULL`;

export async function listarActividades(
  db: SQLiteDatabase,
  filtro: { siembraId?: string; limite?: number } = {}
): Promise<ActividadResumen[]> {
  const { siembraId = null, limite = -1 } = filtro;
  return db.getAllAsync<ActividadResumen>(
    `${SELECT_ACTIVIDAD} AND (? IS NULL OR a.siembra_id = ?)
     ORDER BY a.fecha DESC, a.creado_en DESC LIMIT ?`,
    [siembraId, siembraId, limite]
  );
}

export async function obtenerActividad(
  db: SQLiteDatabase,
  id: string
): Promise<{ actividad: Actividad; fotos: Foto[] } | null> {
  const actividad = await db.getFirstAsync<Actividad>(
    'SELECT * FROM actividades WHERE id = ? AND eliminado_en IS NULL',
    id
  );
  if (!actividad) return null;
  const fotos = await db.getAllAsync<Foto>(
    `SELECT id, archivo FROM fotos WHERE actividad_id = ? AND eliminado_en IS NULL
     ORDER BY creado_en, rowid`,
    id
  );
  return { actividad, fotos };
}

export type TareaHecha = { id: string; siguienteId: string };

/**
 * Guarda la actividad y deja exactamente las fotos indicadas, todo o nada.
 * Si viene de un recordatorio, lo marca como hecho en el mismo paso.
 */
export async function guardarActividad(
  db: SQLiteDatabase,
  a: Actividad,
  fotos: Foto[],
  tarea?: TareaHecha
): Promise<void> {
  const t = ahora();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO actividades
         (id, siembra_id, tipo, fecha, detalle, cantidad, unidad, costo, dias_espera, notas, creado_en, actualizado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         siembra_id = excluded.siembra_id, tipo = excluded.tipo, fecha = excluded.fecha,
         detalle = excluded.detalle, cantidad = excluded.cantidad, unidad = excluded.unidad,
         costo = excluded.costo, dias_espera = excluded.dias_espera, notas = excluded.notas,
         actualizado_en = excluded.actualizado_en`,
      [
        a.id,
        a.siembra_id,
        a.tipo,
        a.fecha,
        a.detalle,
        a.cantidad,
        a.unidad,
        a.costo,
        a.dias_espera,
        a.notas,
        t,
        t,
      ]
    );
    await db.runAsync(
      `UPDATE fotos SET eliminado_en = ? WHERE actividad_id = ? AND eliminado_en IS NULL
         AND id NOT IN (SELECT value FROM json_each(?))`,
      [t, a.id, JSON.stringify(fotos.map((f) => f.id))]
    );
    for (const f of fotos) {
      await db.runAsync(
        `INSERT INTO fotos (id, actividad_id, archivo, creado_en) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [f.id, a.id, f.archivo, t]
      );
    }
    if (tarea) await marcarHecha(db, tarea, a.fecha, t);
  });
}

export async function eliminarActividad(db: SQLiteDatabase, id: string): Promise<void> {
  const t = ahora();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE fotos SET eliminado_en = ? WHERE actividad_id = ? AND eliminado_en IS NULL',
      [t, id]
    );
    await db.runAsync('UPDATE actividades SET eliminado_en = ?, actualizado_en = ? WHERE id = ?', [
      t,
      t,
      id,
    ]);
  });
}

/** Si en esa fecha aún no se puede cosechar, la fumigación que más obliga a esperar. */
export async function esperaCosecha(
  db: SQLiteDatabase,
  siembraId: string,
  fecha: string
): Promise<Espera | null> {
  return db.getFirstAsync<Espera>(
    `SELECT * FROM (
       SELECT fecha, dias_espera AS dias, detalle,
         date(fecha, '+' || dias_espera || ' days') AS desde
       FROM actividades WHERE siembra_id = ? AND dias_espera > 0 AND eliminado_en IS NULL
     ) WHERE fecha <= ? AND desde > ? ORDER BY desde DESC LIMIT 1`,
    [siembraId, fecha, fecha]
  );
}

/* Cuentas */

/** Lo gastado por año y tipo de actividad (`tipo`), y lo vendido por año (`tipo` es `null`). */
export type Movimiento = { anio: string; tipo: string | null; valor: number };

export async function listarMovimientos(db: SQLiteDatabase): Promise<Movimiento[]> {
  return db.getAllAsync<Movimiento>(
    `SELECT substr(fecha, 1, 4) AS anio, tipo, SUM(costo) AS valor FROM actividades
       WHERE costo > 0 AND eliminado_en IS NULL GROUP BY 1, 2
     UNION ALL
     SELECT substr(fecha, 1, 4), NULL, SUM(valor) FROM ventas WHERE eliminado_en IS NULL GROUP BY 1`
  );
}

export type Cosechado = { siembra_id: string; unidad: string | null; cantidad: number };

/** Kilos, bultos, etc. cosechados por siembra, sumados por unidad. */
export async function listarCosechado(
  db: SQLiteDatabase,
  siembraId: string | null = null
): Promise<Cosechado[]> {
  return db.getAllAsync<Cosechado>(
    `SELECT siembra_id, unidad, SUM(cantidad) AS cantidad FROM actividades
     WHERE tipo = 'cosecha' AND cantidad > 0 AND eliminado_en IS NULL
       AND (? IS NULL OR siembra_id = ?)
     GROUP BY siembra_id, unidad ORDER BY unidad`,
    [siembraId, siembraId]
  );
}

export type CosechaPropia = {
  siembra_id: string;
  lote_id: string;
  cultivo: string;
  variedad: string | null;
  /** Desde la siembra hasta la primera cosecha. */
  dias: number;
};

/** Cuánto tardó cada siembra que ya dio cosecha. */
export async function listarCosechasPropias(db: SQLiteDatabase): Promise<CosechaPropia[]> {
  return db.getAllAsync<CosechaPropia>(
    `SELECT s.id AS siembra_id, s.lote_id, s.cultivo, s.variedad,
       CAST(julianday(MIN(a.fecha)) - julianday(s.fecha_siembra) AS INTEGER) AS dias
     FROM siembras s JOIN actividades a ON a.siembra_id = s.id
     WHERE s.eliminado_en IS NULL AND a.eliminado_en IS NULL AND a.tipo = 'cosecha'
     GROUP BY s.id ORDER BY s.fecha_siembra`
  );
}

/* Recordatorios */

/** Solo los pendientes de siembras activas, del más próximo al más lejano. */
export async function listarTareas(
  db: SQLiteDatabase,
  filtro: { siembraId?: string } = {}
): Promise<TareaResumen[]> {
  const { siembraId = null } = filtro;
  return db.getAllAsync<TareaResumen>(
    `SELECT t.*, s.cultivo, l.nombre AS lote_nombre
     FROM tareas t JOIN siembras s ON s.id = t.siembra_id JOIN lotes l ON l.id = s.lote_id
     WHERE t.eliminado_en IS NULL AND t.hecha_en IS NULL
       AND s.eliminado_en IS NULL AND s.fecha_fin IS NULL
       AND (? IS NULL OR t.siembra_id = ?)
     ORDER BY t.fecha, t.creado_en, t.rowid`,
    [siembraId, siembraId]
  );
}

export async function obtenerTarea(db: SQLiteDatabase, id: string): Promise<Tarea | null> {
  return db.getFirstAsync<Tarea>(
    'SELECT * FROM tareas WHERE id = ? AND eliminado_en IS NULL AND hecha_en IS NULL',
    id
  );
}

async function escribirTarea(db: SQLiteDatabase, tarea: Tarea, t: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO tareas
       (id, siembra_id, titulo, tipo, fecha, dia, cada_dias, creado_en, actualizado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       titulo = excluded.titulo, tipo = excluded.tipo, fecha = excluded.fecha, dia = excluded.dia,
       cada_dias = excluded.cada_dias, actualizado_en = excluded.actualizado_en`,
    [
      tarea.id,
      tarea.siembra_id,
      tarea.titulo,
      tarea.tipo,
      tarea.fecha,
      tarea.dia,
      tarea.cada_dias,
      t,
      t,
    ]
  );
}

export async function guardarTarea(db: SQLiteDatabase, tarea: Tarea): Promise<void> {
  await escribirTarea(db, tarea, ahora());
}

async function marcarHecha(
  db: SQLiteDatabase,
  { id, siguienteId }: TareaHecha,
  fecha: string,
  t: string
): Promise<void> {
  const r = await db.runAsync(
    `UPDATE tareas SET hecha_en = ?, actualizado_en = ?
     WHERE id = ? AND hecha_en IS NULL AND eliminado_en IS NULL`,
    [fecha, t, id]
  );
  if (r.changes === 0) return; // ya estaba hecha: no crear otra repetición
  await db.runAsync(
    `INSERT INTO tareas (id, siembra_id, titulo, tipo, fecha, cada_dias, creado_en, actualizado_en)
     SELECT ?, siembra_id, titulo, tipo, date(?, '+' || cada_dias || ' days'), cada_dias, ?, ?
     FROM tareas WHERE id = ? AND cada_dias IS NOT NULL`,
    [siguienteId, fecha, t, t, id]
  );
}

export async function completarTarea(
  db: SQLiteDatabase,
  tarea: TareaHecha,
  fecha: string
): Promise<void> {
  await db.withTransactionAsync(() => marcarHecha(db, tarea, fecha, ahora()));
}

export async function eliminarTarea(db: SQLiteDatabase, id: string): Promise<void> {
  const t = ahora();
  await db.runAsync('UPDATE tareas SET eliminado_en = ?, actualizado_en = ? WHERE id = ?', [
    t,
    t,
    id,
  ]);
}

/* Ventas */

export async function listarVentas(db: SQLiteDatabase, siembraId: string): Promise<Venta[]> {
  return db.getAllAsync<Venta>(
    `SELECT * FROM ventas WHERE siembra_id = ? AND eliminado_en IS NULL
     ORDER BY fecha DESC, creado_en DESC`,
    siembraId
  );
}

export async function obtenerVenta(db: SQLiteDatabase, id: string): Promise<Venta | null> {
  return db.getFirstAsync<Venta>('SELECT * FROM ventas WHERE id = ? AND eliminado_en IS NULL', id);
}

export async function guardarVenta(db: SQLiteDatabase, v: Venta): Promise<void> {
  const t = ahora();
  await db.runAsync(
    `INSERT INTO ventas
       (id, siembra_id, fecha, cantidad, unidad, valor, comprador, notas, creado_en, actualizado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       fecha = excluded.fecha, cantidad = excluded.cantidad, unidad = excluded.unidad,
       valor = excluded.valor, comprador = excluded.comprador, notas = excluded.notas,
       actualizado_en = excluded.actualizado_en`,
    [v.id, v.siembra_id, v.fecha, v.cantidad, v.unidad, v.valor, v.comprador, v.notas, t, t]
  );
}

export async function eliminarVenta(db: SQLiteDatabase, id: string): Promise<void> {
  const t = ahora();
  await db.runAsync('UPDATE ventas SET eliminado_en = ?, actualizado_en = ? WHERE id = ?', [
    t,
    t,
    id,
  ]);
}

/* Ajustes de este teléfono */

export async function leerAjuste(db: SQLiteDatabase, clave: string): Promise<string | null> {
  const fila = await db.getFirstAsync<{ valor: string }>(
    'SELECT valor FROM ajustes WHERE clave = ?',
    clave
  );
  return fila?.valor ?? null;
}

export async function guardarAjuste(
  db: SQLiteDatabase,
  clave: string,
  valor: string
): Promise<void> {
  await db.runAsync(
    'INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor',
    [clave, valor]
  );
}

/* Pronóstico: se guarda por zona para verlo sin señal. Va en los ajustes porque vence en unos días. */

export async function guardarPronostico(
  db: SQLiteDatabase,
  zona: string,
  p: Pronostico
): Promise<void> {
  await guardarAjuste(db, `pronostico:${zona}`, JSON.stringify(p));
}

/** Sin zona, el último que se descargó. */
export async function leerPronostico(
  db: SQLiteDatabase,
  zona: string | null = null
): Promise<Pronostico | null> {
  const fila = await db.getFirstAsync<{ valor: string }>(
    `SELECT valor FROM ajustes WHERE clave LIKE 'pronostico:%' AND (? IS NULL OR clave = 'pronostico:' || ?)
     ORDER BY json_extract(valor, '$.guardado') DESC LIMIT 1`,
    [zona, zona]
  );
  return fila ? (JSON.parse(fila.valor) as Pronostico) : null;
}
