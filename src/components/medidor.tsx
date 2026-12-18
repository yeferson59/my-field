import { useKeepAwake } from 'expo-keep-awake';
import { useState } from 'react';
import { Linking, Modal, StyleSheet, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Loma } from '@/components/loma';
import { PlanoLote } from '@/components/plano-lote';
import { Boton, Fila, Texto } from '@/components/ui';
import { useGps } from '@/hooks/use-gps';
import { avisar, confirmar } from '@/lib/avisos';
import { numero } from '@/lib/formato';
import {
  areaLegible,
  centro,
  distancia,
  margenArea,
  medir,
  promediar,
  seCruza,
  type Contorno,
  type Lectura,
} from '@/lib/terreno';
import { useTema } from '@/lib/tema';

export type Medida = {
  contorno: Contorno;
  lat: number;
  lon: number;
  altura: number | null;
  area: number;
  unidad: 'ha' | 'm²';
  /** 0,05 = el área puede fallar un 5 %. */
  margen: number;
};

type Props = { onListo: (medida: Medida) => void; onCancelar: () => void };

/** Con más error que esto, la esquina no serviría para medir. */
const PRECISION_MAXIMA = 25;
/** Más cerca que esto es la misma esquina. */
const SEPARACION_MINIMA = 3;

const comoPunto = (l: Lectura): [number, number] => [l.lat, l.lon];

/** Mide el lote marcando sus esquinas con el GPS, sin internet. */
export function Medidor({ onListo, onCancelar }: Props) {
  // Si la pantalla se apaga entre esquinas, el GPS se duerme y vuelve con peor señal.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const tema = useTema();
  const { top, bottom } = useSafeAreaInsets();
  const { estado, actual, tomar, reintentar } = useGps();
  const [esquinas, setEsquinas] = useState<Lectura[]>([]);
  const [tomando, setTomando] = useState(false);

  const contorno = esquinas.map(comoPunto);
  const siguiente = esquinas.length + 1;
  const completo = esquinas.length >= 3;
  const buenaSenal = estado === 'activo' && actual !== null && actual.precision <= PRECISION_MAXIMA;

  const marcar = async () => {
    setTomando(true);
    const l = await tomar();
    setTomando(false);
    if (!l || l.precision > PRECISION_MAXIMA) {
      avisar('No hubo buena señal', 'Quédate en la esquina e inténtalo de nuevo.');
      return;
    }
    const anterior = esquinas.at(-1);
    if (anterior && distancia(comoPunto(anterior), comoPunto(l)) < SEPARACION_MINIMA) {
      avisar('Sigues en la misma esquina', 'Camina hasta la siguiente y vuelve a tocar el botón.');
      return;
    }
    Vibration.vibrate(120); // se siente aunque el sol no deje ver la pantalla
    setEsquinas([...esquinas, l]);
  };

  const terminar = () => {
    if (seCruza(contorno)) {
      avisar(
        'Las esquinas se cruzan',
        'Hay que marcarlas en orden, siguiendo el borde. Quita las últimas y vuelve a marcarlas.'
      );
      return;
    }
    const { area, unidad } = areaLegible(medir(contorno).area);
    onListo({
      contorno,
      ...centro(contorno),
      altura: promediar(esquinas)?.altura ?? null,
      area,
      unidad,
      margen: margenArea(
        contorno,
        esquinas.map((e) => e.precision)
      ),
    });
  };

  const cancelar = async () => {
    if (tomando) return;
    const seguir =
      esquinas.length === 0 ||
      (await confirmar('¿Dejar de medir?', 'Se perderán las esquinas que marcaste.', 'Salir'));
    if (seguir) onCancelar();
  };

  const va = completo ? areaLegible(medir(contorno).area) : null;
  const titulo = tomando
    ? 'Quédate quieto'
    : va
      ? `${numero(va.area)} ${va.unidad}`
      : esquinas.length === 0
        ? 'Ve a una esquina'
        : `Ve a la esquina ${siguiente}`;
  const ayuda = tomando
    ? `Midiendo la esquina ${siguiente}. Son unos segundos.`
    : completo
      ? 'Si faltan esquinas, sigue marcando. Si ya están todas, termina.'
      : esquinas.length === 0
        ? 'Párate en el borde del lote y marca el punto.'
        : 'Camina por el borde. Donde haga curva, marca varios puntos.';

  return (
    <Modal visible animationType="slide" onRequestClose={() => void cancelar()}>
      <View style={{ flex: 1, backgroundColor: tema.parcela('') }}>
        <View style={[estilos.cabeza, { paddingTop: top + 16 }]}>
          <Texto v="gigante">{titulo}</Texto>
          <Texto>{ayuda}</Texto>
        </View>
        <View style={estilos.plano}>
          {contorno.length > 0 || actual ? (
            <PlanoLote
              detalle
              contorno={contorno}
              relleno={tema.velo}
              aqui={actual ? comoPunto(actual) : undefined}
            />
          ) : null}
        </View>
        <View style={{ backgroundColor: tema.fondo }}>
          <Loma color={tema.fondo} />
          <View style={[estilos.pie, { paddingBottom: bottom + 16 }]}>
            <Texto v="fuerte" accessibilityLiveRegion="polite">
              {estado === 'activo' && actual
                ? buenaSenal
                  ? `GPS listo: puede fallar unos ${Math.ceil(actual.precision)} metros.`
                  : 'Señal débil. Aléjate de árboles y casas, y espera un momento.'
                : {
                    buscando:
                      'Buscando el GPS. Sal a cielo abierto: sin señal puede tardar unos minutos.',
                    activo: '',
                    'sin-permiso': 'La app no tiene permiso para usar la ubicación.',
                    aproximada:
                      'El teléfono solo da la ubicación aproximada. Activa la exacta en los ajustes.',
                    apagado: 'No hay ubicación. Revisa que esté encendida en el teléfono.',
                  }[estado]}
            </Texto>
            {estado === 'sin-permiso' || estado === 'aproximada' ? (
              <Boton titulo="Abrir ajustes" onPress={() => void Linking.openSettings()} />
            ) : null}
            {estado === 'buscando' || estado === 'activo' ? (
              <Boton
                titulo={tomando ? 'Midiendo…' : `Marcar esquina ${siguiente}`}
                disabled={tomando || !buenaSenal}
                onPress={() => void marcar()}
              />
            ) : (
              <Boton tipo="secundario" titulo="Intentar de nuevo" onPress={reintentar} />
            )}
            {esquinas.length > 0 ? (
              <Fila>
                <Boton
                  flex={1}
                  tipo="secundario"
                  titulo="Quitar la última"
                  disabled={tomando}
                  onPress={() => setEsquinas(esquinas.slice(0, -1))}
                />
                {completo ? (
                  <Boton
                    flex={1}
                    tipo="secundario"
                    titulo="Terminar"
                    disabled={tomando}
                    onPress={terminar}
                  />
                ) : null}
              </Fila>
            ) : null}
            <Boton
              tipo="peligro"
              titulo="Dejar de medir"
              disabled={tomando}
              onPress={() => void cancelar()}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  cabeza: { paddingHorizontal: 20, gap: 6, width: '100%', maxWidth: 640, alignSelf: 'center' },
  plano: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36 },
  pie: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
});
