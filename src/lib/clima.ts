/*
 * Temperatura del aire según la altura, en °C: `a - b × metros`.
 * Chaves y Jaramillo (Cenicafé), "Regionalización de la temperatura del aire en Colombia", tabla 3.
 * Avances en Recursos Hidráulicos n.º 6, 1999. Frente a 360 estaciones del IDEAM (1991-2020), la media
 * falla unos 0,6 °C, y en 9 de cada 10 menos de 1,7 °C.
 */
type Recta = readonly [a: number, b: number];

export const REGIONES = [
  {
    id: 'andina', nombre: 'Andina', alturas: [100, 4482],
    media: [29.42, 0.0061], maxima: [33.97, 0.0058], minima: [23.97, 0.0059],
  },
  {
    id: 'caribe', nombre: 'Caribe', alturas: [0, 4000],
    media: [27.72, 0.0055], maxima: [33.06, 0.0062], minima: [23.1, 0.0061],
  },
  {
    // El estudio no da máximas ni mínimas para esta región.
    id: 'pacifica', nombre: 'Pacífica', alturas: [0, 1850],
    media: [27.05, 0.0057], maxima: null, minima: null,
  },
  {
    id: 'oriental', nombre: 'Llanos y Amazonia', alturas: [120, 4000],
    media: [27.37, 0.0057], maxima: [32.13, 0.0054], minima: [22.63, 0.0059],
  },
] as const satisfies readonly {
  id: string;
  nombre: string;
  /** Entre qué alturas se hizo el estudio: fuera de ahí no se calcula. */
  alturas: readonly [number, number];
  media: Recta;
  maxima: Recta | null;
  minima: Recta | null;
}[];

export type Region = (typeof REGIONES)[number]['id'];

export type Temperatura = { media: number; maxima: number | null; minima: number | null };

export function temperaturaPorAltura(
  altura: number | null,
  region: string | null
): Temperatura | null {
  const r = REGIONES.find((x) => x.id === region);
  if (!r || altura === null || altura < r.alturas[0] || altura > r.alturas[1]) return null;
  const en = (recta: Recta | null) => recta && Math.round(recta[0] - recta[1] * altura);
  return { media: en(r.media)!, maxima: en(r.maxima), minima: en(r.minima) };
}
