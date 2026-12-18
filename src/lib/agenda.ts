import type { TareaResumen } from '../db/repositorio.ts';
import { aFechaISO, desdeFechaISO } from './formato.ts';

export const HORA_AVISO = 6;
/** iPhone guarda como máximo 64 avisos por app; se deja un margen. */
const MAXIMO = 60;

export type Aviso = { cuando: Date; cuerpo: string };

/** Un aviso por día con todo lo que toca, en vez de uno por tarea. */
export function avisosPorDia(tareas: TareaResumen[], ahora: Date): Aviso[] {
  const dias = new Map<string, TareaResumen[]>();
  for (const t of tareas) {
    if (t.fecha < aFechaISO(ahora)) continue;
    dias.set(t.fecha, [...(dias.get(t.fecha) ?? []), t]);
  }
  return [...dias.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, lista]) => {
      const cuando = desdeFechaISO(fecha);
      cuando.setHours(HORA_AVISO);
      const [primera, ...resto] = lista;
      const mas = resto.length === 0 ? '' : resto.length === 1 ? ' y 1 tarea más' : ` y ${resto.length} tareas más`;
      return { cuando, cuerpo: `${primera.titulo} · ${primera.cultivo}, ${primera.lote_nombre}${mas}` };
    })
    .filter((a) => a.cuando > ahora)
    .slice(0, MAXIMO);
}
