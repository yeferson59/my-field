import { DatabaseSync } from 'node:sqlite';

/** Misma interfaz que usa la app de expo-sqlite, sobre el SQLite de Node. */
export function abrir(ruta = ':memory:'): any {
  const db = new DatabaseSync(ruta);
  const lista = (p: any[]) => (Array.isArray(p[0]) ? p[0] : p);
  return {
    cerrar: () => db.close(),
    execAsync: async (sql: string) => db.exec(sql),
    runAsync: async (sql: string, ...p: any[]) => db.prepare(sql).run(...lista(p)),
    getAllAsync: async (sql: string, ...p: any[]) => db.prepare(sql).all(...lista(p)),
    getFirstAsync: async (sql: string, ...p: any[]) => db.prepare(sql).get(...lista(p)) ?? null,
    withTransactionAsync: async (tarea: () => Promise<void>) => {
      db.exec('BEGIN');
      try {
        await tarea();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
