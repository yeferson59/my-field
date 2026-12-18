const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const MESES_LARGOS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** Fecha local como `AAAA-MM-DD`. `toISOString()` la pasaría a UTC y de noche daría el día siguiente. */
export function aFechaISO(d: Date): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

export function desdeFechaISO(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

export function diasEntre(desde: string, hasta: string): number {
  const utc = (iso: string) => {
    const [a, m, d] = iso.split('-').map(Number);
    return Date.UTC(a, m - 1, d);
  };
  return Math.round((utc(hasta) - utc(desde)) / 86_400_000);
}

export function sumarDias(iso: string, dias: number): string {
  const d = desdeFechaISO(iso);
  d.setDate(d.getDate() + dias);
  return aFechaISO(d);
}

export function fechaCorta(iso: string, hoy = aFechaISO(new Date())): string {
  const dias = diasEntre(iso, hoy);
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias === -1) return 'Mañana';
  return fechaSola(iso, hoy);
}

/** Para usar dentro de una frase ("desde el 20 mar 2027"), donde "Mañana" no cabría. */
export function fechaSola(iso: string, hoy = aFechaISO(new Date())): string {
  const [a, m, d] = iso.split('-').map(Number);
  const base = `${d} ${MESES[m - 1]}`;
  return iso.slice(0, 4) === hoy.slice(0, 4) ? base : `${base} ${a}`;
}

/** "Viernes 18 de diciembre" */
export function fechaLarga(iso: string): string {
  const d = desdeFechaISO(iso);
  return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES_LARGOS[d.getMonth()]}`;
}

/** "Hoy", "Mañana" o "Domingo 20" */
export function fechaDia(iso: string, hoy = aFechaISO(new Date())): string {
  if (iso === hoy || iso === sumarDias(hoy, 1)) return fechaCorta(iso, hoy);
  const d = desdeFechaISO(iso);
  return `${DIAS[d.getDay()]} ${d.getDate()}`;
}

/** "3:05 p. m." */
export function hora(d: Date): string {
  const minutos = String(d.getMinutes()).padStart(2, '0');
  return `${d.getHours() % 12 || 12}:${minutos}${FIJO}${d.getHours() < 12 ? 'a.' : 'p.'}${FIJO}m.`;
}

/** "abril, mayo y octubre" */
export function enLista(partes: string[]): string {
  if (partes.length < 2) return partes.join('');
  const ultima = partes[partes.length - 1];
  return `${partes.slice(0, -1).join(', ')} ${/^h?i(?!e)/i.test(ultima) ? 'e' : 'y'} ${ultima}`;
}

function agrupar(n: number, decimales: number): string {
  const [entero, dec = ''] = Math.abs(n).toFixed(decimales).split('.');
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const resto = dec.replace(/0+$/, '');
  return (n < 0 ? '-' : '') + miles + (resto ? `,${resto}` : '');
}

export const numero = (n: number) => agrupar(n, 2);
/** Espacio que no se parte: evita que "$" quede en un renglón y el valor en el siguiente. */
export const FIJO = '\u00a0';

export const dinero = (n: number) => `$${FIJO}${agrupar(n, 2)}`;

/** Medidas: un solo punto o coma es decimal ("2,5" y "2.5" son dos y medio). */
export function leerNumero(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

/** Dinero: "120.000" y "120,000" son ciento veinte mil; "1.250,50" lleva centavos. */
export function leerDinero(texto: string): number | null {
  const t = texto.replace(/[\s$]/g, '');
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(\d{1,3}(?:([.,])\d{3})(?:\2\d{3})*|\d+)(?:([.,])(\d{1,2}))?$/.exec(t);
  if (!m || (m[2] && m[2] === m[3])) return null;
  return Number(`${m[1].replace(/[.,]/g, '')}.${m[4] ?? 0}`);
}
