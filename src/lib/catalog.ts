export const ACTIVITY_TYPES = [
  { id: 'land', name: 'Preparar terreno', units: ['jornales', 'horas'], detail: 'Qué hiciste' },
  {
    id: 'seed',
    name: 'Semilla y siembra',
    units: ['kg', 'bultos', 'plantas', 'jornales'],
    detail: 'Semilla o trabajo',
  },
  { id: 'irrigation', name: 'Riego', units: ['L', 'm³', 'horas'], detail: null },
  { id: 'fertilizer', name: 'Abono', units: ['kg', 'bultos', 'L'], detail: 'Producto' },
  { id: 'spraying', name: 'Fumigación', units: ['L', 'ml', 'g'], detail: 'Producto' },
  { id: 'weeding', name: 'Deshierbe', units: ['jornales', 'horas'], detail: null },
  { id: 'pruning', name: 'Poda', units: ['jornales', 'horas'], detail: null },
  { id: 'observation', name: 'Observación', units: [], detail: 'Qué viste' },
  { id: 'harvest', name: 'Cosecha', units: ['kg', 'bultos', 'cajas'], detail: null },
  { id: 'transport', name: 'Transporte', units: ['viajes', 'kg'], detail: 'Qué llevaste' },
  { id: 'rent', name: 'Arriendo', units: ['meses'], detail: 'De qué' },
  { id: 'other', name: 'Otra', units: ['jornales', 'horas', 'kg', 'unidades'], detail: 'Qué hiciste' },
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

/** What the whole farm spends on. Those shared with the activities add up together in the accounts. */
export const EXPENSE_TYPES = [
  { id: 'tools', name: 'Herramientas' },
  { id: 'fences', name: 'Cercas y arreglos' },
  { id: 'rent', name: 'Arriendo' },
  { id: 'labor', name: 'Jornales' },
  { id: 'transport', name: 'Transporte' },
  { id: 'utilities', name: 'Agua y luz' },
  { id: 'taxes', name: 'Impuestos' },
  { id: 'other', name: 'Otro gasto' },
] as const satisfies readonly { id: string, name: string }[]

export type ExpenseType = (typeof EXPENSE_TYPES)[number]

/** Name of anything money was spent on, be it an activity or a farm expense. */
export const spendingName = (type: string): string =>
  type === 'lost'
    ? 'Dañado o perdido'
    : (EXPENSE_TYPES.find((t) => t.id === type)?.name ?? activityTypeFor(type).name)

/** What can be kept in the store. Each `id` is the activity type it is used in. */
export const SUPPLY_TYPES = [
  { id: 'fertilizer', name: 'Abono' },
  { id: 'spraying', name: 'Para fumigar' },
  { id: 'seed', name: 'Semilla' },
  { id: 'other', name: 'Otro insumo' },
] as const satisfies readonly { id: ActivityType['id'], name: string }[]

/** The units of its activity, except the ones that measure work. */
export const supplyUnits = (type: string): string[] =>
  activityTypeFor(type).units.filter((unit) => unit !== 'jornales' && unit !== 'horas')

/** In a budget, almost any work can also be counted in days of labor. */
export function budgetUnits({ id, units }: ActivityType): string[] {
  if (id === 'transport' || id === 'rent') return [...units]
  return [...new Set<string>([...units, 'jornales'])]
}

const SINGULAR: Record<string, string> = { jornales: 'jornal', meses: 'mes', unidades: 'unidad' }

/** "bultos" → "bulto" */
export const singularUnit = (unit: string): string => SINGULAR[unit] ?? unit.replace(/s$/, '')
