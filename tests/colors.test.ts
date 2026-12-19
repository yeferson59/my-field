import assert from 'node:assert/strict'
import { test } from 'node:test'

import { dark, light, parcelColor, parcelIds, shared } from '../src/lib/colors.ts'
import { computeFurrow, WIDTH } from '../src/lib/furrow.ts'
import { harvestCountdown, plantingAge } from '../src/lib/planting.ts'

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('all text is readable, by day and by night', () => {
  for (const [name, t, night] of [
    ['día', light, false],
    ['night', dark, true],
  ] as const) {
    const pairs: [string, string, string, number][] = [
      ['text', t.ink, t.background, 7],
      ['text on sky', t.ink, t.sky, 7],
      ['field', t.ink, t.fill, 7],
      ['muted', t.muted, t.background, 4.5],
      ['muted on sky', t.muted, t.sky, 4.5],
      ['muted on field', t.muted, t.fill, 4.5],
      ['danger', t.danger, t.background, 4.5],
      ['danger on sky', t.danger, t.sky, 4.5],
      ['selected', t.background, t.ink, 7],
      ['button', shared.onAction, shared.action, 7],
      ['soil', shared.onSoil, shared.soil, 7],
      ['rain', t.rain, t.background, 3],
      ['selected rain', t.rainSelected, t.rain, 2],
    ]
    for (const id of parcelIds) {
      pairs.push([`parcela ${id}`, t.ink, parcelColor(id, night), 5.5])
      pairs.push([`matas ${id}`, t.leaf, parcelColor(id, night), 3])
    }
    for (const [what, a, b, minimum] of pairs) {
      assert.ok(contrast(a, b) >= minimum, `${name}, ${what}: ${contrast(a, b).toFixed(2)} < ${minimum}`)
    }
  }
})

test('the furrow shows plants up to today and seeds for the rest', () => {
  const s = computeFurrow({ days: 60, total: 120, tasks: [40, 60, 90, 90, 300] })
  assert.equal(s.plants.length + s.seeds.length, 16)
  assert.equal(s.plants.length, 8)
  assert.ok(s.plants.every((m, i) => i === 0 || m.height > s.plants[i - 1].height))
  assert.ok(Math.max(...s.plants.map((m) => m.x)) < Math.min(...s.seeds))
  assert.equal(s.flags.length, 2) // not the overdue one, nor the repeated one, nor the one after the harvest
  assert.equal(s.flags[0], WIDTH / 2)
  assert.equal(computeFurrow({ days: 0, total: 120, tasks: [32, 30, 31, 60] }).flags.length, 2)
  assert.equal(computeFurrow({ days: 0, total: 120, tasks: [] }).plants.length, 1)
  assert.ok(computeFurrow({ days: 2, total: null, tasks: [] }).plants.every((m) => m.height < 10))
  for (const total of [null, 10]) assert.equal(computeFurrow({ days: 30, total, tasks: [] }).seeds.length, 0)
})

test('tells the age and the time left to harvest', () => {
  const s = { planted_on: '2026-12-01', ended_on: null, days_to_harvest: 20 }
  assert.equal(plantingAge(s, '2026-12-01'), 'sembrado hoy')
  assert.equal(plantingAge(s, '2026-12-02'), '1 día de sembrado')
  assert.equal(harvestCountdown(s, '2026-12-18'), 'Cosecha en 3 días')
  assert.equal(harvestCountdown(s, '2026-12-21'), 'Ya es tiempo de cosecha')
  assert.equal(harvestCountdown({ ...s, days_to_harvest: null }, '2026-12-18'), null)
  assert.equal(plantingAge({ ...s, ended_on: '2026-12-11' }, '2026-12-18'), 'duró 10 días')
  assert.equal(harvestCountdown({ ...s, ended_on: '2026-12-11' }, '2026-12-18'), null)
})
