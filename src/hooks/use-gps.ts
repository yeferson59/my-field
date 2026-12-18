import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';

import { aLectura, promediar, type Lectura } from '@/lib/terreno';

export type EstadoGps = 'buscando' | 'activo' | 'sin-permiso' | 'aproximada' | 'apagado';

/** Tiempo quieto en cada esquina. */
const MUESTRA_MS = 8000;

/** Sigue el GPS mientras la pantalla está abierta. No necesita internet. */
export function useGps() {
  const [estado, setEstado] = useState<EstadoGps>('buscando');
  const [actual, setActual] = useState<Lectura | null>(null);
  const [intento, setIntento] = useState(0);
  const oyentes = useRef(new Set<(l: Lectura) => void>());

  useEffect(() => {
    let vivo = true;
    let suscripcion: Location.LocationSubscription | undefined;
    const pasarA = (nuevo: EstadoGps) => {
      if (vivo) setEstado(nuevo);
    };
    void (async () => {
      try {
        const permiso = await Location.requestForegroundPermissionsAsync();
        if (!permiso.granted) return pasarA('sin-permiso');
        if (permiso.ios?.accuracy === 'reduced' || permiso.android?.accuracy === 'coarse') {
          return pasarA('aproximada');
        }
        const nueva = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 1000,
            distanceInterval: 0,
          },
          (posicion) => {
            if (!vivo) return;
            const l = aLectura(posicion);
            setActual(l);
            setEstado('activo');
            oyentes.current.forEach((avisar) => avisar(l));
          },
          () => pasarA('apagado')
        );
        if (vivo) suscripcion = nueva;
        else nueva.remove();
      } catch {
        pasarA('apagado');
      }
    })();
    return () => {
      vivo = false;
      suscripcion?.remove();
    };
  }, [intento]);

  /** Promedia las lecturas de los próximos segundos. `null` si no llegó ninguna. */
  const tomar = async (): Promise<Lectura | null> => {
    const lecturas: Lectura[] = [];
    const anotar = (l: Lectura) => void lecturas.push(l);
    oyentes.current.add(anotar);
    // Con el teléfono quieto puede no avisar de nada nuevo: se pide al menos una lectura.
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation })
      .then((posicion) => anotar(aLectura(posicion)))
      .catch(() => undefined);
    await new Promise((seguir) => setTimeout(seguir, MUESTRA_MS));
    oyentes.current.delete(anotar);
    return promediar(lecturas);
  };

  const reintentar = () => {
    setEstado('buscando');
    setIntento((n) => n + 1);
  };

  return { estado, actual, tomar, reintentar };
}
