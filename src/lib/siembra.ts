import type { Espera, SiembraResumen } from '../db/repositorio.ts';
import { diasEntre, fechaSola } from './formato.ts';

type Fechas = Pick<SiembraResumen, 'fecha_siembra' | 'fecha_fin' | 'dias_cosecha'>;

const plural = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;

export const diasSiembra = (s: Fechas, hoy: string): number =>
  diasEntre(s.fecha_siembra, s.fecha_fin ?? hoy);

export function edadSiembra(s: Fechas, hoy: string): string {
  const dias = diasSiembra(s, hoy);
  if (s.fecha_fin) return `duró ${plural(dias)}`;
  return dias === 0 ? 'sembrado hoy' : `${plural(dias)} de sembrado`;
}

/** `null` si no se sabe cuánto tarda o si ya terminó. */
export function faltaCosecha(s: Fechas, hoy: string): string | null {
  if (!s.dias_cosecha || s.fecha_fin) return null;
  const faltan = s.dias_cosecha - diasSiembra(s, hoy);
  if (faltan <= 0) return 'Ya es tiempo de cosecha';
  return `Cosecha en ${plural(faltan)}`;
}

/** "No coseches antes del 2 ene", o `null` si ya se puede. */
export function avisoEspera(
  s: Pick<SiembraResumen, 'cosechar_desde' | 'fecha_fin'>,
  hoy: string
): string | null {
  if (s.fecha_fin || !s.cosechar_desde || s.cosechar_desde <= hoy) return null;
  return `No coseches antes del ${fechaSola(s.cosechar_desde, hoy)}`;
}

export function motivoEspera({ fecha, dias, detalle }: Espera, hoy: string): string {
  const producto = detalle ? ` con ${detalle}` : '';
  return `Fumigaste${producto} el ${fechaSola(fecha, hoy)} y hay que esperar ${plural(dias)}.`;
}
