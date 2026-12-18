import { Archivo_400Regular } from '@expo-google-fonts/archivo/400Regular';
import { Archivo_600SemiBold } from '@expo-google-fonts/archivo/600SemiBold';
import { Sansita_800ExtraBold } from '@expo-google-fonts/sansita/800ExtraBold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { addDatabaseChangeListener, SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { prepararBase } from '@/db/esquema';
import { programarAvisos } from '@/lib/recordatorios';
import { letra, useTema } from '@/lib/tema';

void SplashScreen.preventAutoHideAsync();

// Vienen dentro de la app: se ven igual sin internet.
const LETRAS = { Archivo_400Regular, Archivo_600SemiBold, Sansita_800ExtraBold };

const OPCIONES_BASE = { enableChangeListener: true };
const AFECTAN_AVISOS = ['tareas', 'siembras', 'lotes'];

/** Mantiene los avisos del teléfono al día con cualquier cambio, venga de la pantalla que venga. */
function Avisos() {
  const db = useSQLiteContext();
  useEffect(() => {
    void programarAvisos(db);
    let espera: ReturnType<typeof setTimeout> | undefined;
    const suscripcion = addDatabaseChangeListener(({ tableName }) => {
      if (!AFECTAN_AVISOS.includes(tableName)) return;
      clearTimeout(espera);
      espera = setTimeout(() => void programarAvisos(db), 800);
    });
    return () => {
      clearTimeout(espera);
      suscripcion.remove();
    };
  }, [db]);
  return null;
}

export default function Raiz() {
  const tema = useTema();
  const [cargadas, error] = useFonts(LETRAS);
  // Si una fuente falla, la app abre igual con la del teléfono.
  const lista = cargadas || error !== null;
  useEffect(() => {
    if (lista) SplashScreen.hide();
  }, [lista]);
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;
  const colores = {
    ...base.colors,
    primary: tema.tinta,
    background: tema.fondo,
    card: tema.fondo,
    text: tema.tinta,
    border: tema.linea,
  };
  if (!lista) return null;
  return (
    <SQLiteProvider databaseName="campo.db" onInit={prepararBase} options={OPCIONES_BASE}>
      <Avisos />
      <ThemeProvider value={{ ...base, colors: colores }}>
        <StatusBar style="auto" />
        <Stack
          screenOptions={{
            headerBackTitle: 'Atrás',
            headerShadowVisible: false,
            headerTitleStyle: { fontFamily: letra.fuerte },
            headerBackTitleStyle: { fontFamily: letra.texto },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Inicio' }} />
          <Stack.Screen name="siembra/[id]" options={{ title: 'Siembra' }} />
          <Stack.Screen name="lote/[id]" options={{ title: 'Lote' }} />
        </Stack>
      </ThemeProvider>
    </SQLiteProvider>
  );
}
