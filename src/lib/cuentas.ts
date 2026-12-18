import type { Cosechado, Lote, Movimiento, SiembraResumen } from '../db/repositorio.ts';
import { plantillaDe } from './plantillas.ts';

export type Resumen = {
  gastado: number;
  vendido: number;
  /** Por tipo de actividad, de mayor a menor. */
  gastos: { tipo: string; valor: number }[];
};

/** `anio` en `null` junta todos los años. */
export function resumirCuentas(movimientos: Movimiento[], anio: string | null): Resumen {
  const gastos = new Map<string, number>();
  let vendido = 0;
  for (const m of movimientos) {
    if (anio && m.anio !== anio) continue;
    if (m.tipo === null) vendido += m.valor;
    else gastos.set(m.tipo, (gastos.get(m.tipo) ?? 0) + m.valor);
  }
  return {
    vendido,
    gastado: [...gastos.values()].reduce((s, valor) => s + valor, 0),
    gastos: [...gastos]
      .map(([tipo, valor]) => ({ tipo, valor }))
      .sort((a, b) => b.valor - a.valor),
  };
}

type Medida = { cantidad: number; unidad: string | null };

export type Resultado = {
  siembra: SiembraResumen;
  cosechado: Medida[];
  porHectarea: Medida | null;
};

const coinciden = (a: SiembraResumen, b: SiembraResumen) =>
  a.id !== b.id &&
  a.lote_id === b.lote_id &&
  (!b.fecha_fin || a.fecha_siembra < b.fecha_fin) &&
  (!a.fecha_fin || b.fecha_siembra < a.fecha_fin);

/**
 * Siembras con cosecha o ventas, juntas por cultivo. El rendimiento usa el área de todo el lote: si lo
 * compartió con otra siembra, o se cosechó en varias unidades, no se puede saber y queda en `null`.
 */
export function compararCosechas(
  siembras: SiembraResumen[],
  lotes: Pick<Lote, 'id' | 'area' | 'unidad_area'>[],
  cosechas: Cosechado[]
): { cultivo: string; resultados: Resultado[] }[] {
  const grupos = new Map<string, { cultivo: string; resultados: Resultado[] }>();
  for (const siembra of siembras) {
    const cosechado = cosechas.filter((c) => c.siembra_id === siembra.id);
    if (cosechado.length === 0 && siembra.venta_total === 0) continue;
    const lote = lotes.find((l) => l.id === siembra.lote_id);
    const hectareas = lote?.area ? lote.area / (lote.unidad_area === 'ha' ? 1 : 10_000) : null;
    const sola = !siembras.some((otra) => coinciden(siembra, otra));
    const plantilla = plantillaDe(siembra.cultivo);
    const clave = plantilla?.id ?? siembra.cultivo.trim().toLowerCase();
    const grupo = grupos.get(clave) ?? {
      cultivo: plantilla?.nombre ?? siembra.cultivo.trim(),
      resultados: [],
    };
    grupo.resultados.push({
      siembra,
      cosechado,
      porHectarea:
        hectareas && sola && cosechado.length === 1
          ? { cantidad: cosechado[0].cantidad / hectareas, unidad: cosechado[0].unidad }
          : null,
    });
    grupos.set(clave, grupo);
  }
  const rinde = (r: Resultado) => r.porHectarea?.cantidad ?? -1;
  const saldo = ({ siembra: s }: Resultado) => s.venta_total - s.costo_total;
  for (const g of grupos.values()) {
    g.resultados.sort((a, b) => rinde(b) - rinde(a) || saldo(b) - saldo(a));
  }
  return [...grupos.values()].sort((a, b) => a.cultivo.localeCompare(b.cultivo, 'es'));
}
