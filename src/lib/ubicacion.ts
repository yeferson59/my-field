import * as Location from 'expo-location';

import { aLectura, type Lectura } from '@/lib/terreno';

const ESPERA_MS = 20_000;

/** El GPS no necesita internet, pero sin señal celular el primer punto puede tardar. */
export async function ubicacionActual(): Promise<Lectura | 'sin-permiso' | 'sin-senal'> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return 'sin-permiso';

  const actual = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(
    () => null
  );
  const limite = new Promise<null>((r) => setTimeout(() => r(null), ESPERA_MS));
  const posicion =
    (await Promise.race([actual, limite])) ??
    // Un punto viejo podría ser de otro lote: solo sirve si es de hace menos de un minuto.
    (await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 100 }).catch(
      () => null
    ));
  if (!posicion) return 'sin-senal';
  return aLectura(posicion);
}
