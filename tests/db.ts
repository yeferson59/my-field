import { DatabaseSync } from 'node:sqlite'

/** Same interface the app uses from expo-sqlite, on top of the Node SQLite. */
export function openTestDb(path = ':memory:'): any {
  const db = new DatabaseSync(path)
  const toParams = (p: any[]) => (Array.isArray(p[0]) ? p[0] : p)
  return {
    close: () => db.close(),
    execAsync: async (sql: string) => db.exec(sql),
    runAsync: async (sql: string, ...p: any[]) => db.prepare(sql).run(...toParams(p)),
    getAllAsync: async (sql: string, ...p: any[]) => db.prepare(sql).all(...toParams(p)),
    getFirstAsync: async (sql: string, ...p: any[]) => db.prepare(sql).get(...toParams(p)) ?? null,
    withTransactionAsync: async (task: () => Promise<void>) => {
      db.exec('BEGIN')
      try {
        await task()
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}
