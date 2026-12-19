import type { PlantingSummary, Wait } from '../db/repository.ts'
import { daysBetween, plainDate } from './format.ts'

type PlantingDates = Pick<PlantingSummary, 'planted_on' | 'ended_on' | 'days_to_harvest'>

/** In the ground right now: neither a plan nor ended. */
export const isGrowing = (planting: Pick<PlantingSummary, 'planned' | 'ended_on'>): boolean =>
  !planting.planned && !planting.ended_on

/** What is still to be planted, soonest first. */
export const plansOf = (plantings: PlantingSummary[]): PlantingSummary[] =>
  plantings
    .filter((planting) => planting.planned)
    .sort((a, b) => a.planted_on.localeCompare(b.planted_on))

const plural = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`

export const plantingDays = (planting: PlantingDates, today: string): number =>
  daysBetween(planting.planted_on, planting.ended_on ?? today)

export function plantingAge(planting: PlantingDates, today: string): string {
  const days = plantingDays(planting, today)
  if (planting.ended_on) return `duró ${plural(days)}`
  return days === 0 ? 'sembrado hoy' : `${plural(days)} de sembrado`
}

/** When a plan is meant to be planted: "Para el 3 mar, en 12 días". */
export function planDate({ planted_on }: PlantingDates, today: string): string {
  const days = daysBetween(today, planted_on)
  if (days === 0) return 'Para hoy'
  const date = plainDate(planted_on, today)
  return days > 0 ? `Para el ${date}, en ${plural(days)}` : `Era para el ${date}`
}

/** `null` if the duration is unknown or the planting has ended. */
export function harvestCountdown(planting: PlantingDates, today: string): string | null {
  if (!planting.days_to_harvest || planting.ended_on) return null
  const remaining = planting.days_to_harvest - plantingDays(planting, today)
  if (remaining <= 0) return 'Ya es tiempo de cosecha'
  return `Cosecha en ${plural(remaining)}`
}

/** "No coseches antes del 2 ene", or `null` if it can already be harvested. */
export function waitNotice(
  s: Pick<PlantingSummary, 'harvest_from' | 'ended_on'>,
  today: string
): string | null {
  if (s.ended_on || !s.harvest_from || s.harvest_from <= today) return null
  return `No coseches antes del ${plainDate(s.harvest_from, today)}`
}

export function waitReason({ date, days, detail }: Wait, today: string): string {
  const product = detail ? ` con ${detail}` : ''
  return `Fumigaste${product} el ${plainDate(date, today)} y hay que esperar ${plural(days)}.`
}
