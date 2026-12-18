import type { SQLiteDatabase } from 'expo-sqlite';

import { migrar, MIGRACIONES } from './esquema.ts';

/** De padres a hijos, para que al insertar ya exista aquello a lo que apuntan. */
const TABLAS = [
  'lotes',
  'siembras',
  'actividades',
  'fotos',
  'tareas',
  'ventas',
  'lluvias',
] as const;

type Valor = string | number | null;
type Fila = Record<string, Valor>;
export type Copia = {
  app: 'mi-campo';
  version: number;
  creada_en: string;
  tablas: Record<string, Fila[]>;
};

async function versionDe(db: SQLiteDatabase): Promise<number> {
  const fila = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return fila?.user_version ?? 0;
}

async function leerTablas(db: SQLiteDatabase): Promise<Record<string, Fila[]>> {
  const tablas: Record<string, Fila[]> = {};
  for (const tabla of TABLAS) {
    const existe = await db.getFirstAsync('SELECT 1 FROM sqlite_master WHERE name = ?', tabla);
    if (existe) tablas[tabla] = await db.getAllAsync<Fila>(`SELECT * FROM ${tabla} ORDER BY rowid`);
  }
  return tablas;
}

/** Incluye lo eliminado: así, al restaurar en otro teléfono, lo borrado no reaparece. */
export async function leerCopia(db: SQLiteDatabase): Promise<Copia> {
  let tablas: Copia['tablas'] = {};
  // En una transacción para que todas las tablas sean del mismo instante.
  await db.withTransactionAsync(async () => {
    tablas = await leerTablas(db);
  });
  return {
    app: 'mi-campo',
    version: await versionDe(db),
    creada_en: new Date().toISOString(),
    tablas,
  };
}

export function validarCopia(dato: unknown): Copia {
  const c = dato as Partial<Copia> | null;
  if (
    c?.app !== 'mi-campo' ||
    !Number.isInteger(c.version) ||
    c.version! < 1 ||
    typeof c.tablas !== 'object' ||
    c.tablas === null ||
    !Object.values(c.tablas).every(Array.isArray)
  ) {
    throw new Error('Este archivo no es una copia de Mi Campo.');
  }
  if (c.version! > MIGRACIONES.length) {
    throw new Error('La copia es de una versión más nueva de la app. Actualízala primero.');
  }
  return c as Copia;
}

async function insertar(
  db: SQLiteDatabase,
  tabla: string,
  filas: Fila[],
  alRepetir: (columnas: string[]) => string
): Promise<void> {
  // Los nombres de columna salen de la base y no del archivo, que puede venir alterado.
  const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${tabla})`);
  for (const fila of filas) {
    const columnas = info.map((c) => c.name).filter((c) => fila[c] !== undefined);
    await db.runAsync(
      `INSERT INTO ${tabla} (${columnas.join(', ')})
       VALUES (${columnas.map(() => '?').join(', ')}) ${alRepetir(columnas)}`,
      columnas.map((c) => fila[c])
    );
  }
}

/**
 * Suma la copia a lo que ya hay en el teléfono, sin borrar nada: si un registro está en los dos
 * lados, queda el que se modificó más tarde. `temporal` es una base vacía en memoria donde se
 * actualizan las copias hechas con versiones anteriores de la app.
 */
export async function fusionarCopia(
  db: SQLiteDatabase,
  temporal: SQLiteDatabase,
  copia: Copia
): Promise<void> {
  await migrar(temporal, copia.version);
  await temporal.withTransactionAsync(async () => {
    for (const tabla of TABLAS) {
      const filas = copia.tablas[tabla];
      if (filas) await insertar(temporal, tabla, filas, () => '');
    }
  });
  await migrar(temporal, MIGRACIONES.length);
  const tablas = await leerTablas(temporal);

  await db.withTransactionAsync(async () => {
    for (const tabla of TABLAS) {
      await insertar(db, tabla, tablas[tabla], (columnas) =>
        tabla === 'fotos'
          ? 'ON CONFLICT(id) DO UPDATE SET eliminado_en = COALESCE(fotos.eliminado_en, excluded.eliminado_en)'
          : `ON CONFLICT(id) DO UPDATE SET
               ${columnas
                 .filter((c) => c !== 'id')
                 .map((c) => `${c} = excluded.${c}`)
                 .join(', ')}
             WHERE excluded.actualizado_en > ${tabla}.actualizado_en`
      );
    }
  });
}
