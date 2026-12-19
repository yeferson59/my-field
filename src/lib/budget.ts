import type { Activity, BudgetItem, PlantingSummary, Plot, Price } from '../db/repository.ts'
import { hectaresOf, overlap, type compareHarvests } from './accounts.ts'
import { singularUnit } from './catalog.ts'
import { formatMoney, formatNumber, NBSP } from './format.ts'
import { cropKey, varietyKey } from './templates.ts'

export const itemTotal = ({ price, quantity }: Pick<BudgetItem, 'price' | 'quantity'>): number =>
  price * (quantity ?? 1)

export type BudgetGroup = { type: string, planned: number, spent: number, items: BudgetItem[] }

/** What was planned and spent on each type, largest plan first. Includes what nobody planned. */
export function groupBudget(
  items: BudgetItem[],
  activities: Pick<Activity, 'type' | 'cost'>[]
): BudgetGroup[] {
  const groups = new Map<string, BudgetGroup>()
  const groupOf = (type: string) => {
    const group = groups.get(type) ?? { type, planned: 0, spent: 0, items: [] }
    groups.set(type, group)
    return group
  }
  for (const item of items) {
    const group = groupOf(item.type)
    group.items.push(item)
    group.planned += itemTotal(item)
  }
  for (const { type, cost } of activities) if (cost) groupOf(type).spent += cost
  return [...groups.values()].sort((a, b) => b.planned - a.planned || b.spent - a.spent)
}

export type Estimate = {
  /** What the expected harvest would sell for. */
  income: number | null
  planned: number
  /** Already spent beyond what was planned for each type. */
  extra: number
  /** `null` until there is both a budget and an expected sale. */
  profit: number | null
  /** The lowest price per unit that covers the costs. */
  minPrice: number | null
  /** The smallest harvest that covers the costs at the expected price. */
  minQuantity: number | null
  /** Profit for every 1,000 spent, to compare crops that cost very different amounts. */
  perThousand: number | null
}

// Rounds up so that it really covers the costs, without being fooled by 6000.0000000001.
const roundUp = (n: number) => Math.ceil(n - 1e-6)

/** What the planting should leave, with the numbers the person wrote. The app does not guess prices. */
export function estimate(
  planting: Pick<
    PlantingSummary,
    'planned_cost' | 'projected_cost' | 'expected_quantity' | 'expected_price'
  >
): Estimate {
  const { planned_cost: planned, projected_cost, expected_quantity, expected_price } = planting
  // Without a budget, what was spent so far says nothing about the total.
  const cost = planned > 0 ? projected_cost : 0
  const income =
    expected_quantity !== null && expected_price !== null
      ? expected_quantity * expected_price
      : null
  const profit = income !== null && cost > 0 ? income - cost : null
  return {
    income,
    planned,
    extra: planned > 0 ? projected_cost - planned : 0,
    profit,
    minPrice: cost > 0 && expected_quantity ? roundUp(cost / expected_quantity) : null,
    minQuantity: cost > 0 && expected_price ? roundUp(cost / expected_price) : null,
    perThousand: profit !== null ? (profit / cost) * 1000 : null,
  }
}

export const profitLabel = (profit: number) =>
  `${profit >= 0 ? 'Ganancia' : 'Pérdida'} esperada`

/** One line for the lists. */
export function estimateSummary(planting: Parameters<typeof estimate>[0]): string {
  const { profit, planned, income } = estimate(planting)
  if (profit !== null) return `${profitLabel(profit)} ${formatMoney(Math.abs(profit))}`
  if (planned > 0) return `Vas a gastar ${formatMoney(planned)}`
  return income !== null ? 'Faltan los gastos' : 'Sin presupuesto'
}

/** "30 bultos" */
export const formatQuantity = (quantity: number, unit: string | null): string =>
  [formatNumber(quantity), unit].filter(Boolean).join(NBSP)

/** What has to happen to at least recover the money, or `null` if there is not enough data. */
export function describeBreakEven(
  planting: Parameters<typeof estimate>[0] & Pick<PlantingSummary, 'expected_unit'>
): string | null {
  const { minPrice, minQuantity } = estimate(planting)
  const unit = planting.expected_unit ?? 'unidades'
  const price = minPrice !== null ? formatMoney(minPrice) : null
  const quantity = minQuantity !== null ? formatQuantity(minQuantity, unit) : null
  if (price && quantity) {
    return `Para no perder, te tienen que pagar cada ${singularUnit(unit)} a ${price} o más. Al precio que esperas, te basta con cosechar ${quantity}.`
  }
  if (price) return `Para no perder, te tienen que pagar cada ${singularUnit(unit)} a ${price} o más.`
  if (quantity) return `A ese precio, para no perder tienes que cosechar ${quantity} o más.`
  return null
}

