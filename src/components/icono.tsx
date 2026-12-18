import { Image } from 'expo-image';
import { View } from 'react-native';

import { tipoDe, type TipoActividad } from '@/lib/catalogo';
import { plantillaDe } from '@/lib/plantillas';
import { useTema } from '@/lib/tema';

/*
 * Son imágenes incluidas en la app y no emojis: se ven igual en iPhone y Android, y sin internet.
 * Cultivos: Fluent Emoji (Microsoft, licencia MIT); la yuca es propia.
 * Acciones: Material Design Icons (Pictogrammers, licencia Apache 2.0).
 */
const CULTIVOS: Record<string, number> = {
  maiz: require('@/assets/iconos/cultivos/maiz.png'),
  frijol: require('@/assets/iconos/cultivos/frijol.png'),
  papa: require('@/assets/iconos/cultivos/papa.png'),
  tomate: require('@/assets/iconos/cultivos/tomate.png'),
  cebolla: require('@/assets/iconos/cultivos/cebolla.png'),
  yuca: require('@/assets/iconos/cultivos/yuca.png'),
  platano: require('@/assets/iconos/cultivos/platano.png'),
  cafe: require('@/assets/iconos/cultivos/cafe.png'),
};
const OTRO_CULTIVO: number = require('@/assets/iconos/cultivos/otro.png');

/** Símbolo blanco sobre un color propio, para reconocer la actividad sin leer. */
const ACTIVIDADES: Record<TipoActividad['id'], { imagen: number; color: string }> = {
  riego: { imagen: require('@/assets/iconos/acciones/riego.png'), color: '#1769AA' },
  abono: { imagen: require('@/assets/iconos/acciones/abono.png'), color: '#7A4B1E' },
  fumigacion: { imagen: require('@/assets/iconos/acciones/fumigacion.png'), color: '#7B3FA0' },
  deshierbe: { imagen: require('@/assets/iconos/acciones/deshierbe.png'), color: '#3F7D20' },
  poda: { imagen: require('@/assets/iconos/acciones/poda.png'), color: '#0F766E' },
  observacion: { imagen: require('@/assets/iconos/acciones/observacion.png'), color: '#A15C00' },
  cosecha: { imagen: require('@/assets/iconos/acciones/cosecha.png'), color: '#B4430F' },
  otra: { imagen: require('@/assets/iconos/acciones/otra.png'), color: '#4B5563' },
};

const SIMBOLOS = {
  hecho: require('@/assets/iconos/acciones/hecho.png') as number,
  quitar: require('@/assets/iconos/acciones/quitar.png') as number,
};

// Todos acompañan a un texto que ya dice lo mismo: el lector de pantalla los omite.
const OCULTO = { accessible: false, 'aria-hidden': true } as const;

/** Busca el dibujo por el nombre del cultivo; si no hay, muestra una planta. */
export function IconoCultivo({ cultivo, tamano = 44 }: { cultivo: string; tamano?: number }) {
  const id = plantillaDe(cultivo)?.id;
  return (
    <Image
      {...OCULTO}
      source={(id && CULTIVOS[id]) || OTRO_CULTIVO}
      style={{ width: tamano, height: tamano }}
      contentFit="contain"
    />
  );
}

/** El cultivo sobre el color de su parcela, para las listas. */
export function MuestraCultivo({ cultivo, tamano }: { cultivo: string; tamano: number }) {
  const tema = useTema();
  return (
    <View
      {...OCULTO}
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano * 0.22,
        backgroundColor: tema.parcela(cultivo),
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <IconoCultivo cultivo={cultivo} tamano={tamano * 0.72} />
    </View>
  );
}

export function IconoActividad({ tipo, tamano = 44 }: { tipo: string; tamano?: number }) {
  const { imagen, color } = ACTIVIDADES[tipoDe(tipo).id];
  return (
    <View
      {...OCULTO}
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano * 0.28,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Image source={imagen} style={{ width: tamano * 0.62, height: tamano * 0.62 }} />
    </View>
  );
}

export function Simbolo({
  nombre,
  color,
  tamano,
}: {
  nombre: keyof typeof SIMBOLOS;
  color: string;
  tamano: number;
}) {
  return (
    <Image
      {...OCULTO}
      source={SIMBOLOS[nombre]}
      tintColor={color}
      style={{ width: tamano, height: tamano }}
    />
  );
}
