import { useFocusEffect } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'

/**
 * Reads from the database every time the screen becomes visible again.
 * `query` must be stable (a module function or `useCallback`). `undefined` = still loading.
 */
export function useQuery<T>(query: (db: SQLiteDatabase) => Promise<T>) {
  const db = useSQLiteContext()
  const [data, setData] = useState<T>()

  const reload = useCallback(async () => {
    try {
      const result = await query(db)
      setData(() => result)
    } catch (error) {
      // Throwing while rendering shows the error screen instead of failing silently.
      setData(() => {
        throw error
      })
    }
  }, [db, query])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload])
  )

  return { data, reload }
}
