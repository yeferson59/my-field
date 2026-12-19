/** Size of the furrow drawing. The width goes from planting day (left) to harvest. */
export const WIDTH = 390
export const HEIGHT = 62
const MARGIN = 22
const PLANT_COUNT = 16
const MIN_HEIGHT = 8
const MAX_HEIGHT = 46
/** Days until a plant is drawn at full height when the harvest date is unknown. */
const GROWTH_DAYS = 120

/** Minimum gap between two flags, so they can be told apart. */
const MIN_GAP = 15

export type Furrow = {
  plants: { x: number, height: number }[]
  seeds: number[]
  flags: number[]
}

/**
 * Lays out the life of the planting along the furrow: plants up to today, taller and taller, and then
 * seeds. `total` is the days to harvest. Without it, today is at the right edge.
 */
export function computeFurrow({
  days,
  total,
  tasks,
}: {
  days: number
  total: number | null
  tasks: number[]
}): Furrow {
  const end = Math.max(total ?? days, 1)
  const x = (day: number) => MARGIN + (Math.min(Math.max(day, 0), end) / end) * (WIDTH - 2 * MARGIN)
  const ceiling =
    total === null
      ? MIN_HEIGHT + Math.min(Math.max(days, 0) / GROWTH_DAYS, 1) * (MAX_HEIGHT - MIN_HEIGHT)
      : MAX_HEIGHT
  const furrow: Furrow = { plants: [], seeds: [], flags: [] }
  for (const i of Array(PLANT_COUNT).keys()) {
    const progress = i / (PLANT_COUNT - 1)
    if (progress * end <= days) {
      furrow.plants.push({
        x: x(progress * end),
        height: MIN_HEIGHT + progress * (ceiling - MIN_HEIGHT),
      })
    } else furrow.seeds.push(x(progress * end))
  }
  // Tasks beyond the harvest have no place in the furrow.
  // Neither do overdue ones: they would get lost among the plants, and there is already a text for them.
  // Two that are too close would overlap: the first one is enough.
  for (const b of tasks
    .filter((d) => d >= days && d <= end)
    .sort((a, c) => a - c)
    .map(x)) {
    if (b - (furrow.flags.at(-1) ?? -WIDTH) >= MIN_GAP) furrow.flags.push(b)
  }
  return furrow
}
