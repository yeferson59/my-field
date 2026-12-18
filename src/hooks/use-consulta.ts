import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';

/**
 * Lee de la base cada vez que la pantalla vuelve a estar visible.
 * `consulta` debe ser estable (función de módulo o `useCallback`). `undefined` = todavía cargando.
 */
export function useConsulta<T>(consulta: (db: SQLiteDatabase) => Promise<T>) {
  const db = useSQLiteContext();
  const [datos, setDatos] = useState<T>();

  const recargar = useCallback(async () => {
    try {
      const resultado = await consulta(db);
      setDatos(() => resultado);
    } catch (error) {
      // Lanzarlo al pintar lo lleva a la pantalla de error en vez de dejarlo en silencio.
      setDatos(() => {
        throw error;
      });
    }
  }, [db, consulta]);

  useFocusEffect(
    useCallback(() => {
      void recargar();
    }, [recargar])
  );

  return { datos, recargar };
}
