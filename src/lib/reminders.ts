import * as Notifications from 'expo-notifications'
import type { SQLiteDatabase } from 'expo-sqlite'
import { LogBox, Platform } from 'react-native'

import { listDebts, listTasks } from '@/db/repository'
import { dailyNotices } from '@/lib/agenda'

const CHANNEL = 'reminders'

// Expo Go always shows this, but what it lacks are push notifications sent over the internet, which the
// app does not use. Hidden on the phone because it covers the bottom buttons. The terminal still shows it.
LogBox.ignoreLogs(['`expo-notifications` functionality is not fully supported in Expo Go'])

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

export type NotificationStatus = 'enabled' | 'not-asked' | 'blocked' | 'unavailable'

export async function notificationStatus(): Promise<NotificationStatus> {
  const p = await Notifications.getPermissionsAsync()
  return p.granted ? 'enabled' : p.canAskAgain ? 'not-asked' : 'blocked'
}

export async function requestNotifications(): Promise<void> {
  // Android only allows asking for permission once a channel exists.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Recordatorios',
      importance: Notifications.AndroidImportance.HIGH,
    })
  }
  await Notifications.requestPermissionsAsync()
}

async function schedule(db: SQLiteDatabase): Promise<void> {
  const notices = dailyNotices(await listTasks(db), await listDebts(db), new Date())
  if (notices.length > 0 && (await notificationStatus()) === 'not-asked')
    await requestNotifications()
  if ((await notificationStatus()) !== 'enabled') return

  // Rebuilt from the database, the only source of truth, so what was deleted or paid leaves none behind.
  await Notifications.cancelAllScheduledNotificationsAsync()
  for (const { when, title, body } of notices) {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: CHANNEL,
      },
    })
  }
}

let queue: Promise<void> = Promise.resolve()

/** Schedules the phone notifications, which work offline. Never runs twice at the same time. */
export function scheduleNotifications(db: SQLiteDatabase): Promise<void> {
  queue = queue
    .then(() => schedule(db))
    .catch((error) => console.warn('No se pudieron programar los avisos', error))
  return queue
}
