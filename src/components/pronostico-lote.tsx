import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Boton, Renglon, Texto } from '@/components/ui';
import { guardarPronostico } from '@/db/repositorio';
import { avisar } from '@/lib/avisos';
import { aFechaISO, fechaCorta, fechaDia, hora } from '@/lib/formato';
import { descargarPronostico, describirLluvia, zonaDe, type Pronostico } from '@/lib/pronostico';
import { useTema } from '@/lib/tema';

export function PronosticoLote({
  punto,
  pronostico,
  onCambio,
}: {
  punto: { lat: number; lon: number };
  /** El último que se guardó, aunque ya no haya señal. */
  pronostico: Pronostico | null;
  onCambio: () => Promise<void>;
}) {
  const db = useSQLiteContext();
  const [buscando, setBuscando] = useState(false);
  const hoy = aFechaISO(new Date());
  const dias = pronostico?.dias.filter((d) => d.fecha >= hoy) ?? [];
  const guardado = pronostico && new Date(pronostico.guardado);

  const actualizar = async () => {
    setBuscando(true);
    try {
      const r = await descargarPronostico(punto.lat, punto.lon);
      if (r === 'sin-senal') {
        avisar(
          'No hay internet',
          'Inténtalo cuando tengas señal. Lo demás de la app sigue funcionando.'
        );
      } else if (r === 'sin-servicio') {
        avisar('El pronóstico no respondió bien', 'Inténtalo más tarde.');
      } else {
        await guardarPronostico(db, zonaDe(punto.lat, punto.lon), {
          guardado: new Date().toISOString(),
          dias: r,
        });
        await onCambio();
      }
    } catch (error) {
      avisar('No se pudo guardar', error instanceof Error ? error.message : String(error));
    } finally {
      setBuscando(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      {dias.length > 0 ? (
        <View>
          {dias.map((d, i) => (
            <Renglon key={d.fecha} primero={i === 0}>
              <View style={estilos.fila}>
                <Gota llena={d.mm >= 5} media={d.mm >= 1} />
                <View style={{ flex: 1 }}>
                  <Texto v="fuerte">{fechaDia(d.fecha, hoy)}</Texto>
                  <Texto>{describirLluvia(d)}</Texto>
                </View>
              </View>
            </Renglon>
          ))}
        </View>
      ) : (
        <Texto>
          {pronostico
            ? 'El último que guardaste ya pasó.'
            : 'Descárgalo cuando tengas señal y queda guardado para verlo sin internet.'}
        </Texto>
      )}
      <Boton
        tipo="secundario"
        titulo={buscando ? 'Buscando…' : pronostico ? 'Actualizar pronóstico' : 'Ver pronóstico'}
        disabled={buscando}
        onPress={() => void actualizar()}
      />
      <Texto v="suave">
        {guardado
          ? `Guardado: ${fechaCorta(aFechaISO(guardado), hoy).toLowerCase()} a las ${hora(guardado)} `
          : ''}
        Es de Open-Meteo.com, para una zona de unos 10 km: en tu lote puede cambiar. Solo se envía
        esa zona, no el punto exacto.
      </Texto>
    </View>
  );
}

/** Vacía, a medias o llena según cuánto va a llover. El texto de al lado dice lo mismo. */
function Gota({ llena, media }: { llena: boolean; media: boolean }) {
  const tema = useTema();
  const gota = 'M14 3C14 3 5 13 5 18.5a9 9 0 0 0 18 0C23 13 14 3 14 3Z';
  return (
    <View accessible={false} aria-hidden>
      <Svg width={28} height={30} viewBox="0 0 28 30">
        {media && !llena ? <Path d="M5 18.5a9 9 0 0 0 18 0Z" fill={tema.lluvia} /> : null}
        <Path d={gota} fill={llena ? tema.lluvia : 'none'} stroke={tema.lluvia} strokeWidth={2} />
      </Svg>
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
