import type { CosechaPropia } from '../db/repositorio.ts';
import { claveCultivo, claveVariedad, plantillaDe } from './plantillas.ts';

type Punto = readonly [temperatura: number, min: number, max: number];

/**
 * Días hasta la cosecha a distintas temperaturas medias, de la más fría a la más cálida. Las alturas de
 * cada fuente se pasaron a temperatura con la recta Andina de `clima.ts`. Para agregar un cultivo hace
 * falta una fuente técnica con al menos dos climas.
 */
const DURACIONES: Record<string, { puntos: readonly Punto[]; fuente: string }> = {
  // "Aspectos técnicos de la producción de maíz en Colombia": 120 días al nivel del mar y 300 a 2.600 m,
  // que a 17 °C darían 225. En Nariño, a esa temperatura, el lugar más precoz tardó 191 (Lagos y otros,
  // Revista de Ciencias Agrícolas 32(1), 2015).
  maiz: {
    puntos: [
      [14, 300, 300],
      [17, 190, 225],
      [28, 120, 120],
    ],
    fuente: 'Fenalce, Agrosavia y Universidad de Nariño',
  },
  // Catálogo de variedades. Arbustivos, hasta los 1.800 m: 80 a 95 días. Los de clima frío, de 1.700 a
  // 2.700 m, casi todos volubles: 130 a 180.
  frijol: {
    puntos: [
      [16, 130, 180],
      [19, 80, 95],
    ],
    fuente: 'Corpoica',
  },
  // Fichas de variedades. Diacol Capiro: de 4 meses y medio a 6, entre los 2.000 y los 3.200 m.
  papa: {
    puntos: [
      [10, 180, 180],
      [17, 135, 135],
    ],
    fuente: 'Finagro',
  },
  // Ardila, Fischer y Balaguera, Rev. Colomb. Cienc. Hortic. 5(1), 2011: 1.100 grados día sobre 10 °C
  // desde el trasplante. Por debajo de 20 °C se siembra en invernadero, que no sigue el clima de afuera.
  tomate: {
    puntos: [
      [18, 110, 110],
      [20, 110, 110],
      [24, 80, 80],
    ],
    fuente: 'UPTC',
  },
  // UPRA, que cita a Fedecafé: 90 días en clima cálido y de 120 a 150 en frío. En Tunja, a 13 °C, se
  // cosechó a los 130 días del trasplante (Rev. Colomb. Cienc. Hortic. 11(2), 2017).
  cebolla: {
    puntos: [
      [13, 120, 150],
      [24, 90, 90],
    ],
    fuente: 'UPRA',
  },
  // FAO, "La yuca": de 7 a 12 meses en zonas cálidas y 12 o más entre los 1.300 y los 1.800 m.
  yuca: {
    puntos: [
      [18, 360, 720],
      [22, 360, 720],
      [27, 210, 360],
    ],
    fuente: 'FAO',
  },
  // Cenicafé, "Manejo agronómico del sistema café-musáceas", 2025: de 9 a 10 meses por debajo de los
  // 800 m y de 12 a 18 entre los 800 y los 1.700 m.
  platano: {
    puntos: [
      [19, 540, 540],
      [24.5, 360, 360],
      [27, 270, 300],
    ],
    fuente: 'Cenicafé',
  },
  // Cenicafé, "Manual del cafetero colombiano", tomo 1, tabla 6 de los aspectos agroecológicos.
  cafe: {
    puntos: [
      [14, 1438, 1438],
      [23, 442, 442],
    ],
    fuente: 'Cenicafé',
  },
};

const aCinco = (dias: number) => Math.round(dias / 5) * 5;

/**
 * Cuánto tarda un cultivo con esa temperatura media, o `null` si no hay una fuente.
 * Entre dos puntos cambia en línea recta lo que avanza el cultivo cada día (1 / días), que es como
 * funciona el tiempo térmico: con solo dos puntos repite la tabla de café de Cenicafé.
 */
export function duracionEnClima(
  cultivo: string,
  temperatura: number
): { dias: readonly [number, number]; oMas: boolean; fuente: string } | null {
  const id = plantillaDe(cultivo)?.id;
  const d = id ? DURACIONES[id] : undefined;
  if (!d) return null;
  const { puntos, fuente } = d;
  const t = Math.min(Math.max(temperatura, puntos[0][0]), puntos[puntos.length - 1][0]);
  const i = Math.max(
    1,
    puntos.findIndex((p) => p[0] >= t)
  );
  const [frio, calido] = [puntos[i - 1], puntos[i]];
  const parte = (t - frio[0]) / (calido[0] - frio[0]);
  const en = (k: 1 | 2) => aCinco(1 / ((1 - parte) / frio[k] + parte / calido[k]));
  // Más frío que lo estudiado: se sabe que tarda más, pero no cuánto.
  return { dias: [en(1), en(2)], oMas: temperatura < puntos[0][0], fuente };
}

/**
 * Lo que tardó ese cultivo en siembras propias de esos lotes, de la más rápida a la más lenta, o `null`.
 * Si hay de la misma variedad usa solo esas; si se sabe que son de otra, no las usa.
 */
export function duracionPropia(
  cosechas: CosechaPropia[],
  siembra: { id: string; cultivo: string; variedad: string },
  loteIds: string[]
): { dias: readonly [number, number]; lotes: string[]; veces: number } | null {
  const cultivo = claveCultivo(siembra.cultivo);
  if (!cultivo) return null;
  const variedad = claveVariedad(siembra.cultivo, siembra.variedad);
  // Fuera de esto no es la primera cosecha: casi siempre es un cultivo viejo anotado con otra fecha.
  const [min, max] = plantillaDe(siembra.cultivo)?.cosecha ?? [2, Infinity];
  const posibles = cosechas
    .filter(
      (c) =>
        c.siembra_id !== siembra.id &&
        loteIds.includes(c.lote_id) &&
        claveCultivo(c.cultivo) === cultivo &&
        c.dias >= min / 2 &&
        c.dias <= max * 3
    )
    .map((c) => ({ ...c, variedad: claveVariedad(c.cultivo, c.variedad) }));
  const iguales = posibles.filter((c) => c.variedad === variedad);
  const usadas = iguales.length
    ? iguales
    : posibles.filter((c) => c.variedad === '' || variedad === '');
  if (usadas.length === 0) return null;
  const dias = usadas.map((c) => c.dias);
  return {
    dias: [Math.min(...dias), Math.max(...dias)],
    lotes: [...new Set(usadas.map((c) => c.lote_id))],
    veces: usadas.length,
  };
}
