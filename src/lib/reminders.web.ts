import type { NotificationStatus } from './reminders.ts'

// Notifications belong to the phone. They do not exist in the browser preview.
export const notificationStatus = async (): Promise<NotificationStatus> => 'unavailable'
export const requestNotifications = async (): Promise<void> => {}
export const scheduleNotifications = async (): Promise<void> => {}
