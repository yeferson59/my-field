import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { LogBox, Platform } from 'react-native';

import { listarTareas } from '@/db/repositorio';
import { avisosPorDia } from '@/lib/agenda';

const CANAL = 'recordatorios';

// En Expo Go sale siempre, pero lo que falta allí son los avisos enviados por internet, que la app no
// usa. Se oculta en el teléfono porque tapa los botones de abajo; en la terminal se sigue viendo.
LogBox.ignoreLogs(['`expo-notifications` functionality is not fully supported in Expo Go']);

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type EstadoAvisos = 'activos' | 'por-pedir' | 'bloqueados' | 'no-disponibles';

export async function estadoAvisos(): Promise<EstadoAvisos> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'activos' : p.canAskAgain ? 'por-pedir' : 'bloqueados';
}

export async function pedirAvisos(): Promise<void> {
  // En Android el permiso solo se puede pedir si ya existe un canal.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CANAL, {
      name: 'Recordatorios',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  await Notifications.requestPermissionsAsync();
}

async function programar(db: SQLiteDatabase): Promise<void> {
  const avisos = avisosPorDia(await listarTareas(db), new Date());
  if (avisos.length > 0 && (await estadoAvisos()) === 'por-pedir') await pedirAvisos();
  if ((await estadoAvisos()) !== 'activos') return;

  // Se rehacen todos desde la base: es la única fuente, así no quedan avisos de tareas borradas.
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const { cuando, cuerpo } of avisos) {
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Hoy toca en tu campo', body: cuerpo, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: cuando,
        channelId: CANAL,
      },
    });
  }
}

let cola: Promise<void> = Promise.resolve();

/** Programa los avisos del teléfono, que suenan sin internet. Nunca dos a la vez. */
export function programarAvisos(db: SQLiteDatabase): Promise<void> {
  cola = cola
    .then(() => programar(db))
    .catch((error) => console.warn('No se pudieron programar los avisos', error));
  return cola;
}
