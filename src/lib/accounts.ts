import type { Debt, Harvested, PlantingSummary, Plot, Transaction } from '../db/repository.ts'
import { spendingName } from './catalog.ts'
import { daysBetween, formatMoney, parseMoney, plainDate } from './format.ts'
import { cropKey, templateFor } from './templates.ts'

export type Summary = {
  /** Everything, including the farm. */
  spent: number
  /** The part of `spent` that belongs to no planting. */
  farm: number
  sold: number
  /** By type, largest first. */
  expenses: { type: string, value: number }[]
}

/** A `null` `year` adds up all years. */
export function summarizeAccounts(transactions: Transaction[], year: string | null): Summary {
  const expenses = new Map<string, number>()
  let sold = 0
  let farm = 0
  for (const transaction of transactions) {
    if (year && transaction.year !== year) continue
    const { type, value } = transaction
    if (type === null) {
      sold += value
      continue
    }
    expenses.set(type, (expenses.get(type) ?? 0) + value)
    if (transaction.farm) farm += value
  }
  return {
    sold,
    farm,
    spent: [...expenses.values()].reduce((s, value) => s + value, 0),
    expenses: [...expenses]
      .map(([type, value]) => ({ type, value }))
      .sort((a, b) => b.value - a.value),
  }
}

/** What others owe the person and what the person owes. */
export const sumDebts = (debts: Pick<Debt, 'kind' | 'owed'>[]) => ({
  toCollect: debts.reduce((sum, debt) => sum + (debt.kind === 'sale' ? debt.owed : 0), 0),
  toPay: debts.reduce((sum, debt) => sum + (debt.kind === 'sale' ? 0 : debt.owed), 0),
})

/** "Don Luis", or what was sold or bought if there is no name. */
export const debtName = ({ kind, type, detail, crop }: Debt): string =>
  detail ?? (kind === 'sale' ? `Venta de ${crop?.toLowerCase()}` : spendingName(type ?? 'other'))

/** What has to be done: "Cobrar a Don Luis" or "Pagar: Urea". */
export function debtAction(debt: Debt): string {
  if (debt.kind !== 'sale') return `Pagar: ${debtName(debt)}`
  return debt.detail ? `Cobrar a ${debt.detail}` : `Cobrar: ${debtName(debt).toLowerCase()}`
}

/** "Para el 3 ene" or "Venció hace 2 días". `null` if no date was agreed. */
export function dueText(due: string | null, today: string): string | null {
  if (!due) return null
  const days = daysBetween(today, due)
  if (days < 0) return `Venció hace ${-days} ${days === -1 ? 'día' : 'días'}`
  if (days < 2) return days === 0 ? 'Para hoy' : 'Para mañana'
  return `Para el ${plainDate(due, today)}`
}

/** Reads what is still owed of `total`. Nothing or zero means it is all paid. */
export function parseOwed(
  text: string,
  total: number | null
): { owed: number | null, error: string | null } {
  const owed = text.trim() ? parseMoney(text) : 0
  if (owed === null) return { owed: null, error: 'Escribe solo el valor, por ejemplo 50.000.' }
  if (owed > (total ?? 0)) {
    return { owed: null, error: `No puede ser más que el total, ${formatMoney(total ?? 0)}.` }
  }
  return { owed: owed || null, error: null }
}

type Measurement = { quantity: number, unit: string | null }

export type Result = {
  planting: PlantingSummary
  harvested: Measurement[]
  perHectare: Measurement | null
}

/** `null` if the area is unknown. */
export const hectaresOf = (plot: Pick<Plot, 'area' | 'area_unit'> | undefined): number | null =>
  plot?.area ? plot.area / (plot.area_unit === 'ha' ? 1 : 10_000) : null

export const overlap = (a: PlantingSummary, b: PlantingSummary) =>
  a.id !== b.id &&
  a.plot_id === b.plot_id &&
  (!b.ended_on || a.planted_on < b.ended_on) &&
  (!a.ended_on || b.planted_on < a.ended_on)

/**
 * Plantings with harvests or sales, grouped by crop. The yield uses the area of the whole plot. If the
 * plot was shared with another planting, or the harvest has several units, it is unknown: `null`.
 * Plans are left out: they do not take up the plot yet.
 */
export function compareHarvests(
  all: PlantingSummary[],
  plots: Pick<Plot, 'id' | 'area' | 'area_unit'>[],
  harvests: Harvested[]
): { crop: string, results: Result[] }[] {
  const plantings = all.filter((planting) => !planting.planned)
  const groups = new Map<string, { crop: string, results: Result[] }>()
  for (const planting of plantings) {
    const harvested = harvests.filter((harvest) => harvest.planting_id === planting.id)
    if (harvested.length === 0 && planting.total_sales === 0) continue
    const hectares = hectaresOf(plots.find((plot) => plot.id === planting.plot_id))
    const alone = !plantings.some((other) => overlap(planting, other))
    const key = cropKey(planting.crop)
    const group = groups.get(key) ?? {
      crop: templateFor(planting.crop)?.name ?? planting.crop.trim(),
      results: [],
    }
    group.results.push({
      planting,
      harvested,
      perHectare:
        hectares && alone && harvested.length === 1
          ? { quantity: harvested[0].quantity / hectares, unit: harvested[0].unit }
          : null,
    })
    groups.set(key, group)
  }
  const yieldOf = (result: Result) => result.perHectare?.quantity ?? -1
  const balance = ({ planting }: Result) => planting.total_sales - planting.total_cost
  for (const g of groups.values()) {
    g.results.sort((a, b) => yieldOf(b) - yieldOf(a) || balance(b) - balance(a))
  }
  return [...groups.values()].sort((a, b) => a.crop.localeCompare(b.crop, 'es'))
}
