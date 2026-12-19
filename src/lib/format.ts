const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export const LONG_MONTHS = [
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
]
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

/** Local date as `YYYY-MM-DD`. `toISOString()` would use UTC and give the next day at night. */
export function toISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseISODate(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d)
}

export function daysBetween(start: string, end: string): number {
  const utc = (iso: string) => {
    const [a, m, d] = iso.split('-').map(Number)
    return Date.UTC(a, m - 1, d)
  }
  return Math.round((utc(end) - utc(start)) / 86_400_000)
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export function shortDate(iso: string, today = toISODate(new Date())): string {
  const days = daysBetween(iso, today)
  if (days === 0) return 'Hoy'
  if (days === 1) return 'Ayer'
  if (days === -1) return 'Mañana'
  return plainDate(iso, today)
}

/** For use inside a sentence ("desde el 20 mar 2027"), where "Mañana" would not fit. */
export function plainDate(iso: string, today = toISODate(new Date())): string {
  const [a, m, d] = iso.split('-').map(Number)
  const base = `${d} ${MONTHS[m - 1]}`
  return iso.slice(0, 4) === today.slice(0, 4) ? base : `${base} ${a}`
}

/** "Viernes 18 de diciembre" */
export function longDate(iso: string): string {
  const d = parseISODate(iso)
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} de ${LONG_MONTHS[d.getMonth()]}`
}

/** "Hoy", "Mañana" or "Domingo 20" */
export function weekdayDate(iso: string, today = toISODate(new Date())): string {
  if (iso === today || iso === addDays(today, 1)) return shortDate(iso, today)
  const d = parseISODate(iso)
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()}`
}

/** "3:05 p. m." */
export function formatTime(d: Date): string {
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${d.getHours() % 12 || 12}:${minutes}${NBSP}${d.getHours() < 12 ? 'a.' : 'p.'}${NBSP}m.`
}

/** "abril, mayo y octubre" */
export function joinList(parts: string[]): string {
  if (parts.length < 2) return parts.join('')
  const last = parts[parts.length - 1]
  return `${parts.slice(0, -1).join(', ')} ${/^h?i(?!e)/i.test(last) ? 'e' : 'y'} ${last}`
}

function groupDigits(n: number, decimals: number): string {
  const [integer, dec = ''] = Math.abs(n).toFixed(decimals).split('.')
  const thousands = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const rest = dec.replace(/0+$/, '')
  return (n < 0 ? '-' : '') + thousands + (rest ? `,${rest}` : '')
}

export const formatNumber = (n: number) => groupDigits(n, 2)
/** No-break space: keeps "$" and its amount on the same line. */
export const NBSP = '\u00a0'

export const formatMoney = (n: number) => `$${NBSP}${groupDigits(n, 2)}`

/** Measurements: a single point or comma is a decimal ("2,5" and "2.5" are two and a half). */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.')
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null
}

/** Money: "120.000" and "120,000" are 120 thousand. "1.250,50" has cents. */
export function parseMoney(text: string): number | null {
  const t = text.replace(/[\s$]/g, '')
  if (/^\d+$/.test(t)) return Number(t)
  const m = /^(\d{1,3}(?:([.,])\d{3})(?:\2\d{3})*|\d+)(?:([.,])(\d{1,2}))?$/.exec(t)
  if (!m || (m[2] && m[2] === m[3])) return null
  return Number(`${m[1].replace(/[.,]/g, '')}.${m[4] ?? 0}`)
}
