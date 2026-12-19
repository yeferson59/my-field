import { useSQLiteContext } from 'expo-sqlite'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { AppText, Button, LedgerRow } from '@/components/ui'
import { saveForecast } from '@/db/repository'
import { showAlert } from '@/lib/dialogs'
import { describeRain, downloadForecast, zoneOf, type Forecast } from '@/lib/forecast'
import { formatTime, shortDate, toISODate, weekdayDate } from '@/lib/format'
import { useTheme } from '@/lib/theme'

export function PlotForecast({
  point,
  forecast,
  onChange,
}: {
  point: { lat: number, lon: number }
  /** The last one saved, even if there is no signal now. */
  forecast: Forecast | null
  onChange: () => Promise<void>
}) {
  const db = useSQLiteContext()
  const [searching, setSearching] = useState(false)
  const today = toISODate(new Date())
  const days = forecast?.days.filter((day) => day.date >= today) ?? []
  const saved = forecast && new Date(forecast.saved)

  const refresh = async () => {
    setSearching(true)
    try {
      const r = await downloadForecast(point.lat, point.lon)
      if (r === 'no-signal') {
        showAlert(
          'No hay internet',
          'Inténtalo cuando tengas señal. Lo demás de la app sigue funcionando.'
        )
      } else if (r === 'service-error') {
        showAlert('El pronóstico no respondió bien', 'Inténtalo más tarde.')
      } else {
        await saveForecast(db, zoneOf(point.lat, point.lon), {
          saved: new Date().toISOString(),
          days: r,
        })
        await onChange()
      }
    } catch (error) {
      showAlert('No se pudo guardar', error instanceof Error ? error.message : String(error))
    } finally {
      setSearching(false)
    }
  }

  return (
    <View style={{ gap: 12 }}>
      {days.length > 0 ? (
        <View>
          {days.map((day, i) => (
            <LedgerRow key={day.date} first={i === 0}>
              <View style={styles.row}>
                <Drop full={day.mm >= 5} half={day.mm >= 1} />
                <View style={{ flex: 1 }}>
                  <AppText v="strong">{weekdayDate(day.date, today)}</AppText>
                  <AppText>{describeRain(day)}</AppText>
                </View>
              </View>
            </LedgerRow>
          ))}
        </View>
      ) : (
        <AppText>
          {forecast
            ? 'El último que guardaste ya pasó.'
            : 'Descárgalo cuando tengas señal y queda guardado para verlo sin internet.'}
        </AppText>
      )}
      <Button
        type="secondary"
        title={searching ? 'Buscando…' : forecast ? 'Actualizar pronóstico' : 'Ver pronóstico'}
        disabled={searching}
        onPress={() => void refresh()}
      />
      <AppText v="muted">
        {saved
          ? `Guardado: ${shortDate(toISODate(saved), today).toLowerCase()} a las ${formatTime(saved)} `
          : ''}
        Es de Open-Meteo.com, para una zona de unos 10 km: en tu lote puede cambiar. Solo se envía
        esa zona, no el punto exacto.
      </AppText>
    </View>
  )
}

/** Empty, half or full depending on how much it will rain. The text next to it says the same. */
function Drop({ full, half }: { full: boolean, half: boolean }) {
  const theme = useTheme()
  const drop = 'M14 3C14 3 5 13 5 18.5a9 9 0 0 0 18 0C23 13 14 3 14 3Z'
  return (
    <View accessible={false} aria-hidden>
      <Svg width={28} height={30} viewBox="0 0 28 30">
        {half && !full ? <Path d="M5 18.5a9 9 0 0 0 18 0Z" fill={theme.rain} /> : null}
        <Path d={drop} fill={full ? theme.rain : 'none'} stroke={theme.rain} strokeWidth={2} />
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
})
