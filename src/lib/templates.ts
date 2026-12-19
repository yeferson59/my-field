/**
 * Times based on technical manuals (see `source`). Where the manual gives a range, a day within it was
 * chosen. Checking for pests every 15 days is a general practice, not from the manual.
 * They change with the variety, climate, elevation and soil: everything can be adjusted in the app.
 */
export type TemplateTask = { day: number, type: string, title: string, every?: number }

export type Template = {
  id: string
  name: string
  start: 'planting' | 'transplant'
  /** Days to harvest: first and last of the usual range. */
  harvest: readonly [number, number]
  tasks: readonly TemplateTask[]
  source: string
}

const PEST_CHECK: TemplateTask = {
  day: 15,
  type: 'observation',
  title: 'Revisar plagas y enfermedades',
  every: 15,
}

export const TEMPLATES: readonly Template[] = [
  {
    id: 'maize',
    name: 'Maíz',
    start: 'planting',
    harvest: [120, 150],
    tasks: [
      PEST_CHECK,
      { day: 20, type: 'weeding', title: 'Primer deshierbe' },
      { day: 28, type: 'fertilizer', title: 'Segundo abono (maíz rodillero)' },
      { day: 40, type: 'weeding', title: 'Segundo deshierbe' },
      { day: 45, type: 'fertilizer', title: 'Tercer abono, si va creciendo lento' },
    ],
    source: 'HarvestPlus y CGIAR, maíz en Colombia',
  },
  {
    id: 'bean',
    name: 'Fríjol',
    start: 'planting',
    harvest: [80, 95],
    tasks: [
      PEST_CHECK,
      { day: 15, type: 'weeding', title: 'Primer deshierbe' },
      { day: 40, type: 'weeding', title: 'Segundo deshierbe' },
    ],
    source:
      'Corpoica, variedades de fríjol arbustivo (Colombia), e ICTA y CGIAR, labores (Guatemala)',
  },
  {
    id: 'potato',
    name: 'Papa',
    start: 'planting',
    harvest: [120, 180],
    tasks: [PEST_CHECK, { day: 40, type: 'weeding', title: 'Deshierbe y aporque' }],
    source: 'Fedepapa (Colombia) y UNL (Ecuador)',
  },
  {
    id: 'tomato',
    name: 'Tomate',
    start: 'transplant',
    harvest: [80, 115],
    tasks: [
      PEST_CHECK,
      { day: 20, type: 'fertilizer', title: 'Primer abono después del trasplante' },
      { day: 28, type: 'pruning', title: 'Poda de formación y quitar chupones' },
      { day: 35, type: 'weeding', title: 'Deshierbe (empieza la época crítica)' },
      { day: 40, type: 'fertilizer', title: 'Segundo abono' },
      { day: 55, type: 'weeding', title: 'Segundo deshierbe' },
      { day: 60, type: 'fertilizer', title: 'Tercer abono' },
    ],
    source: 'FAO y Corpoica, tomate en Antioquia',
  },
  {
    id: 'onion',
    name: 'Cebolla de bulbo',
    start: 'transplant',
    harvest: [100, 130],
    tasks: [
      { day: 9, type: 'fertilizer', title: 'Primer abono después del trasplante' },
      PEST_CHECK,
      { day: 30, type: 'fertilizer', title: 'Segundo abono' },
      { day: 60, type: 'fertilizer', title: 'Tercer abono' },
    ],
    source: 'U. Agraria La Molina (Perú) y U. de La Plata (Argentina)',
  },
  {
    id: 'cassava',
    name: 'Yuca',
    start: 'planting',
    harvest: [270, 720],
    tasks: [
      { day: 22, type: 'weeding', title: 'Primer deshierbe' },
      { day: 40, type: 'weeding', title: 'Segundo deshierbe' },
      { day: 60, type: 'weeding', title: 'Tercer deshierbe' },
      { day: 115, type: 'weeding', title: 'Cuarto deshierbe' },
    ],
    source: 'CIAT, control de malezas en yuca',
  },
  {
    id: 'plantain',
    name: 'Plátano',
    start: 'planting',
    harvest: [270, 315],
    tasks: [{ day: 90, type: 'pruning', title: 'Deshije (y después, abonar)', every: 60 }],
    source: 'IDIAP, plátano en Panamá',
  },
  {
    id: 'coffee',
    name: 'Café',
    start: 'planting',
    harvest: [540, 540],
    tasks: [
      { day: 60, type: 'fertilizer', title: 'Abono del mes 2' },
      { day: 180, type: 'fertilizer', title: 'Abono del mes 6' },
      { day: 300, type: 'fertilizer', title: 'Abono del mes 10' },
      { day: 420, type: 'fertilizer', title: 'Abono del mes 14' },
      { day: 540, type: 'fertilizer', title: 'Abono del mes 18' },
    ],
    source: 'Cenicafé, café en crecimiento (Colombia)',
  },
]

const wordsOf = (text: string, separator = /[^a-z]+/) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(separator)
    .filter(Boolean)

/** Recognizes the crop with extra text: "Maíz amarillo" is maize. "Papaya" is not "Papa". */
export function templateFor(crop: string): Template | null {
  const written = wordsOf(crop)
  return TEMPLATES.find((template) => written.includes(wordsOf(template.name)[0])) ?? null
}

/** Same for "Maíz" and "maiz amarillo": groups the plantings of one crop. */
export function cropKey(crop: string): string {
  return templateFor(crop)?.id ?? wordsOf(crop).join(' ')
}

const WITH_DIGITS = /[^a-z0-9]+/ // "ICA V-305" and "ICA V-508" are different

/** The variety, from its field or from the name ("Maíz amarillo"). Empty if unknown. */
export function varietyKey(crop: string, variety: string | null): string {
  const written = wordsOf(variety ?? '', WITH_DIGITS).join(' ')
  const template = templateFor(crop)
  if (written || !template) return written
  const commonWords = wordsOf(template.name)
  return wordsOf(crop, WITH_DIGITS)
    .filter((p) => !commonWords.includes(p))
    .join(' ')
}

export function harvestTime([min, max]: readonly [number, number]): string {
  const inMonths = min >= 270
  const a = inMonths ? Math.round(min / 30) : min
  const b = inMonths ? Math.round(max / 30) : max
  const unit = inMonths ? 'meses' : 'días'
  return a === b ? `cerca de ${a} ${unit}` : `de ${a} a ${b} ${unit}`
}

/**
 * The template tasks plus the harvest reminder, in order. Also works without a template.
 * `currentDay`: days since planting. Repeating tasks start on their next date.
 */
export function suggestedTasks(
  template: Template | null,
  daysToHarvest: number | null,
  currentDay = 0
): TemplateTask[] {
  const tasks = (template?.tasks ?? []).map((task) =>
    task.every && task.day < currentDay
      ? { ...task, day: task.day + Math.ceil((currentDay - task.day) / task.every) * task.every }
      : task
  )
  if (daysToHarvest) {
    tasks.push({ day: daysToHarvest, type: 'harvest', title: 'Revisar si ya está para cosechar' })
  }
  return tasks.sort((a, b) => a.day - b.day)
}
