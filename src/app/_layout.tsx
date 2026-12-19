import { Archivo_400Regular } from '@expo-google-fonts/archivo/400Regular'
import { Archivo_600SemiBold } from '@expo-google-fonts/archivo/600SemiBold'
import { Sansita_800ExtraBold } from '@expo-google-fonts/sansita/800ExtraBold'
import { useFonts } from 'expo-font'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { addDatabaseChangeListener, SQLiteProvider, useSQLiteContext } from 'expo-sqlite'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { useColorScheme } from 'react-native'

import { prepareDatabase } from '@/db/schema'
import { scheduleNotifications } from '@/lib/reminders'
import { fonts, useTheme } from '@/lib/theme'

void SplashScreen.preventAutoHideAsync()

// Bundled with the app, so they look the same without internet.
const FONTS = { Archivo_400Regular, Archivo_600SemiBold, Sansita_800ExtraBold }

// Renaming this file would leave the data already on the phone behind.
const DB_NAME = 'campo.db'
const DB_OPTIONS = { enableChangeListener: true }
const NOTIFICATION_TABLES = [
  'tasks',
  'plantings',
  'plots',
  // What is owed may have a payment date.
  'sales',
  'activities',
  'expenses',
  'stock_entries',
  'supplies',
]

/** Keeps the phone notifications in sync with any change, whichever screen it comes from. */
function NotificationSync() {
  const db = useSQLiteContext()
  useEffect(() => {
    void scheduleNotifications(db)
    let wait: ReturnType<typeof setTimeout> | undefined
    const subscription = addDatabaseChangeListener(({ tableName }) => {
      if (!NOTIFICATION_TABLES.includes(tableName)) return
      clearTimeout(wait)
      wait = setTimeout(() => void scheduleNotifications(db), 800)
    })
    return () => {
      clearTimeout(wait)
      subscription.remove()
    }
  }, [db])
  return null
}

export default function RootLayout() {
  const theme = useTheme()
  const [loaded, error] = useFonts(FONTS)
  // If a font fails to load, the app still opens with the system one.
  const ready = loaded || error !== null
  useEffect(() => {
    if (ready) SplashScreen.hide()
  }, [ready])
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme
  const colors = {
    ...base.colors,
    primary: theme.ink,
    background: theme.background,
    card: theme.background,
    text: theme.ink,
    border: theme.line,
  }
  if (!ready) return null
  return (
    <SQLiteProvider databaseName={DB_NAME} onInit={prepareDatabase} options={DB_OPTIONS}>
      <NotificationSync />
      <ThemeProvider value={{ ...base, colors }}>
        <StatusBar style="auto" />
        <Stack
          screenOptions={{
            headerBackTitle: 'Atrás',
            headerShadowVisible: false,
            headerTitleStyle: { fontFamily: fonts.strong },
            headerBackTitleStyle: { fontFamily: fonts.text },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Inicio' }} />
          <Stack.Screen name="planting/[id]" options={{ title: 'Siembra' }} />
          <Stack.Screen name="plot/[id]" options={{ title: 'Lote' }} />
        </Stack>
      </ThemeProvider>
    </SQLiteProvider>
  )
}
