import { useKeepAwake } from 'expo-keep-awake'
import { useState } from 'react'
import { Linking, Modal, StyleSheet, Vibration, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Hill } from '@/components/hill'
import { PlotMap } from '@/components/plot-map'
import { AppText, Button, Row } from '@/components/ui'
import { useGps } from '@/hooks/use-gps'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { formatNumber } from '@/lib/format'
import {
  areaMargin,
  average,
  center,
  crossesItself,
  distance,
  measure,
  readableArea,
  type Outline,
  type Reading,
} from '@/lib/land'
import { useTheme } from '@/lib/theme'

export type Measurement = {
  outline: Outline
  lat: number
  lon: number
  elevation: number | null
  area: number
  unit: 'ha' | 'm²'
  /** 0.05 = the area may be off by 5%. */
  margin: number
}

type Props = { onDone: (measurement: Measurement) => void, onCancel: () => void }

/** With more error than this, the corner would be useless for measuring. */
const MAX_PRECISION = 25
/** Closer than this, it is the same corner. */
const MIN_CORNER_GAP = 3

const toPoint = (reading: Reading): [number, number] => [reading.lat, reading.lon]

/** Measures the plot by marking its corners with the GPS, offline. */
export function PlotMeasurer({ onDone, onCancel }: Props) {
  // If the screen turns off between corners, the GPS sleeps and comes back with a worse signal.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true })
  const theme = useTheme()
  const { top, bottom } = useSafeAreaInsets()
  const { status, current, sample, retry } = useGps()
  const [corners, setCorners] = useState<Reading[]>([])
  const [sampling, setSampling] = useState(false)

  const outline = corners.map(toPoint)
  const next = corners.length + 1
  const complete = corners.length >= 3
  const goodSignal = status === 'active' && current !== null && current.precision <= MAX_PRECISION

  const mark = async () => {
    setSampling(true)
    const reading = await sample()
    setSampling(false)
    if (!reading || reading.precision > MAX_PRECISION) {
      showAlert('No hubo buena señal', 'Quédate en la esquina e inténtalo de nuevo.')
      return
    }
    const previous = corners.at(-1)
    if (previous && distance(toPoint(previous), toPoint(reading)) < MIN_CORNER_GAP) {
      showAlert(
        'Sigues en la misma esquina',
        'Camina hasta la siguiente y vuelve a tocar el botón.'
      )
      return
    }
    Vibration.vibrate(120) // can be felt even when the sun hides the screen
    setCorners([...corners, reading])
  }

  const submit = () => {
    if (crossesItself(outline)) {
      showAlert(
        'Las esquinas se cruzan',
        'Hay que marcarlas en orden, siguiendo el borde. Quita las últimas y vuelve a marcarlas.'
      )
      return
    }
    const { area, unit } = readableArea(measure(outline).area)
    onDone({
      outline,
      ...center(outline),
      elevation: average(corners)?.elevation ?? null,
      area,
      unit,
      margin: areaMargin(
        outline,
        corners.map((reading) => reading.precision)
      ),
    })
  }

  const cancel = async () => {
    if (sampling) return
    const proceed =
      corners.length === 0 ||
      (await askConfirmation('¿Dejar de medir?', 'Se perderán las esquinas que marcaste.', 'Salir'))
    if (proceed) onCancel()
  }

  const soFar = complete ? readableArea(measure(outline).area) : null
  const title = sampling
    ? 'Quédate quieto'
    : soFar
      ? `${formatNumber(soFar.area)} ${soFar.unit}`
      : corners.length === 0
        ? 'Ve a una esquina'
        : `Ve a la esquina ${next}`
  const help = sampling
    ? `Midiendo la esquina ${next}. Son unos segundos.`
    : complete
      ? 'Si faltan esquinas, sigue marcando. Si ya están todas, termina.'
      : corners.length === 0
        ? 'Párate en el borde del lote y marca el punto.'
        : 'Camina por el borde. Donde haga curva, marca varios puntos.'

  return (
    <Modal visible animationType="slide" onRequestClose={() => void cancel()}>
      <View style={{ flex: 1, backgroundColor: theme.parcel('') }}>
        <View style={[styles.header, { paddingTop: top + 16 }]}>
          <AppText v="display">{title}</AppText>
          <AppText>{help}</AppText>
        </View>
        <View style={styles.plane}>
          {outline.length > 0 || current ? (
            <PlotMap
              detail
              outline={outline}
              fill={theme.veil}
              here={current ? toPoint(current) : undefined}
            />
          ) : null}
        </View>
        <View style={{ backgroundColor: theme.background }}>
          <Hill color={theme.background} />
          <View style={[styles.footer, { paddingBottom: bottom + 16 }]}>
            <AppText v="strong" accessibilityLiveRegion="polite">
              {status === 'active' && current
                ? goodSignal
                  ? `GPS listo: puede fallar unos ${Math.ceil(current.precision)} metros.`
                  : 'Señal débil. Aléjate de árboles y casas, y espera un momento.'
                : {
                    searching:
                      'Buscando el GPS. Sal a cielo abierto: sin señal puede tardar unos minutos.',
                    active: '',
                    'no-permission': 'La app no tiene permiso para usar la ubicación.',
                    approximate:
                      'El teléfono solo da la ubicación aproximada. Activa la exacta en los ajustes.',
                    off: 'No hay ubicación. Revisa que esté encendida en el teléfono.',
                  }[status]}
            </AppText>
            {status === 'no-permission' || status === 'approximate' ? (
              <Button title="Abrir ajustes" onPress={() => void Linking.openSettings()} />
            ) : null}
            {status === 'searching' || status === 'active' ? (
              <Button
                title={sampling ? 'Midiendo…' : `Marcar esquina ${next}`}
                disabled={sampling || !goodSignal}
                onPress={() => void mark()}
              />
            ) : (
              <Button type="secondary" title="Intentar de nuevo" onPress={retry} />
            )}
            {corners.length > 0 ? (
              <Row>
                <Button
                  flex={1}
                  type="secondary"
                  title="Quitar la última"
                  disabled={sampling}
                  onPress={() => setCorners(corners.slice(0, -1))}
                />
                {complete ? (
                  <Button
                    flex={1}
                    type="secondary"
                    title="Terminar"
                    disabled={sampling}
                    onPress={submit}
                  />
                ) : null}
              </Row>
            ) : null}
            <Button
              type="danger"
              title="Dejar de medir"
              disabled={sampling}
              onPress={() => void cancel()}
            />
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, gap: 6, width: '100%', maxWidth: 640, alignSelf: 'center' },
  plane: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
})
