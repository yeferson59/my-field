import { useColorScheme } from 'react-native';

import { claro, colorParcela, fijos, oscuro } from '@/lib/colores';
import { plantillaDe } from '@/lib/plantillas';

export type Tema = typeof claro & typeof fijos & { parcela: (cultivo: string) => string };

const crear = (deNoche: boolean): Tema => ({
  ...(deNoche ? oscuro : claro),
  ...fijos,
  parcela: (cultivo) => colorParcela(plantillaDe(cultivo)?.id, deNoche),
});
const DIA = crear(false);
const NOCHE = crear(true);

export const useTema = (): Tema => (useColorScheme() === 'dark' ? NOCHE : DIA);

/** Cada peso es una fuente aparte: no se combinan con `fontWeight`, que en Android la deforma. */
export const letra = {
  titulo: 'Sansita_800ExtraBold',
  texto: 'Archivo_400Regular',
  fuerte: 'Archivo_600SemiBold',
} as const;
