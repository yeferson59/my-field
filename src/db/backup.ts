import type { SQLiteDatabase } from 'expo-sqlite'

import { recostSupplies } from './repository.ts'
import { migrate, MIGRATIONS } from './schema.ts'

/**
 * Parents before children, so that what a row points to already exists when inserting it.
 * The value is the name each table had before version 6 of the database, when names were in Spanish.
 * Newer tables never had one.
 */
const TABLES = {
  plots: 'lotes',
  plantings: 'siembras',
  supplies: 'supplies',
  activities: 'actividades',
  photos: 'fotos',
  tasks: 'tareas',
  sales: 'ventas',
  rain_readings: 'lluvias',
  budget_items: 'budget_items',
  expenses: 'expenses',
  stock_entries: 'stock_entries',
} as const
type Table = keyof typeof TABLES

const tableNames = Object.keys(TABLES) as Table[]
const nameIn = (version: number, table: Table): string => (version < 6 ? TABLES[table] : table)

type Value = string | number | null
type Row = Record<string, Value>
export type Backup = {
  app: 'mi-campo'
  version: number
  created_at: string
  tables: Record<string, Row[]>
}

async function versionOf(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')
  return row?.user_version ?? 0
}

async function readTables(db: SQLiteDatabase): Promise<Record<string, Row[]>> {
  const tables: Record<string, Row[]> = {}
  for (const table of tableNames) {
    tables[table] = await db.getAllAsync<Row>(`SELECT * FROM ${table} ORDER BY rowid`)
  }
  return tables
}

/** Includes deleted rows, so they do not come back when restoring on another phone. */
export async function readBackup(db: SQLiteDatabase): Promise<Backup> {
  let tables: Backup['tables'] = {}
  // In a transaction, so all tables are from the same instant.
  await db.withTransactionAsync(async () => {
    tables = await readTables(db)
  })
  return {
    app: 'mi-campo',
    version: await versionOf(db),
    created_at: new Date().toISOString(),
    tables,
  }
}

export function validateBackup(raw: unknown): Backup {
  const data = raw as Record<string, unknown> | null
  // Backups made before version 6 use the Spanish keys.
  const tables = data?.tables ?? data?.tablas
  const version = data?.version
  if (
    data?.app !== 'mi-campo' ||
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version < 1 ||
    typeof tables !== 'object' ||
    tables === null ||
    !Object.values(tables).every(Array.isArray)
  ) {
    throw new Error('Este archivo no es una copia de Mi Campo.')
  }
  if (version > MIGRATIONS.length) {
    throw new Error('La copia es de una versión más nueva de la app. Actualízala primero.')
  }
  return {
    app: 'mi-campo',
    version,
    created_at: String(data.created_at ?? data.creada_en),
    tables: tables as Backup['tables'],
  }
}

/** How many records the backup has, without the deleted ones. */
export function countRecords(backup: Backup, table: Table): number {
  const rows = backup.tables[nameIn(backup.version, table)] ?? []
  return rows.filter((r) => !(r.deleted_at ?? r.eliminado_en)).length
}

async function insert(
  db: SQLiteDatabase,
  table: string,
  rows: Row[],
  onConflict: (columns: string[]) => string
): Promise<void> {
  // Column names come from the database and not from the file, which may have been tampered with.
  const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`)
  for (const row of rows) {
    const columns = info.map((c) => c.name).filter((c) => row[c] !== undefined)
    await db.runAsync(
      `INSERT INTO ${table} (${columns.join(', ')})
       VALUES (${columns.map(() => '?').join(', ')}) ${onConflict(columns)}`,
      columns.map((c) => row[c])
    )
  }
}

/**
 * Adds the backup to what the phone already has, without deleting anything. If a record is on both
 * sides, the one changed last stays. `scratch` is an empty in-memory database used to upgrade backups
 * made with older versions of the app.
 */
export async function mergeBackup(
  db: SQLiteDatabase,
  scratch: SQLiteDatabase,
  backup: Backup
): Promise<void> {
  await migrate(scratch, backup.version)
  await scratch.withTransactionAsync(async () => {
    for (const table of tableNames) {
      const name = nameIn(backup.version, table)
      const rows = backup.tables[name]
      if (rows) await insert(scratch, name, rows, () => '')
    }
  })
  await migrate(scratch, MIGRATIONS.length)
  const tables = await readTables(scratch)

  await db.withTransactionAsync(async () => {
    for (const table of tableNames) {
      await insert(db, table, tables[table], (columns) =>
        table === 'photos'
          ? 'ON CONFLICT(id) DO UPDATE SET deleted_at = COALESCE(photos.deleted_at, excluded.deleted_at)'
          : `ON CONFLICT(id) DO UPDATE SET
               ${columns
                 .filter((c) => c !== 'id')
                 .map((c) => `${c} = excluded.${c}`)
                 .join(', ')}
             WHERE excluded.updated_at > ${table}.updated_at`
      )
    }
    // Purchases from one side may change what was used on the other.
    await recostSupplies(db)
  })
}
