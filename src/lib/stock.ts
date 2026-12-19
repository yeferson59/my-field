/** Smaller than this is a rounding leftover, not something kept in the store. */
export const NOTHING = 1e-6

type Purchase = { quantity: number, cost: number }

/**
 * What each use costs, taking from the oldest purchase first. `purchases` and `uses` (quantities) come
 * from oldest to newest, so buying at a new price never changes what was already used. Amounts are whole
 * pesos, and using everything costs exactly what was paid. What exceeds the purchases takes the last price.
 */
export function allocateCosts(purchases: Purchase[], uses: number[]): number[] {
  /** Cost of the first `quantity` units that were bought. */
  const costOfFirst = (quantity: number): number => {
    let left = quantity
    let cost = 0
    for (const purchase of purchases) {
      const taken = Math.min(left, purchase.quantity)
      cost += (taken / purchase.quantity) * purchase.cost
      left -= taken
      if (left <= NOTHING) return Math.round(cost)
    }
    const last = purchases.at(-1)
    return Math.round(cost + (last ? (left * last.cost) / last.quantity : 0))
  }
  let used = 0
  return uses.map((quantity) => {
    const before = costOfFirst(used)
    used += quantity
    return costOfFirst(used) - before
  })
}
