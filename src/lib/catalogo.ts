export const TIPOS = [
  { id: 'riego', nombre: 'Riego', unidades: ['L', 'm³', 'horas'], detalle: null },
  { id: 'abono', nombre: 'Abono', unidades: ['kg', 'bultos', 'L'], detalle: 'Producto' },
  { id: 'fumigacion', nombre: 'Fumigación', unidades: ['L', 'ml', 'g'], detalle: 'Producto' },
  { id: 'deshierbe', nombre: 'Deshierbe', unidades: ['jornales', 'horas'], detalle: null },
  { id: 'poda', nombre: 'Poda', unidades: ['jornales', 'horas'], detalle: null },
  { id: 'observacion', nombre: 'Observación', unidades: [], detalle: 'Qué viste' },
  { id: 'cosecha', nombre: 'Cosecha', unidades: ['kg', 'bultos', 'cajas'], detalle: null },
  { id: 'otra', nombre: 'Otra', unidades: ['jornales', 'horas', 'kg'], detalle: 'Qué hiciste' },
] as const satisfies readonly {
  id: string;
  nombre: string;
  unidades: readonly string[];
  detalle: string | null;
}[];

export type TipoActividad = (typeof TIPOS)[number];

/** Un tipo desconocido (por ejemplo, de una versión más nueva) se muestra como "Otra". */
export const tipoDe = (id: string): TipoActividad =>
  TIPOS.find((t) => t.id === id) ?? TIPOS[TIPOS.length - 1];
