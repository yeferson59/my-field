import { ESTACIONES } from './estaciones.ts';
import { aFechaISO, desdeFechaISO } from './formato.ts';
import { distancia } from './terreno.ts';

type Estacion = { nombre: string; lat: number; lon: number; meses: number[] };

export type Lluvia = {
  /** Milímetros de enero a diciembre. */
  meses: number[];
  /** De dónde salen, de la más cercana a la más lejana. */
  estaciones: { nombre: string; km: number }[];
};

const CUANTAS = 3;
/** Más lejos que esto, la lluvia de la estación ya no dice nada del lote. */
const KM_MAXIMOS = 40;

let leidas: Estacion[] | undefined;
export const leerEstaciones = (): Estacion[] =>
  (leidas ??= ESTACIONES.trim()
    .split('\n')
    .map((linea) => {
      const [nombre, ...resto] = linea.split(';');
      const [lat, lon, ...meses] = resto.map(Number);
      return { nombre, lat, lon, meses };
    }));

/**
 * Lluvia promedio de cada mes: las estaciones más cercanas, donde pesan más las que están más cerca.
 * `null` si no hay ninguna cerca. Cuánto falla se mide en tests/clima.test.ts.
 */
export function lluviaEn(lat: number, lon: number, estaciones = leerEstaciones()): Lluvia | null {
  const cerca = estaciones
    .map((e) => ({ ...e, km: distancia([lat, lon], [e.lat, e.lon]) / 1000 }))
    .filter((e) => e.km <= KM_MAXIMOS)
    .sort((a, b) => a.km - b.km)
    .slice(0, CUANTAS);
  if (cerca.length === 0) return null;
  // Con menos de 1 km se tratan igual: las coordenadas de las estaciones no son más exactas.
  const pesos = cerca.map((e) => 1 / Math.max(e.km, 1) ** 2);
  const suma = pesos.reduce((s, p) => s + p, 0);
  return {
    meses: cerca[0].meses.map((_, mes) =>
      Math.round(cerca.reduce((s, e, i) => s + e.meses[mes] * pesos[i], 0) / suma)
    ),
    estaciones: cerca.map(({ nombre, km }) => ({ nombre, km })),
  };
}

/** Los tres meses con más lluvia y los tres con menos, en el orden del calendario (enero es 0). */
export function resumirLluvia(meses: number[]): {
  total: number;
  lluviosos: number[];
  secos: number[];
} {
  const orden = meses.map((_, mes) => mes).sort((a, b) => meses[b] - meses[a]);
  const enCalendario = (lista: number[]) => lista.sort((a, b) => a - b);
  return {
    total: meses.reduce((s, mm) => s + mm, 0),
    lluviosos: enCalendario(orden.slice(0, 3)),
    secos: enCalendario(orden.slice(-3)),
  };
}

/**
 * Lo medido en los últimos 12 meses, contando el actual, con enero en la posición 0. `null` en los meses
 * sin ninguna medida: no es lo mismo que no haya llovido a que no se haya anotado.
 */
export function medidaPorMes(
  registros: { fecha: string; mm: number }[],
  hoy: string
): (number | null)[] {
  const inicio = desdeFechaISO(hoy);
  inicio.setDate(1);
  inicio.setMonth(inicio.getMonth() - 11);
  const desde = aFechaISO(inicio);
  const meses: (number | null)[] = Array(12).fill(null);
  for (const { fecha, mm } of registros) {
    if (fecha < desde || fecha > hoy) continue;
    const mes = Number(fecha.slice(5, 7)) - 1;
    meses[mes] = (meses[mes] ?? 0) + mm;
  }
  return meses;
}

export function compararConNormal(medido: number, normal: number): string {
  if (medido > normal * 1.2) return 'más de lo normal';
  if (medido < normal * 0.8) return 'menos de lo normal';
  return 'cerca de lo normal';
}