export type OwnYield = {
  quantity: number
  unit: string | null
  plot_name: string
  /** For the area of this plot, or `null` if it is unknown. */
  here: number | null
}

/**
 * What the last harvest of that crop gave per hectare, and what it would be in this plot. Never uses
 * the ones known to be another variety. `harvests` comes from `compareHarvests`.
 */
export function ownYield(
  harvests: ReturnType<typeof compareHarvests>,
  planting: Pick<PlantingSummary, 'id' | 'crop' | 'variety'>,
  plot: Pick<Plot, 'area' | 'area_unit'> | undefined
): OwnYield | null {
  const crop = cropKey(planting.crop)
  const variety = varietyKey(planting.crop, planting.variety)
  const [last] = harvests
    .flatMap((group) => group.results)
    .filter((result) => {
      const other = varietyKey(result.planting.crop, result.planting.variety)
      return (
        result.perHectare !== null &&
        result.planting.id !== planting.id &&
        cropKey(result.planting.crop) === crop &&
        (other === variety || other === '' || variety === '')
      )
    })
    .sort((a, b) => b.planting.planted_on.localeCompare(a.planting.planted_on))
  if (!last?.perHectare) return null
  const { quantity, unit } = last.perHectare
  const hectares = hectaresOf(plot)
  return {
    quantity: Math.round(quantity),
    unit,
    plot_name: last.planting.plot_name,
    here: hectares === null ? null : Math.round(quantity * hectares),
  }
}

/** The last price paid for that crop, sold in that unit. `prices` comes newest first. */
export const lastPrice = (prices: Price[], crop: string, unit: string): Price | null =>
  prices.find((price) => price.unit === unit && cropKey(price.crop) === cropKey(crop)) ?? null

/**
 * The last planting of that crop that already gave a harvest or ended, because the costs of one still
 * growing are incomplete. `scale` fits its costs to the size of the new plot. It is 1 when an area is
 * unknown or when that plot was shared with another planting.
 */
export function previousCosts(
  planting: Pick<PlantingSummary, 'id' | 'crop' | 'plot_id'>,
  all: PlantingSummary[],
  plots: Pick<Plot, 'id' | 'area' | 'area_unit'>[],
  harvestedIds: string[]
): { source: PlantingSummary, scale: number } | null {
  const planted = all.filter((other) => !other.planned)
  const [source] = planted
    .filter(
      (other) =>
        other.id !== planting.id &&
        other.total_cost > 0 &&
        (other.ended_on !== null || harvestedIds.includes(other.id)) &&
        cropKey(other.crop) === cropKey(planting.crop)
    )
    .sort((a, b) => b.planted_on.localeCompare(a.planted_on))
  if (!source) return null
  const areaOf = (id: string) => hectaresOf(plots.find((plot) => plot.id === id))
  const there = areaOf(source.plot_id)
  const here = areaOf(planting.plot_id)
  const alone = !planted.some((other) => overlap(source, other))
  return { source, scale: alone && there && here ? here / there : 1 }
}

/** One planned expense per type. When scaled, it is rounded because it is only an approximation. */
export const budgetFromSpending = (
  activities: Pick<Activity, 'type' | 'cost'>[],
  scale: number
): Pick<BudgetItem, 'type' | 'price'>[] =>
  groupBudget([], activities).map(({ type, spent }) => ({
    type,
    price: scale === 1 ? spent : Math.max(100, Math.round((spent * scale) / 100) * 100),
  }))

export type PlanMetric = 'total' | 'perThousand' | 'perMonth' | 'perHectare'

export type ComparedPlan = {
  planting: PlantingSummary
  value: number | null
  /** What has to be written to know the value. */
  missing: string | null
}

/** The plans from best to worst. Those without enough data go last. */
export function comparePlans(
  plans: PlantingSummary[],
  plots: Pick<Plot, 'id' | 'area' | 'area_unit'>[],
  metric: PlanMetric
): ComparedPlan[] {
  return plans
    .map((planting): ComparedPlan => {
      const unknown = (missing: string) => ({ planting, value: null, missing })
      const known = (value: number) => ({ planting, value: Math.round(value), missing: null })
      const { profit, perThousand, planned } = estimate(planting)
      if (profit === null || perThousand === null) {
        return unknown(planned > 0 ? 'Falta la cosecha o el precio' : 'Faltan los gastos')
      }
      if (metric === 'total') return known(profit)
      if (metric === 'perThousand') return known(perThousand)
      if (metric === 'perMonth') {
        const days = planting.days_to_harvest
        return days ? known(profit / (days / 30)) : unknown('Faltan los días hasta la cosecha')
      }
      const hectares = hectaresOf(plots.find((plot) => plot.id === planting.plot_id))
      return hectares ? known(profit / hectares) : unknown('Falta el área del lote')
    })
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || 0)
}
