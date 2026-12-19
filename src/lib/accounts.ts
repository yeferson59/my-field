import type { Harvested, PlantingSummary, Plot, Transaction } from '../db/repository.ts'
import { cropKey, templateFor } from './templates.ts'

export type Summary = {
  spent: number
  sold: number
  /** By activity type, largest first. */
  expenses: { type: string, value: number }[]
}

/** A `null` `year` adds up all years. */
export function summarizeAccounts(transactions: Transaction[], year: string | null): Summary {
  const expenses = new Map<string, number>()
  let sold = 0
  for (const transaction of transactions) {
    if (year && transaction.year !== year) continue
    if (transaction.type === null) sold += transaction.value
    else expenses.set(transaction.type, (expenses.get(transaction.type) ?? 0) + transaction.value)
  }
  return {
    sold,
    spent: [...expenses.values()].reduce((s, value) => s + value, 0),
    expenses: [...expenses]
      .map(([type, value]) => ({ type, value }))
      .sort((a, b) => b.value - a.value),
  }
}

type Measurement = { quantity: number, unit: string | null }

export type Result = {
  planting: PlantingSummary
  harvested: Measurement[]
  perHectare: Measurement | null
}

const overlap = (a: PlantingSummary, b: PlantingSummary) =>
  a.id !== b.id &&
  a.plot_id === b.plot_id &&
  (!b.ended_on || a.planted_on < b.ended_on) &&
  (!a.ended_on || b.planted_on < a.ended_on)

/**
 * Plantings with harvests or sales, grouped by crop. The yield uses the area of the whole plot. If the
 * plot was shared with another planting, or the harvest has several units, it is unknown: `null`.
 */
export function compareHarvests(
  plantings: PlantingSummary[],
  plots: Pick<Plot, 'id' | 'area' | 'area_unit'>[],
  harvests: Harvested[]
): { crop: string, results: Result[] }[] {
  const groups = new Map<string, { crop: string, results: Result[] }>()
  for (const planting of plantings) {
    const harvested = harvests.filter((harvest) => harvest.planting_id === planting.id)
    if (harvested.length === 0 && planting.total_sales === 0) continue
    const plot = plots.find((l) => l.id === planting.plot_id)
    const hectares = plot?.area ? plot.area / (plot.area_unit === 'ha' ? 1 : 10_000) : null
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
