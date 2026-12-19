export const ACTIVITY_TYPES = [
  { id: 'irrigation', name: 'Riego', units: ['L', 'm³', 'horas'], detail: null },
  { id: 'fertilizer', name: 'Abono', units: ['kg', 'bultos', 'L'], detail: 'Producto' },
  { id: 'spraying', name: 'Fumigación', units: ['L', 'ml', 'g'], detail: 'Producto' },
  { id: 'weeding', name: 'Deshierbe', units: ['jornales', 'horas'], detail: null },
  { id: 'pruning', name: 'Poda', units: ['jornales', 'horas'], detail: null },
  { id: 'observation', name: 'Observación', units: [], detail: 'Qué viste' },
  { id: 'harvest', name: 'Cosecha', units: ['kg', 'bultos', 'cajas'], detail: null },
  { id: 'other', name: 'Otra', units: ['jornales', 'horas', 'kg'], detail: 'Qué hiciste' },
] as const satisfies readonly {
  id: string
  name: string
  units: readonly string[]
  detail: string | null
}[]

export type ActivityType = (typeof ACTIVITY_TYPES)[number]

/** An unknown type (for example, from a newer version) is shown as "Otra". */
export const activityTypeFor = (id: string): ActivityType =>
  ACTIVITY_TYPES.find((t) => t.id === id) ?? ACTIVITY_TYPES[ACTIVITY_TYPES.length - 1]
