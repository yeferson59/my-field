/*
 * Genera src/lib/estaciones.ts con la lluvia mensual medida por el IDEAM. Necesita internet, la app no.
 * Uso: node scripts/estaciones.mjs
 */
import { writeFileSync } from 'node:fs';

const PERIODO = '1991-2020';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const url = new URL('https://www.datos.gov.co/resource/nsz2-kzcq.json');
url.searchParams.set('$where', `par_metro='PRECIPITACIÓN' AND periodo='${PERIODO}'`);
url.searchParams.set('$order', 'c_digo');
url.searchParams.set('$limit', '10000');
const respuesta = await fetch(url);
if (!respuesta.ok) throw new Error(`datos.gov.co respondió ${respuesta.status}`);

const filas = (await respuesta.json()).map((e) => {
  const nombre = e.estaci_n
    .replace(/[;`\\$]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ AUT$/, ''); // "automática"
  const numeros = [e.latitud, e.longitud, ...MESES.map((m) => e[m])].map(Number);
  const [lat, lon, ...lluvia] = numeros;
  const valida =
    nombre && lat > -5 && lat < 14 && lon > -82 && lon < -66 && lluvia.every((mm) => mm >= 0);
  if (!valida) throw new Error(`Estación con datos raros: ${JSON.stringify(e)}`);
  return [nombre, lat, lon, ...lluvia.map(Math.round)].join(';');
});
if (filas.length < 1500) throw new Error(`Solo llegaron ${filas.length} estaciones`);

writeFileSync(
  new URL('../src/lib/estaciones.ts', import.meta.url),
  `/*
 * Generado por scripts/estaciones.mjs: no lo edites a mano.
 * "Normales Climatológicas de Colombia", IDEAM, periodo ${PERIODO}, licencia CC BY-SA 4.0.
 * https://www.datos.gov.co/d/nsz2-kzcq
 * Una estación por línea: nombre;latitud;longitud;milímetros de enero a diciembre.
 */
export const ESTACIONES = \`
${filas.join('\n')}
\`;
`
);
console.log(`${filas.length} estaciones`);
